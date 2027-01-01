-- Keddie cloud, step 8: playing partners who are on keddie. Plan: https://claude.ai/artifact/2cDLGGAi5UUdBByLwiVdat (step 1).
--   put_partner(round, player, scores)  the scorer's phone: this player was in my round, later also: and these are their scores. Repeating it changes nothing
--   drop_partner(round, player)         the scorer took them out of the round again
--   my_partners()                       the scorer's side: what became of it, and the partner's card to open
--   partner_news()                      the player's side: what waits for an answer, for Notifications
--   answer_partner(ask, answer)         'yes' (I was there), 'no' (not me, not mine), 'add' (the card becomes my round), 'same' (I keep my own round of that day, and the scorer may open it)
--   block, unblock, my_blocks           a blocked player can't find, follow, add or see the other one, in both directions
--
-- Rules (David, 1 January 2027):
--   Nothing enters anybody's rounds, and nobody gets to see a round as a partner, without that player's own tap.
--   A no is never told: for the scorer, "no", "no answer yet" and "blocked" are all 'waiting'. That's why the scores wait in inside.asks, which no phone can read, and not in "cards".
--   A player's own record of a round wins. "Same round" joins the two: the player's card then counts as a card of the scorer's round too. Nothing is merged or copied.
--   A round somebody else kept is saved UNSIGNED, from a link too (claim_card below replaces the one of 007): signing confirms the scores and is the player's own, separate step. Until then only playing partners can open it.
-- Scores nobody answered go after 90 days, like the cards behind a link (007).

begin;

-- ---- blocking ----
create table inside.blocks (
  blocker    uuid not null references auth.users (id) on delete cascade,
  player     uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, player),
  check (blocker <> player)
);
create index blocks_by_player on inside.blocks (player);
create function inside.blocked(a uuid, b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from inside.blocks x where (x.blocker = a and x.player = b) or (x.blocker = b and x.player = a))
$$;

-- ---- who was put into whose round ----
create table inside.asks (
  id          uuid primary key default gen_random_uuid(),
  round_id    uuid not null references public.rounds (id) on delete cascade,
  scorer      uuid not null references auth.users (id) on delete cascade,      -- whose round it is
  player      uuid not null references auth.users (id) on delete cascade,
  -- open = no answer. yes = was there, no card yet. no. added = the scorer's card is theirs. same = own round, joined. met = the two put each other in, and the other one said "same"
  state       text not null default 'open' check (state in ('open', 'yes', 'no', 'added', 'same', 'met')),
  data        jsonb check (octet_length(data::text) <= 50000),                  -- the scores, only until there is an answer
  own         uuid references public.cards (id) on delete set null,             -- the player's card of this round
  dropped     boolean not null default false,
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  unique (round_id, player),
  check (scorer <> player)
);
create index asks_by_player on inside.asks (player);
create index asks_by_scorer on inside.asks (scorer);
create index asks_by_card on inside.asks (own);
revoke all on inside.blocks, inside.asks from public, anon, authenticated;

-- ---- who is close to whom ----
-- friends = one of the two follows the other, confirmed
create function inside.friends(a uuid, b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.follows f where f.state = 'confirmed' and ((f.follower = a and f.player = b) or (f.follower = b and f.player = a)))
$$;
-- the rounds a card counts for: its own, and the ones its player joined it to
create function inside.rounds_of(card uuid) returns setof uuid language sql stable set search_path = '' as $$
  select c.round_id from public.cards c where c.id = card
  union select a.round_id from inside.asks a where a.own = card and a.state = 'same' and not a.dropped
$$;
create function inside.played(viewer uuid, card uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.cards v cross join lateral inside.rounds_of(v.id) r where v.owner = viewer and v.deleted_at is null and r in (select inside.rounds_of(card)))
$$;
-- as in 004, without playing partners: those are near_card's business. Blocked = nobody at all
create or replace function inside.near(viewer uuid, player uuid, round uuid default null) returns integer language sql stable set search_path = '' as $$
  select case
    when viewer is null then 9
    when viewer = player then 0
    when inside.blocked(viewer, player) then 9
    when round is not null and exists (select 1 from public.cards c where c.round_id = round and c.owner = viewer and c.deleted_at is null) then 1
    when exists (select 1 from public.follows f where f.follower = viewer and f.player = near.player and f.state = 'confirmed') then 2
    when inside.club(viewer) = inside.club(player) then 3
    else 4 end
