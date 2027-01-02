-- Keddie cloud, step 14: a scorecard that was sent arrives, and the scorer is a playing partner too (David, 2 January 2027). Needs 013.
--
-- 1. Blocking hides, it doesn't answer. Until now a block turned every open question into a "no", and a no stays for good and is never told. So after unblocking nothing that was sent for those rounds
--    arrived any more, while the scorer's phone said "Sent". Now the scores wait out of sight and are there after unblocking. During a block nothing changes: no news, no adding, and the scorer hears nothing.
-- 2. Sent again after taking back: counts as new. "at" is the time of sending, and partner_news() says "again": how many times it was sent before.
-- 3. Whoever added a card somebody else kept finds that player among the partners of the round, and my_partners() leads to their card. No question to the scorer: they know who they played with.
--    Only the scorer. Others of the round may not want to be named (004), so they aren't written down here.

begin;

create or replace function public.block(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if me = block.player or not exists (select 1 from public.profiles p where p.id = block.player) then raise exception 'no_such_player'; end if;
  insert into inside.blocks (blocker, player) values (me, block.player) on conflict do nothing;
  delete from public.follows f where (f.follower = me and f.player = block.player) or (f.follower = block.player and f.player = me);
end $$;
create or replace function public.connect_person(person uuid, player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p inside.people := inside.my_person(person);
begin
  if p.joined_at is not null then raise exception 'used'; end if;
  if not exists (select 1 from public.profiles x where x.id = me) then raise exception 'profile_first'; end if;
  if me = connect_person.player or not exists (select 1 from public.profiles x where x.id = connect_person.player) then raise exception 'no_such_player'; end if;
  if not exists (select 1 from inside.person_cards c where c.person = p.id and c.data is not null and not c.refused) then raise exception 'no_scores'; end if;
  if not inside.friends(me, connect_person.player) and (select count(*) from inside.person_asks a join inside.people x on x.id = a.person where x.keeper = me and a.by_hand and a.created_at > now() - interval '1 day') >= 30 then raise exception 'too_many_requests'; end if;
  insert into inside.person_asks as x (person, player, by_hand, state) values (p.id, connect_person.player, true, 'open')
    on conflict on constraint person_asks_pkey do update set by_hand = true, state = case when x.state = 'back' then excluded.state else x.state end, changed_at = now();   -- a no stays a no, and looks like waiting
  perform public.person_sent(p.id);
end $$;

create table inside.ask_sent (
  ask uuid primary key references inside.asks (id) on delete cascade,
  n   integer not null default 1,
  at  timestamptz not null default now()
);
alter table inside.ask_sent enable row level security;
revoke all on inside.ask_sent from public, anon, authenticated;

create or replace function public.put_partner(round uuid, player uuid, scores jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a inside.asks; c uuid; d jsonb := inside.scores(scores);
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;
  if not exists (select 1 from public.rounds r join public.cards o on o.round_id = r.id and o.owner = me and o.deleted_at is null where r.id = put_partner.round and r.started_by = me) then raise exception 'not_your_round'; end if;
  if me = put_partner.player or not exists (select 1 from public.profiles p where p.id = put_partner.player) then raise exception 'no_such_player'; end if;
  -- saved through a link already
  select x.id into c from public.cards x where x.round_id = put_partner.round and x.owner = put_partner.player and x.deleted_at is null;
  select x.* into a from inside.asks x where x.round_id = put_partner.round and x.player = put_partner.player for update;
  if a.id is null then
    if c is null and not inside.friends(me, put_partner.player) and (select count(*) from inside.asks x where x.scorer = me and x.state in ('open', 'no') and x.created_at > now() - interval '1 day' and not inside.friends(me, x.player)) >= 30 then raise exception 'too_many_requests'; end if;
    if (select count(*) from inside.asks x where x.round_id = put_partner.round and not x.dropped) >= 7 then raise exception 'too_many_partners'; end if;
    insert into inside.asks (round_id, scorer, player, state, own) values (put_partner.round, me, put_partner.player, case when c is not null then 'added' else 'open' end, c)
      on conflict on constraint asks_round_id_player_key do update set dropped = false returning * into a;
  elsif c is not null and a.own is null then
    update inside.asks x set state = 'added', own = c, data = null, dropped = false where x.id = a.id returning * into a;
  elsif a.dropped then
    update inside.asks x set dropped = false where x.id = a.id returning * into a;
  end if;
  if d is not null and a.state in ('open', 'yes') and a.data is distinct from d then
    update inside.asks x set data = d where x.id = a.id;
    -- a correction is no new sending
    if a.data is null then insert into inside.ask_sent as s (ask, n) values (a.id, case when exists (select 1 from inside.taken_back t where t.round_id = a.round_id and t.player = a.player) then 2 else 1 end) on conflict (ask) do update set n = s.n + 1, at = now(); end if;
  end if;
  return inside.told(a);
end $$;
create or replace function public.partner_news() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.at desc, x.id), '[]') from (
    select a.id, greatest(a.created_at, s.at) as at, jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', k.kind, 'who', inside.person_for(a.player, a.scorer), 'at', greatest(a.created_at, s.at), 'again', case when s.n > 1 and a.data is not null then s.n - 1 end, 'day', r.played_on,
        'course', (select coalesce(jsonb_object_agg(c, r.course -> c), '{}') from unnest(array['course', 'courseId', 'club', 'layout']) c where r.course ? c),
        'card', case when a.data is not null then jsonb_build_object('total', a.data -> 'total', 'par', a.data -> 'par', 'start', a.data -> 'start', 'from', a.data -> 'from', 'pars', a.data -> 'pars', 'holes', (select jsonb_agg(coalesce(h -> 'score', 'null') order by n) from jsonb_array_elements(a.data -> 'holes') with ordinality q (h, n))) end,
        'own', case when k.kind = 'same' then w.card end)) as item
      from inside.asks a left join inside.ask_sent s on s.ask = a.id join public.rounds r on r.id = a.round_id join public.profiles p on p.id = a.scorer cross join lateral (select inside.own_round(a) as card) w
        cross join lateral (select case when w.card is not null then 'same' when a.data is not null then 'card' when a.state = 'open' and not inside.friends(a.scorer, a.player) then 'ask' end as kind) k
     where a.player = auth.uid() and a.state in ('open', 'yes') and not a.dropped and k.kind is not null and not inside.blocked(a.scorer, a.player)
       and exists (select 1 from public.cards o where o.round_id = a.round_id and o.owner = a.scorer and o.deleted_at is null)
       and not exists (select 1 from public.cards o where o.round_id = a.round_id and o.owner = a.player)
     order by 2 desc limit 50) x
