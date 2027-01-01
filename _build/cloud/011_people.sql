-- Keddie cloud, step 11: partners who aren't on keddie yet (step 2 of https://claude.ai/artifact/2cDLGGAi5UUdBByLwiVdat). Needs 010.
-- A PERSON is somebody a scorer typed by name. The id comes from the phone; two people may have the same name, and nobody is ever matched by name.
--   put_person(person, round, name, scores, old)   the scorer's phone: this person was in my round, later also: with these scores. Repeating it changes nothing
--   drop_person(person, round), name_person(person, name)
--   my_people()                     the scorer's side: everything the phone needs to draw and to close partners
--   person_link(person)             a link for all rounds of this person, https://keddie.app/c/<token>. Making it isn't sending it
--   person_sent(person)             it went out: the 30 days start, closed scores are back
--   unlink_person(person)           takes the links back while nobody has used them
--   connect_person(person, player)  by hand: this is that player. They still confirm
--   keep_person(person), take_back(person)   "Is Mike Tan your Mike?": yes, or the cards leave that player again (14 days)
--   cards_by_link(token), refuse_link(token)  for the page behind the link, signed in or not
--   open_link(token)                the player's app came with a link. true = it is one of these, and the offer waits
--   my_offers()                     the player's side: who kept which cards for me, and what was taken back
--   take_cards(person, take, same)  adds the chosen cards to my rounds (unsigned), joins those where I have my own round. Nothing chosen = none of these are mine
--
-- Rules (David, 1 January 2027):
--   A partner's scores belong to the partner. Until the person joins, the scorer can open them for 7 days from adding them, or for 30 days after sending. Then name and scores are closed for the scorer ("Guest").
--   Sending later brings both back. A name without scores is gone for good after the 7 days.
--   until = null: never closed (rounds from before this step). After 12 months everything nobody claimed is deleted.
--   Nothing enters anybody's rounds without that player's own tap. A no is never told.

begin;

create table inside.people (
  id         uuid primary key,
  keeper     uuid not null references auth.users (id) on delete cascade,
  name       text not null check (length(name) between 1 and 80),
  player     uuid references auth.users (id) on delete set null,      -- the account, once they took a card
  joined_at  timestamptz,
  kept_at    timestamptz,                                              -- the scorer said "Yes, that's Mike"
  created_at timestamptz not null default now()
);
create index people_by_keeper on inside.people (keeper);
create index people_by_player on inside.people (player);
create table inside.person_cards (
  id         uuid primary key default gen_random_uuid(),
  person     uuid not null references inside.people (id) on delete cascade,
  round_id   uuid not null references public.rounds (id) on delete cascade,
  data       jsonb check (octet_length(data::text) <= 50000),
  since      timestamptz not null default now(),
  until      timestamptz,
  sent_at    timestamptz,
  refused    boolean not null default false,
  own        uuid references public.cards (id) on delete set null,     -- the player's card of this round
  taken_at   timestamptz,
  joined_own boolean not null default false,                            -- own is a round the player had kept themselves
  unique (person, round_id)
);
create index person_cards_by_round on inside.person_cards (round_id);
create index person_cards_by_own on inside.person_cards (own);
create table inside.person_links (
  token_hash bytea primary key,
  person     uuid not null references inside.people (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '12 months'
);
create index person_links_by_person on inside.person_links (person);
-- who might be this person: came with the link, or was named by the scorer
create table inside.person_asks (
  person     uuid not null references inside.people (id) on delete cascade,
  player     uuid not null references auth.users (id) on delete cascade,
  by_hand    boolean not null,
  state      text not null default 'open' check (state in ('open', 'no', 'yes', 'back')),
  rounds     jsonb,                                                     -- what was taken back, for the message
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  primary key (person, player)
);
create index person_asks_by_player on inside.person_asks (player);
revoke all on inside.people, inside.person_cards, inside.person_links, inside.person_asks from public, anon, authenticated;

-- is the scorer's own round still there?
create function inside.round_lives(round uuid, scorer uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.cards s where s.round_id = round and s.owner = scorer and s.deleted_at is null)
$$;
create function inside.place(course jsonb, keys text[]) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, course -> k), '{}') from unnest(keys) k where course ? k
$$;
create function inside.my_person(person uuid) returns inside.people language plpgsql set search_path = '' as $$
declare p inside.people;
begin
  select x.* into p from inside.people x where x.id = person and x.keeper = auth.uid() for update;
  if not found then raise exception 'no_such_person'; end if; return p;