$$;
create function inside.near_card(viewer uuid, c public.cards) returns integer language sql stable set search_path = '' as $$
  select case when n between 1 and 4 and inside.played(viewer, c.id) then 1 else n end from (select inside.near(viewer, c.owner) as n) x
$$;
create or replace function inside.sees_round(viewer uuid, c public.cards) returns boolean language sql stable set search_path = '' as $$
  select c.owner is not null and c.deleted_at is null and (n <= 1 or (c.signed_at is not null and inside.wide(inside.round_for(c)) >= n))
  from (select inside.near_card(viewer, c) as n) x
$$;
-- the other cards of the same round, joined ones too, one per player
create function inside.mates(c public.cards) returns setof public.cards language sql stable set search_path = '' as $$
  select distinct on (coalesce(o.owner, o.id)) o.* from public.cards o
   where o.id <> c.id and o.deleted_at is null and o.owner is distinct from c.owner
     and (o.round_id in (select inside.rounds_of(c.id)) or exists (select 1 from inside.asks a where a.own = o.id and a.state = 'same' and not a.dropped and a.round_id in (select inside.rounds_of(c.id))))
   order by coalesce(o.owner, o.id), o.signed_at desc nulls last, o.id
$$;

-- as in 006: partners by near_card() and mates()
create or replace function public.see_card(card uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards; r public.rounds; near integer; out jsonb; guests integer; known jsonb;
begin
  if me is null then return null; end if;
  select x.* into c from public.cards x where x.id = card; if not found then return null; end if;
  if inside.sees_round(me, c) is not true then return null; end if;
  near := inside.near_card(me, c);
  if near > 1 and not exists (select 1 from public.profiles p where p.id = c.owner) then return null; end if;
  select x.* into r from public.rounds x where x.id = c.round_id;
  out := jsonb_build_object('id', c.id, 'player', inside.person(c.owner), 'day', r.played_on, 'signed', c.signed_at is not null,
    'course', (select coalesce(jsonb_object_agg(k, r.course -> k), '{}') from unnest(array['course', 'courseId', 'club', 'layout']) k where r.course ? k),
    'tee', case when jsonb_typeof(c.data -> 'tee') = 'object' then (c.data -> 'tee') - 'gender' end,
    'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then (select coalesce(jsonb_agg(case when jsonb_typeof(h) = 'object' then
        (select coalesce(jsonb_object_agg(k, h -> k), '{}') from unnest(array['score', 'pickup', 'putts', 'fw']) k where h ? k) end order by n), '[]')
      from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n)) end)
    || (select coalesce(jsonb_object_agg(k, c.data -> k), '{}') from unnest(array['name', 'start', 'from', 'par', 'pars', 'total', 'kind', 'scoring', 'complete']) k where c.data ? k);
  if inside.wide(inside.choice(c.owner, 'hcp')) >= near and c.data ? 'hcp' then out := out || jsonb_build_object('hcp', c.data -> 'hcp'); end if;
  if near <= 1 then out := out || jsonb_build_object('teeTime', r.tee_time); end if;
  -- the route: others only once the round is signed, and never against the player's "only me"
  if near = 0 or (c.signed_at is not null and inside.choice(c.owner, 'route') <> 'me') then out := out || jsonb_strip_nulls(jsonb_build_object('route', inside.route(c.data -> 'route'))); end if;
  -- partners by name only if the viewer may see that partner's own round, otherwise "Guest" (name null)
  select greatest(0, case when jsonb_typeof(p.data -> 'round' -> 'partners') = 'array' then jsonb_array_length(p.data -> 'round' -> 'partners') else 0 end) into guests from public.card_private p where p.card_id = c.id;
  select jsonb_agg(case when inside.sees_round(me, o) then inside.person(o.owner) end order by inside.sees_round(me, o) desc nulls last, o.id) into known from inside.mates(c) o;
  known := coalesce(known, '[]'); guests := least(coalesce(guests, 0), 8);
  while jsonb_array_length(known) < guests loop known := known || 'null'::jsonb; end loop;
  out := out || jsonb_build_object('partners', known);
  return out;
