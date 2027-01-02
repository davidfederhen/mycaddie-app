-- Keddie cloud, step 15: whoever adds a card finds everyone who played, not only the scorer (David, 2 January 2027: "just show everyone"). Needs 014.
--
-- The list comes from the scorer's round and follows it: somebody put in later comes too, a typed name that joined keddie becomes that player, a name that closed becomes "Guest", somebody taken out goes.
-- Such an entry has "theirs" (a key, nothing to show). What the player adds stays theirs, and whoever they take out doesn't come back (given_mates).
-- Never in the list: the player, and nobody who blocked them or whom they blocked. Other viewers of the round see names as before (see_card): only of cards they may open, otherwise "Guest".

begin;

create table inside.given_mates (
  card uuid not null references public.cards (id) on delete cascade,
  key  text not null,
  primary key (card, key)
);
alter table inside.given_mates enable row level security;
revoke all on inside.given_mates from public, anon, authenticated;

create function inside.give_mates(cid uuid) returns boolean language plpgsql set search_path = '' as $$
declare c public.cards; list jsonb; had jsonb; was jsonb; want jsonb := '{}'; keys text[] := '{}'; out jsonb := '[]'; e jsonb; k text; x jsonb; p public.profiles; self uuid;
begin
  select q.* into c from public.cards q where q.id = cid and q.owner is not null and q.keeper <> q.owner and q.deleted_at is null for update;
  if not found then return false; end if;
  select q.data -> 'round' -> 'partners' into list from public.cards s join public.card_private q on q.card_id = s.id where s.round_id = c.round_id and s.owner = c.keeper and s.deleted_at is null;
  if jsonb_typeof(list) is distinct from 'array' then list := null; end if;   -- the scorer's round is gone: what is there stays
  select q.person into self from inside.person_cards q where q.own = c.id limit 1;
  for e in select jsonb_build_object('userId', c.keeper) union all select v from jsonb_array_elements(coalesce(list, '[]')) v loop
    if jsonb_typeof(e) <> 'object' or e ->> 'userId' = c.owner::text or e ->> 'personId' = self::text or e -> 'sent' ->> 'id' = c.id::text then continue; end if;
    k := coalesce(nullif(e ->> 'personId', ''), nullif(e ->> 'userId', ''), 'n ' || lower(trim(e ->> 'name'))); if k is null or want ? k then continue; end if;
    if coalesce(e ->> 'userId', '') <> '' then
      select q.* into p from public.profiles q where q.id::text = e ->> 'userId';
      if p.id is not null and inside.blocked(c.owner, p.id) then continue; end if;
      if p.id is null and e ->> 'name' is null then continue; end if;
      x := jsonb_build_object('name', coalesce(nullif(trim(p.name), ''), '@' || p.handle, left(e ->> 'name', 80)), 'userId', e ->> 'userId', 'theirs', k);
    elsif e -> 'closed' = 'true' or e -> 'gone' = 'true' then x := jsonb_build_object('name', 'Guest', 'gone', true, 'theirs', k);
    elsif trim(coalesce(e ->> 'name', '')) <> '' then x := jsonb_build_object('name', left(trim(e ->> 'name'), 80), 'theirs', k);
    else continue; end if;
    want := want || jsonb_build_object(k, x); keys := keys || k;
  end loop;
  select q.data into had from public.card_private q where q.card_id = c.id for update;
  was := case when jsonb_typeof(had -> 'round' -> 'partners') = 'array' then had -> 'round' -> 'partners' else '[]' end;
  for e in select v from jsonb_array_elements(was) v loop
    k := e ->> 'theirs';
    if k is null then
      -- the player's own entry for somebody who is in the list
      select q into k from unnest(keys) q where coalesce(e ->> 'userId', '') <> '' and want -> q ->> 'userId' = e ->> 'userId' limit 1;
      if k is not null then insert into inside.given_mates values (c.id, k) on conflict do nothing; end if;
      out := out || jsonb_build_array(e);
    elsif want ? k then out := out || jsonb_build_array(want -> k);
    elsif list is null or k = c.keeper::text then out := out || jsonb_build_array(e);
    else delete from inside.given_mates g where g.card = c.id and g.key = k; end if;
  end loop;
  foreach k in array keys loop
    if exists (select 1 from inside.given_mates g where g.card = c.id and g.key = k) then continue; end if;
    insert into inside.given_mates values (c.id, k); out := out || jsonb_build_array(want -> k);
  end loop;
  if out = was then return false; end if;
  if had is null then insert into public.card_private (card_id, owner, data) values (c.id, c.owner, jsonb_build_object('round', jsonb_build_object('partners', out), 'holes', '[]'::jsonb));
  else update public.card_private q set data = had || jsonb_build_object('round', coalesce(had -> 'round', '{}') || jsonb_build_object('partners', out)) where q.card_id = c.id; end if;
  update public.cards q set keeper = q.keeper where q.id = c.id;   -- or the phones don't look
  return true;