end $$;
create function inside.card_state(c inside.person_cards) returns text language sql stable set search_path = '' as $$
  select case when c.taken_at is not null then 'taken' when c.until <= now() then case when c.data is null then 'gone' else 'closed' end
    when c.sent_at is not null then 'sent' when c.data is null and not c.refused then 'noscores' else 'unsent' end
$$;

-- ---- the scorer ----
create function public.put_person(person uuid, round uuid, name text, scores jsonb default null, old boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p inside.people; c inside.person_cards; d jsonb := inside.scores(scores); n text := left(trim(coalesce(put_person.name, '')), 80);
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if n = '' then raise exception 'no_name'; end if;
  if not exists (select 1 from public.rounds r where r.id = put_person.round and r.started_by = me) or not inside.round_lives(put_person.round, me) then raise exception 'not_your_round'; end if;
  insert into inside.people (id, keeper, name) values (put_person.person, me, n) on conflict (id) do nothing;
  p := inside.my_person(put_person.person);
  if p.joined_at is not null and not exists (select 1 from inside.person_cards x where x.person = p.id and x.round_id = put_person.round) then return; end if;   -- they have an account now: put_partner (008) is the way
  select x.* into c from inside.person_cards x where x.person = p.id and x.round_id = put_person.round for update;
  if c.id is null then
    if (select count(*) from inside.person_cards x join inside.people q on q.id = x.person where x.round_id = put_person.round) >= 7 then raise exception 'too_many_partners'; end if;
    insert into inside.person_cards (person, round_id, data, until) values (p.id, put_person.round, d, case when not coalesce(old, false) then now() + interval '7 days' end);
  elsif d is not null and c.data is distinct from d and not c.refused and inside.card_state(c) in ('noscores', 'unsent', 'sent') then
    -- scores that come on the last day still leave two days to send them
    update inside.person_cards x set data = d, until = case when c.data is null then greatest(x.until, now() + interval '2 days') else x.until end where x.id = c.id and (x.until is null or x.until > now());
  end if;
end $$;
-- greatest() ignores null, so "never" has to stay "never"
create function inside.stay_open() returns trigger language plpgsql set search_path = '' as $$
begin if old.until is null then new.until := null; end if; return new; end $$;
create trigger stay_open before update on inside.person_cards for each row execute function inside.stay_open();

-- a card the player took is theirs and stays
create function public.drop_person(person uuid, round uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from inside.person_cards c using inside.people p where p.id = c.person and p.id = drop_person.person and p.keeper = auth.uid() and c.round_id = drop_person.round and c.taken_at is null;
  delete from inside.people p where p.id = drop_person.person and p.keeper = auth.uid() and p.joined_at is null and not exists (select 1 from inside.person_cards c where c.person = p.id);
end $$;
create function public.name_person(person uuid, name text) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person);
begin
  if trim(coalesce(name_person.name, '')) = '' then raise exception 'no_name'; end if;
  update inside.people x set name = left(trim(name_person.name), 80) where x.id = p.id;
end $$;
create function public.my_people() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id, 'name', case when exists (select 1 from inside.person_cards c where c.person = p.id and inside.card_state(c) not in ('closed', 'gone')) then p.name end,
      'asked', case when p.joined_at is null and exists (select 1 from inside.person_asks a where a.person = p.id and a.by_hand and a.state in ('open', 'no')) then true end,
      'joined', p.joined_at, 'kept', p.kept_at, 'who', case when p.player is not null then inside.person(p.player) end,
      'cards', (select jsonb_agg(jsonb_build_object('round', c.round_id, 'state', inside.card_state(c), 'since', c.since, 'sent', c.sent_at, 'until', c.until,
          'data', case when inside.card_state(c) in ('unsent', 'sent') then c.data end, 'total', case when inside.card_state(c) = 'taken' then coalesce(c.data -> 'total', (select o.data -> 'total' from public.cards o where o.id = c.own)) end) order by c.since, c.id)
        from inside.person_cards c where c.person = p.id and inside.round_lives(c.round_id, p.keeper)))) order by p.created_at, p.id), '[]')
  from inside.people p where p.keeper = auth.uid()
$$;
create function public.person_link(person uuid) returns text language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person); token text;
begin
  if p.joined_at is not null then raise exception 'used'; end if;
  if not exists (select 1 from inside.person_cards c where c.person = p.id and c.data is not null and not c.refused) then raise exception 'no_scores'; end if;
  if (select count(*) from inside.person_links l join inside.people x on x.id = l.person where x.keeper = p.keeper and l.expires_at > now()) >= 300 then raise exception 'too_many_links'; end if;
  token := translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', 'xy');
  insert into inside.person_links (token_hash, person) values (sha256(convert_to(token, 'UTF8')), p.id);
  return token;