end $$;
-- as in 004, and nothing at all between blocked players
create or replace function public.see_player(player uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); near integer; out jsonb; who integer;
begin
  if me is null then return null; end if;
  if inside.blocked(me, player) then return null; end if;   -- looks like a player who isn't there
  out := inside.person(player); if out is null then return null; end if;
  near := inside.near(me, player); who := inside.wide(inside.choice(player, 'rounds'));
  out := out || jsonb_build_object('follow', inside.follow_state(me, player), 'followsMe', exists (select 1 from public.follows f where f.follower = see_player.player and f.player = me and f.state = 'confirmed'),
    'locked', near > who and who > 0);   -- true = following would show the rounds
  if inside.wide(inside.choice(player, 'home')) >= near then out := out || jsonb_build_object('home', (select p.data from public.private_parts p where p.user_id = see_player.player and p.part = 'homeCourse')); end if;
  if inside.wide(inside.choice(player, 'hcp')) >= near then out := out || jsonb_build_object('hcp', (select p.data -> 'hcp' from public.private_parts p where p.user_id = see_player.player and p.part = 'profile')); end if;
  -- rounds only the player sees count for nothing, also not in the numbers
  if inside.wide(inside.choice(player, 'scores')) >= near then
    out := out || (select jsonb_build_object('count', count(*) filter (where n > 0), 'best', min(total) filter (where holes >= 18 and n >= 18)) from (
      select case when jsonb_typeof(c.data -> 'holes') = 'array' then jsonb_array_length(c.data -> 'holes') else 0 end as holes, s.n, s.total
      from public.cards c cross join lateral (select count(*) as n, sum((h ->> 'score')::integer) as total
        from jsonb_array_elements(case when jsonb_typeof(c.data -> 'holes') = 'array' then c.data -> 'holes' else '[]' end) h where h ->> 'score' ~ '^[0-9]{1,3}$') s
      where c.owner = see_player.player and c.deleted_at is null and c.signed_at is not null and inside.round_for(c) <> 'me') q);
  end if;
  out := out || jsonb_build_object('rounds', coalesce((select jsonb_agg(q.x order by q.d desc) from (
    select r.played_on as d, jsonb_build_object('id', c.id, 'day', r.played_on, 'name', c.data -> 'name', 'total', c.data -> 'total', 'par', c.data -> 'par', 'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then jsonb_array_length(c.data -> 'holes') end,
      'course', r.course -> 'course', 'courseId', r.course -> 'courseId', 'club', r.course -> 'club', 'layout', r.course -> 'layout') as x
    from public.cards c join public.rounds r on r.id = c.round_id where c.owner = see_player.player and c.signed_at is not null and inside.sees_round(me, c) order by r.played_on desc limit 50) q), '[]'));
  if near = 0 or inside.choice(player, 'places') <> 'me' then
    out := out || jsonb_build_object('most', (select jsonb_build_object('club', q.club, 'rounds', q.n) from (
      select r.course ->> 'club' as club, count(*) as n from public.cards c join public.rounds r on r.id = c.round_id
      where c.owner = see_player.player and c.signed_at is not null and inside.sees_round(me, c) and r.course ->> 'club' <> '' group by 1 order by 2 desc, 1 limit 1) q));
  end if;
  return out;
end $$;

create function public.block(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if me = block.player or not exists (select 1 from public.profiles p where p.id = block.player) then raise exception 'no_such_player'; end if;
  insert into inside.blocks (blocker, player) values (me, block.player) on conflict do nothing;
  delete from public.follows f where (f.follower = me and f.player = block.player) or (f.follower = block.player and f.player = me);
  update inside.asks a set state = 'no', data = null, answered_at = now() where a.scorer = block.player and a.player = me and a.state = 'open';
end $$;
-- following doesn't come back by itself. Rounds the two played together can be opened again
create function public.unblock(player uuid) returns void language sql security definer set search_path = '' as $$
  delete from inside.blocks b where b.blocker = auth.uid() and b.player = unblock.player
$$;
create function public.my_blocks() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(inside.person(b.player) || jsonb_build_object('at', b.created_at) order by b.created_at desc), '[]') from inside.blocks b join public.profiles p on p.id = b.player where b.blocker = auth.uid()
$$;

-- as in 006, not between blocked players. The answer is the one for a player who isn't there
create or replace function public.follow(player uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;   -- the player must see who asks
  if me = follow.player or inside.blocked(me, follow.player) or not exists (select 1 from public.profiles p where p.id = follow.player) then raise exception 'no_such_player'; end if;
  if (select count(*) from public.follows f where f.follower = me and f.state <> 'confirmed') >= 100 then raise exception 'too_many_requests'; end if;
  insert into public.follows (follower, player) values (me, follow.player) on conflict on constraint follows_pkey do nothing;
end $$;
create or replace function public.k_is_face(path text) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.photos f join public.profiles p on p.id = f.owner where f.file = path and f.name = 'profile' and f.card_id is null and f.deleted_at is null and not inside.blocked(auth.uid(), f.owner))
$$;