end $$;

-- at the end of the transaction: only then is it written down whose card it is (011)
drop trigger met_scorer on public.cards;
drop trigger met_scorer_later on public.cards;
create or replace function inside.met_scorer() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform inside.give_mates(new.id); return null; end $$;
create constraint trigger met_scorer after insert on public.cards deferrable initially deferred for each row when (new.owner is not null and new.keeper <> new.owner) execute function inside.met_scorer();
create constraint trigger met_scorer_later after update of owner on public.cards deferrable initially deferred for each row when (old.owner is null and new.owner is not null and new.keeper <> new.owner) execute function inside.met_scorer();
drop function inside.add_scorer(uuid, uuid, uuid);

-- the scorer's list changed. Whatever goes wrong here never stops the scorer's round from being saved
create function inside.pass_mates() returns trigger language plpgsql security definer set search_path = '' as $$
declare x uuid;
begin
  if tg_op = 'UPDATE' and new.data -> 'round' -> 'partners' is not distinct from old.data -> 'round' -> 'partners' then return null; end if;
  for x in select o.id from public.cards s join public.cards o on o.round_id = s.round_id and o.keeper = s.owner and o.owner <> s.owner and o.deleted_at is null where s.id = new.card_id and s.owner = new.owner order by o.id loop
    begin perform inside.give_mates(x); exception when others then raise warning 'give_mates %: %', x, sqlerrm; end;
  end loop;
  return null;
end $$;
create trigger pass_mates after insert or update of data on public.card_private for each row execute function inside.pass_mates();

-- as in 014, with everybody the player has in such a round: always 'card', and which one if it may be opened. Nothing is ever sent from there
create or replace function public.my_partners() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('round', a.round_id, 'player', a.player) || inside.told(a) || case when t.handed is null then '{}' else jsonb_build_object('back', t.handed) end order by a.created_at desc, a.id), '[]')
    || (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('round', c.round_id, 'player', m.who, 'state', 'card', 'card', (select o.id from inside.mates(c) o where o.owner::text = m.who and inside.sees_round(auth.uid(), o) limit 1))) order by c.id, m.who), '[]')
        from public.cards c join public.card_private p on p.card_id = c.id
          cross join lateral (select distinct v ->> 'userId' as who from jsonb_array_elements(case when jsonb_typeof(p.data -> 'round' -> 'partners') = 'array' then p.data -> 'round' -> 'partners' else '[]' end) v where v ->> 'userId' <> '') m
        where c.owner = auth.uid() and c.keeper <> c.owner and c.deleted_at is null and m.who <> c.owner::text)
  from inside.asks a left join inside.taken_back t on t.round_id = a.round_id and t.player = a.player where a.scorer = auth.uid() and not a.dropped
$$;

revoke all on function inside.give_mates(uuid), inside.met_scorer(), inside.pass_mates() from public, anon, authenticated;

-- cards added before
do $$ begin perform inside.give_mates(c.id) from public.cards c where c.owner is not null and c.keeper <> c.owner and c.deleted_at is null; end $$;

commit;