end $$;
create function public.person_sent(person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person);
begin
  if p.joined_at is not null then return; end if;
  update inside.person_cards c set sent_at = now(), until = now() + interval '30 days' where c.person = p.id and c.data is not null and c.taken_at is null and not c.refused;
end $$;
create function public.unlink_person(person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person);
begin
  if p.joined_at is not null then raise exception 'used'; end if;
  delete from inside.person_links l where l.person = p.id;
  delete from inside.person_asks a where a.person = p.id and a.state = 'open';
  update inside.person_cards c set sent_at = null, until = greatest(c.since + interval '7 days', now() + interval '2 days') where c.person = p.id and c.sent_at is not null and c.until > now();
  update inside.person_cards c set sent_at = null where c.person = p.id and c.sent_at is not null and c.until is null;
end $$;
create function public.connect_person(person uuid, player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p inside.people := inside.my_person(person);
begin
  if p.joined_at is not null then raise exception 'used'; end if;
  if not exists (select 1 from public.profiles x where x.id = me) then raise exception 'profile_first'; end if;
  if me = connect_person.player or not exists (select 1 from public.profiles x where x.id = connect_person.player) then raise exception 'no_such_player'; end if;
  if not exists (select 1 from inside.person_cards c where c.person = p.id and c.data is not null and not c.refused) then raise exception 'no_scores'; end if;
  if not inside.friends(me, connect_person.player) and (select count(*) from inside.person_asks a join inside.people x on x.id = a.person where x.keeper = me and a.by_hand and a.created_at > now() - interval '1 day') >= 30 then raise exception 'too_many_requests'; end if;
  insert into inside.person_asks as x (person, player, by_hand, state) values (p.id, connect_person.player, true, case when inside.blocked(me, connect_person.player) then 'no' else 'open' end)
    on conflict on constraint person_asks_pkey do update set by_hand = true, state = case when x.state = 'back' then excluded.state else x.state end, changed_at = now();   -- a no stays a no, and looks like waiting
  perform public.person_sent(p.id);
end $$;
create function public.keep_person(person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person);
begin update inside.people x set kept_at = coalesce(x.kept_at, now()) where x.id = p.id and x.joined_at is not null; end $$;
create function public.take_back(person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person); list jsonb;
begin
  if p.joined_at is null then return; end if;
  if p.joined_at < now() - interval '14 days' then raise exception 'too_late'; end if;
  select jsonb_agg(jsonb_build_object('day', r.played_on, 'course', inside.place(r.course, array['course', 'courseId', 'club', 'layout'])) order by r.played_on desc) into list
    from inside.person_cards c join public.rounds r on r.id = c.round_id where c.person = p.id and c.taken_at is not null and not c.joined_own;
  if p.player is not null then
    -- their own round of that day stays theirs, only the connection goes
    delete from inside.asks a using inside.person_cards c where c.person = p.id and c.taken_at is not null and a.round_id = c.round_id and a.player = p.player;
    delete from public.card_private q using inside.person_cards c where c.person = p.id and c.own = q.card_id and not c.joined_own;
    update public.cards o set deleted_at = now(), data = '{}', kept_data = null, signed_at = null from inside.person_cards c where c.person = p.id and c.own = o.id and not c.joined_own and o.owner = p.player;
    update inside.person_asks a set state = 'back', rounds = list, changed_at = now() where a.person = p.id and a.player = p.player;
  end if;
  update inside.person_cards c set own = null, taken_at = null, joined_own = false, sent_at = null, until = now() + interval '7 days' where c.person = p.id and c.taken_at is not null;
  delete from inside.person_links l where l.person = p.id;
  update inside.people x set player = null, joined_at = null, kept_at = null where x.id = p.id;
end $$;

-- a taken back card never comes alive again: the phone that had it may still hold a change and would send it
create function inside.stay_back() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from inside.person_asks a join inside.people p on p.id = a.person where a.player = old.owner and a.state = 'back' and p.keeper = old.keeper) and old.data = '{}' then new.deleted_at := old.deleted_at; new.data := '{}'; new.signed_at := null; end if;
  return new;
end $$;
create trigger stay_back before update on public.cards for each row when (old.deleted_at is not null and new.deleted_at is null and old.keeper is distinct from old.owner) execute function inside.stay_back();