-- ---- search ----
-- As in 006, plus "group": friend, club or other, in this order. Only players who show their home club count as club members.
-- 200 searches by name an hour (60 by email, as before): plenty for typing, too few to copy the list of players
alter table inside.lookups add column names integer not null default 0;
create or replace function public.find_players(words text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); q text := lower(regexp_replace(trim(coalesce(words, '')), '\s+', ' ', 'g')); at boolean := left(q, 1) = '@'; mail boolean := q ~ '^[^@ ]+@[^@ ]+\.[^@ .]{2,}$'; home text; l inside.lookups; out jsonb;
begin
  if me is null then return null; end if;
  if not mail then q := ltrim(q, '@'); if length(q) < 3 or length(q) > 80 then return '[]'; end if; end if;
  insert into inside.lookups as x (user_id, hour, n, names) values (me, date_trunc('hour', now()), mail::integer, (not mail)::integer) on conflict (user_id) do update set
    n = case when x.hour = excluded.hour then x.n else 0 end + excluded.n, names = case when x.hour = excluded.hour then x.names else 0 end + excluded.names, hour = excluded.hour returning * into l;
  if (mail and l.n > 60) or (not mail and l.names > 200) then raise exception 'too_many_searches'; end if;
  home := inside.club(me);
  select coalesce(jsonb_agg(inside.person_for(me, y.id) || jsonb_build_object('follow', inside.follow_state(me, y.id), 'group', (array['friend', 'club', 'other'])[y.g]) order by y.g, y.exact desc, y.shown, y.handle), '[]') into out from (
    select x.*, case when inside.friends(me, x.id) then 1 when home is not null and inside.club(x.id) = home and inside.choice(x.id, 'home') <> 'me' then 2 else 3 end as g from (
      select p.id, p.handle, p.handle = q as exact, lower(p.name) as shown from public.profiles p
      where p.id <> me and not inside.blocked(me, p.id) and case when mail then exists (select 1 from auth.users u where u.id = p.id and lower(u.email) = q and u.email_confirmed_at is not null and inside.choice(u.id, 'email') = 'everyone')
        else starts_with(p.handle, q) or (not at and strpos(' ' || lower(p.name), ' ' || q) > 0) end) x
    order by x.exact desc, g, x.shown, x.handle limit 20) y;
  return out;
end $$;

-- ---- the scorer ----
-- what the scorer may know. The partner's card only if it can really be opened
create function inside.told(a inside.asks) returns jsonb language sql stable set search_path = '' as $$
  select case when a.own is not null and a.state in ('added', 'same', 'met') and exists (select 1 from public.cards c where c.id = a.own and inside.sees_round(a.scorer, c)) then jsonb_build_object('state', 'card', 'card', a.own)
    when a.state in ('yes', 'added', 'same', 'met') then '{"state":"in"}' else '{"state":"waiting"}' end
$$;
-- only what a card starts with: nothing a changed app could slip in
create function inside.scores(d jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(d -> 'holes') = 'array' and jsonb_array_length(d -> 'holes') between 1 and 18 then
    (select coalesce(jsonb_object_agg(k, d -> k), '{}') from (values ('start', 'number'), ('from', 'number'), ('par', 'number'), ('total', 'number'), ('pars', 'array'), ('kind', 'string')) v (k, t) where jsonb_typeof(d -> k) = t) || jsonb_build_object('complete', true, 'manual', true,
      'holes', (select jsonb_agg(jsonb_build_object('score', null, 'putts', null, 'fw', null) || case when jsonb_typeof(h) = 'object' then (select coalesce(jsonb_object_agg(k, h -> k), '{}') from (values ('score', 'number'), ('putts', 'number'), ('pickup', 'boolean'), ('saved', 'boolean')) v (k, t) where jsonb_typeof(h -> k) = t) else '{}' end order by n)
        from jsonb_array_elements(d -> 'holes') with ordinality q (h, n))) end
$$;
create function public.put_partner(round uuid, player uuid, scores jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    insert into inside.asks (round_id, scorer, player, state, own) values (put_partner.round, me, put_partner.player, case when c is not null then 'added' when inside.blocked(me, put_partner.player) then 'no' else 'open' end, c)
      on conflict on constraint asks_round_id_player_key do update set dropped = false returning * into a;
  elsif c is not null and a.own is null then
    update inside.asks x set state = 'added', own = c, data = null, dropped = false where x.id = a.id returning * into a;
  elsif a.dropped then
    update inside.asks x set dropped = false where x.id = a.id returning * into a;
  end if;
  if d is not null and a.state in ('open', 'yes') and a.data is distinct from d then update inside.asks x set data = d where x.id = a.id; end if;
  return inside.told(a);
end $$;
-- A no stays a no if the player is put in again. A card they added is theirs and stays
create function public.drop_partner(round uuid, player uuid) returns void language sql security definer set search_path = '' as $$
  update inside.asks a set dropped = true, data = null where a.round_id = drop_partner.round and a.player = drop_partner.player and a.scorer = auth.uid()
$$;
create function public.my_partners() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('round', a.round_id, 'player', a.player) || inside.told(a) order by a.created_at desc, a.id), '[]') from inside.asks a where a.scorer = auth.uid() and not a.dropped
$$;