$$;

create function inside.add_scorer(card uuid, player uuid, keeper uuid) returns boolean language plpgsql set search_path = '' as $$
declare who jsonb; had jsonb;
begin
  select jsonb_build_array(jsonb_build_object('name', coalesce(nullif(trim(p.name), ''), '@' || p.handle), 'userId', p.id)) into who from public.profiles p where p.id = add_scorer.keeper;
  if who is null then return false; end if;
  select p.data into had from public.card_private p where p.card_id = add_scorer.card for update;
  if had is null then
    insert into public.card_private (card_id, owner, data) values (add_scorer.card, add_scorer.player, jsonb_build_object('round', jsonb_build_object('partners', who), 'holes', '[]'::jsonb));
  elsif jsonb_typeof(had -> 'round' -> 'partners') = 'array' and had -> 'round' -> 'partners' <> '[]' then return false;   -- the player's own choice
  else update public.card_private p set data = had || jsonb_build_object('round', coalesce(had -> 'round', '{}') || jsonb_build_object('partners', who)) where p.card_id = add_scorer.card;
  end if;
  return true;
end $$;
create function inside.met_scorer() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform inside.add_scorer(new.id, new.owner, new.keeper); return null; end $$;
-- one place for all ways a card gets to its player: Notifications (008), several cards (011), a link (007)
create trigger met_scorer after insert on public.cards for each row when (new.owner is not null and new.keeper <> new.owner) execute function inside.met_scorer();
create trigger met_scorer_later after update of owner on public.cards for each row when (old.owner is null and new.owner is not null and new.keeper <> new.owner) execute function inside.met_scorer();

create or replace function public.my_partners() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('round', a.round_id, 'player', a.player) || inside.told(a) || case when t.handed is null then '{}' else jsonb_build_object('back', t.handed) end order by a.created_at desc, a.id), '[]')
    || (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('round', c.round_id, 'player', c.keeper, 'state', 'card', 'card', (select o.id from public.cards o where o.round_id = c.round_id and o.owner = c.keeper and o.deleted_at is null and inside.sees_round(auth.uid(), o)))) order by c.id), '[]')
        from public.cards c where c.owner = auth.uid() and c.keeper <> c.owner and c.deleted_at is null)
  from inside.asks a left join inside.taken_back t on t.round_id = a.round_id and t.player = a.player where a.scorer = auth.uid() and not a.dropped
$$;

revoke all on function inside.add_scorer(uuid, uuid, uuid), inside.met_scorer() from public, anon, authenticated;

-- cards added before. The card is touched as well, or the phones don't look
do $$ declare c record; begin
  for c in select x.id, x.owner, x.keeper from public.cards x where x.owner is not null and x.keeper <> x.owner and x.deleted_at is null loop
    if inside.add_scorer(c.id, c.owner, c.keeper) then update public.cards x set keeper = x.keeper where x.id = c.id; end if;
  end loop;
end $$;

commit;