-- ---- the page behind the link ----
create function inside.person_of(token text) returns uuid language sql stable set search_path = '' as $$
  select l.person from inside.person_links l join inside.people p on p.id = l.person
   where length(token) between 20 and 64 and l.token_hash = sha256(convert_to(token, 'UTF8')) and l.expires_at > now() and p.joined_at is null
$$;
create function inside.offered(p inside.people) returns setof inside.person_cards language sql stable set search_path = '' as $$
  select c.* from inside.person_cards c where c.person = p.id and c.data is not null and c.taken_at is null and not c.refused and inside.round_lives(c.round_id, p.keeper)
$$;
create function public.cards_by_link(token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('player', split_part(p.name, ' ', 1), 'by', (select split_part(trim(f.name), ' ', 1) from public.profiles f where f.id = p.keeper), 'cards', x.list)
  from inside.people p cross join lateral (
    select jsonb_agg(jsonb_build_object('day', r.played_on, 'course', inside.place(r.course, array['course', 'club', 'layout']), 'start', c.data -> 'start', 'par', c.data -> 'par', 'pars', c.data -> 'pars',
      'holes', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('score', h -> 'score', 'pickup', h -> 'pickup')) order by n) from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n))) order by r.played_on desc, c.id) as list
    from inside.offered(p) c join public.rounds r on r.id = c.round_id) x
  where p.id = inside.person_of(token) and x.list is not null
$$;
-- "These aren't mine": the scores are gone here. The scorer isn't told, for them the card closes on its usual day
create function public.refuse_link(token text) returns boolean language plpgsql security definer set search_path = '' as $$
declare p uuid := inside.person_of(token);
begin
  if p is null then return false; end if;
  update inside.person_cards c set refused = true, data = null where c.person = p and c.data is not null and c.taken_at is null;
  delete from inside.person_links l where l.person = p; return true;
end $$;

-- ---- the player ----
create function public.open_link(token text) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p inside.people;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  select x.* into p from inside.people x where x.id = inside.person_of(token);
  if not found then return false; end if;
  if p.keeper = me then raise exception 'own_link'; end if;
  -- whoever holds the link may look again, also after a no or after cards were taken back and sent anew
  insert into inside.person_asks (person, player, by_hand) values (p.id, me, false) on conflict on constraint person_asks_pkey do update set state = 'open', changed_at = now();
  return true;
end $$;
create function public.my_offers() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('person', p.id, 'by', inside.person_for(a.player, p.keeper), 'at', a.changed_at, 'hand', a.by_hand, 'back', case when a.state = 'back' then a.rounds end, 'cards', case when a.state = 'open' then x.list end)) order by a.changed_at desc, p.id), '[]')
  from inside.person_asks a join inside.people p on p.id = a.person cross join lateral (
    select jsonb_agg(jsonb_build_object('id', c.id, 'day', r.played_on, 'course', inside.place(r.course, array['course', 'courseId', 'club', 'layout']), 'total', c.data -> 'total', 'par', c.data -> 'par', 'pars', c.data -> 'pars', 'start', c.data -> 'start', 'from', c.data -> 'from',
      'holes', (select jsonb_agg(h -> 'score' order by n) from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n)), 'own', inside.own_round(row(p.id, c.round_id, p.keeper, a.player, 'open', null, null, false, now(), null)::inside.asks)) order by r.played_on desc, c.id) as list
    from inside.offered(p) c join public.rounds r on r.id = c.round_id where not exists (select 1 from public.cards o where o.round_id = c.round_id and o.owner = a.player)) x
  where a.player = auth.uid() and not inside.blocked(a.player, p.keeper) and exists (select 1 from public.profiles f where f.id = p.keeper)
    and ((a.state = 'open' and p.joined_at is null and x.list is not null) or (a.state = 'back' and a.rounds is not null and a.changed_at > now() - interval '30 days'))