-- ---- the player ----
-- my own round of that day at that club. The same course first, then the closest tee time. Not one that belongs to another round of this scorer (two rounds in one day)
create function inside.own_round(a inside.asks) returns uuid language sql stable set search_path = '' as $$
  select c.id from public.rounds t join public.rounds r on r.played_on = t.played_on join public.cards c on c.round_id = r.id
   where t.id = a.round_id and r.id <> t.id and c.owner = a.player and c.deleted_at is null and r.started_by is distinct from a.scorer
     and case when coalesce(t.course ->> 'courseId', '') <> '' and coalesce(r.course ->> 'courseId', '') <> '' then split_part(t.course ->> 'courseId', '/', 1) = split_part(r.course ->> 'courseId', '/', 1)
       else lower(coalesce(nullif(t.course ->> 'club', ''), t.course ->> 'course')) = lower(coalesce(nullif(r.course ->> 'club', ''), r.course ->> 'course')) end
     and not exists (select 1 from inside.asks o where o.own = c.id and o.scorer = a.scorer and o.id <> a.id and o.state in ('added', 'same') and not o.dropped)
   order by coalesce(t.course ->> 'courseId' = r.course ->> 'courseId', false) desc,
     case when t.tee_time ~ '^\d\d:\d\d' and r.tee_time ~ '^\d\d:\d\d' then abs(left(t.tee_time, 2)::integer * 60 + substr(t.tee_time, 4, 2)::integer - left(r.tee_time, 2)::integer * 60 - substr(r.tee_time, 4, 2)::integer) else 9999 end, c.id limit 1
$$;
-- One item per round, it changes with what is known: 'ask' (a player who isn't a friend put me in), 'card' (my scores are there), 'same' (I have a round of that day myself; "card" says whether they kept scores too).
-- Friends aren't asked whether I was there, so for them nothing shows before there is a card or a round of my own
create function public.partner_news() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.at desc, x.id), '[]') from (
    select a.id, a.created_at as at, jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', k.kind, 'who', inside.person_for(a.player, a.scorer), 'at', a.created_at, 'day', r.played_on,
        'course', (select coalesce(jsonb_object_agg(c, r.course -> c), '{}') from unnest(array['course', 'courseId', 'club', 'layout']) c where r.course ? c),
        'card', case when a.data is not null then jsonb_build_object('total', a.data -> 'total', 'par', a.data -> 'par', 'start', a.data -> 'start', 'from', a.data -> 'from', 'pars', a.data -> 'pars', 'holes', (select jsonb_agg(coalesce(h -> 'score', 'null') order by n) from jsonb_array_elements(a.data -> 'holes') with ordinality q (h, n))) end,
        'own', case when k.kind = 'same' then o.card end)) as item
      from inside.asks a join public.rounds r on r.id = a.round_id join public.profiles p on p.id = a.scorer cross join lateral (select inside.own_round(a) as card) o
        cross join lateral (select case when o.card is not null then 'same' when a.data is not null then 'card' when a.state = 'open' and not inside.friends(a.scorer, a.player) then 'ask' end as kind) k
     where a.player = auth.uid() and a.state in ('open', 'yes') and not a.dropped and k.kind is not null and not inside.blocked(a.scorer, a.player)
       and exists (select 1 from public.cards s where s.round_id = a.round_id and s.owner = a.scorer and s.deleted_at is null)
       and not exists (select 1 from public.cards s where s.round_id = a.round_id and s.owner = a.player)
     order by a.created_at desc limit 50) x