$$;
create function public.take_cards(person uuid, take uuid[] default '{}', same uuid[] default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p inside.people; c inside.person_cards; made uuid; out jsonb := '[]';
begin
  select x.* into p from inside.people x join inside.person_asks a on a.person = x.id where x.id = take_cards.person and a.player = me and (a.state = 'open' or (a.state = 'yes' and x.player = me)) and not inside.blocked(me, x.keeper) for update of x;
  if not found then raise exception 'no_such_cards'; end if;
  if p.player = me then return (select coalesce(jsonb_agg(x.own), '[]') from inside.person_cards x where x.person = p.id and x.own is not null); end if;   -- the answer got lost on the way, and the phone asks again
  if p.joined_at is not null then raise exception 'no_such_cards'; end if;
  if coalesce(cardinality(take), 0) + coalesce(cardinality(same), 0) = 0 then
    update inside.person_asks a set state = 'no', changed_at = now() where a.person = p.id and a.player = me; return out;
  end if;
  if not exists (select 1 from public.profiles f where f.id = me) then raise exception 'profile_first'; end if;   -- the scorer must see who took them
  for c in select x.* from inside.offered(p) x where (x.id = any (take) or x.id = any (same)) and not exists (select 1 from public.cards o where o.round_id = x.round_id and o.owner = me) loop
    made := null;
    if c.id = any (same) then
      made := inside.own_round(row(p.id, c.round_id, p.keeper, me, 'open', null, null, false, now(), null)::inside.asks); if made is null then continue; end if;
    else
      made := gen_random_uuid();
      insert into public.cards (id, round_id, owner, keeper, data, kept_data, claimed_at) values (made, c.round_id, me, p.keeper, c.data || '{"complete": false}', c.data, now());   -- unsigned, as in 008
    end if;
    insert into inside.asks (round_id, scorer, player, state, own, answered_at) values (c.round_id, p.keeper, me, case when c.id = any (same) then 'same' else 'added' end, made, now())
      on conflict on constraint asks_round_id_player_key do update set state = excluded.state, own = excluded.own, data = null, dropped = false, answered_at = now();
    update inside.person_cards x set own = made, taken_at = now(), joined_own = c.id = any (same) where x.id = c.id;
    out := out || to_jsonb(made);
  end loop;
  if out = '[]' then raise exception 'no_such_cards'; end if;
  update inside.people x set player = me, joined_at = now() where x.id = p.id;
  update inside.person_asks a set state = case when a.player = me then 'yes' else 'no' end, changed_at = now() where a.person = p.id and (a.player = me or a.state = 'open');
  delete from inside.person_links l where l.person = p.id;
  return out;
end $$;

-- as in 010, plus: people nobody claimed go after 12 months; names without scores 30 days after they closed (so every phone hears of it); the spare copy of a taken card once it can't be taken back any more
create or replace function inside.sweep_cards() returns void language sql set search_path = '' as $$
  delete from public.claim_links l where l.expires_at <= now();
  delete from public.cards c where c.owner is null and c.created_at < now() - interval '90 days' and not exists (select 1 from public.claim_links l where l.card_id = c.id);
  update inside.asks a set data = null where a.data is not null and a.created_at < now() - interval '90 days';
  delete from inside.comments m using public.cards c where c.id = m.card_id and c.deleted_at < now() - interval '30 days';
  delete from inside.likes k using public.cards c where c.id = k.card_id and c.deleted_at < now() - interval '30 days';
  delete from inside.old_names o where o.until <= now();
  delete from inside.person_links l where l.expires_at <= now();
  delete from inside.person_cards c where c.taken_at is null and (c.since < now() - interval '12 months' or (c.data is null and c.until < now() - interval '30 days')
    or exists (select 1 from public.cards s join inside.people p on p.id = c.person where s.round_id = c.round_id and s.owner = p.keeper and s.deleted_at < now() - interval '30 days'));
  update inside.person_cards c set data = null from inside.people p where p.id = c.person and c.taken_at is not null and c.data is not null and p.joined_at < now() - interval '14 days';
  delete from inside.people p where p.created_at < now() - interval '1 day' and p.joined_at is null and not exists (select 1 from inside.person_cards c where c.person = p.id)
$$;

revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.put_person(uuid, uuid, text, jsonb, boolean), public.drop_person(uuid, uuid), public.name_person(uuid, text), public.my_people(), public.person_link(uuid), public.person_sent(uuid), public.unlink_person(uuid), public.connect_person(uuid, uuid), public.keep_person(uuid), public.take_back(uuid),
  public.cards_by_link(text), public.refuse_link(text), public.open_link(text), public.my_offers(), public.take_cards(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.cards_by_link(text), public.refuse_link(text) to anon, authenticated;
grant execute on function public.put_person(uuid, uuid, text, jsonb, boolean), public.drop_person(uuid, uuid), public.name_person(uuid, text), public.my_people(), public.person_link(uuid), public.person_sent(uuid), public.unlink_person(uuid), public.connect_person(uuid, uuid), public.keep_person(uuid), public.take_back(uuid),
  public.open_link(text), public.my_offers(), public.take_cards(uuid, uuid[], uuid[]) to authenticated;

commit;