$$;
-- as in 007, but unsigned
create or replace function public.claim_card(token text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  select x.* into c from public.cards x join public.claim_links l on l.card_id = x.id
   where l.token_hash = sha256(convert_to(token, 'UTF8')) and l.expires_at > now() and x.deleted_at is null for update of x;
  if not found then raise exception 'link_not_valid'; end if;
  if c.owner is not null then raise exception 'already_claimed'; end if;
  if c.keeper = me or exists (select 1 from public.cards o where o.round_id = c.round_id and o.owner = me) then raise exception 'already_in_round'; end if;
  update public.cards set owner = me, claimed_at = now(), kept_data = data, data = data - 'linkPars' || '{"complete": false}', signed_at = null where id = c.id;
  delete from public.claim_links where card_id = c.id;
  return c.id;
end $$;

-- Gives the player's card back, if there is one now. 'no' also takes back a 'same'
create function public.answer_partner(ask uuid, answer text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a inside.asks; c uuid;
begin
  select x.* into a from inside.asks x where x.id = ask and x.player = me for update;
  if not found or (answer <> 'no' and (a.dropped or inside.blocked(a.scorer, me))) then raise exception 'no_such_round'; end if;
  if answer = 'yes' then
    update inside.asks x set state = 'yes', answered_at = now() where x.id = a.id and x.state = 'open';
  elsif answer = 'no' then
    update inside.asks x set state = 'no', data = null, own = null, answered_at = now() where x.id = a.id and x.state in ('open', 'yes', 'same', 'met');
  elsif answer = 'add' then
    if a.state = 'added' then return jsonb_build_object('card', a.own); end if;   -- the answer got lost on the way, and the phone asks again
    if a.state not in ('open', 'yes') or a.data is null then raise exception 'no_such_round'; end if;
    if exists (select 1 from public.cards o where o.round_id = a.round_id and o.owner = me) then raise exception 'already_in_round'; end if;
    c := gen_random_uuid();
    insert into public.cards (id, round_id, owner, keeper, data, kept_data, claimed_at) values (c, a.round_id, me, a.scorer, a.data || '{"complete": false}', a.data, now());   -- unsigned
    update inside.asks x set state = 'added', own = c, data = null, answered_at = now() where x.id = a.id;
  elsif answer = 'same' then
    if a.state = 'same' then return jsonb_build_object('card', a.own); end if;
    c := inside.own_round(a); if a.state not in ('open', 'yes') or c is null then raise exception 'no_such_round'; end if;
    update inside.asks x set state = 'same', own = c, data = null, answered_at = now() where x.id = a.id;
    -- did I put the scorer into my round as well? Then that is answered too, without a question to them: both can open the other's card already
    update inside.asks x set state = 'met', data = null, answered_at = now(), own = (select s.id from public.cards s where s.round_id = a.round_id and s.owner = a.scorer and s.deleted_at is null)
      where x.scorer = me and x.player = a.scorer and x.state in ('open', 'yes') and x.round_id = (select o.round_id from public.cards o where o.id = c);
  else raise exception 'no_such_answer'; end if;
  return jsonb_build_object('card', c);
end $$;

-- ---- cleaning up ----
-- a no keeps its row, without scores, or the same player could ask again and again
create or replace function inside.sweep_cards() returns void language sql set search_path = '' as $$
  delete from public.claim_links l where l.expires_at <= now();
  delete from public.cards c where c.owner is null and c.created_at < now() - interval '90 days' and not exists (select 1 from public.claim_links l where l.card_id = c.id);
  update inside.asks a set data = null where a.data is not null and a.created_at < now() - interval '90 days'
$$;
-- the scorer deletes the round: what nobody added goes at once
create or replace function inside.drop_kept() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cards c where c.round_id = new.round_id and c.owner is null and c.keeper = new.owner;
  update inside.asks a set data = null where a.round_id = new.round_id and a.scorer = new.owner and a.data is not null; return null;
end $$;

revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.block(uuid), public.unblock(uuid), public.my_blocks(), public.put_partner(uuid, uuid, jsonb), public.drop_partner(uuid, uuid), public.my_partners(), public.partner_news(), public.answer_partner(uuid, text) from public, anon, authenticated;
grant execute on function public.block(uuid), public.unblock(uuid), public.my_blocks(), public.put_partner(uuid, uuid, jsonb), public.drop_partner(uuid, uuid), public.my_partners(), public.partner_news(), public.answer_partner(uuid, text) to authenticated;

commit;
