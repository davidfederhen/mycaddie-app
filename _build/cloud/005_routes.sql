-- Keddie cloud, step 5: the way the player took. Two separate things:
--   tracks                the raw points of the recorder (KeddieTrack.swift: place, time, battery), as text. ONLY the owner, never handed out: they tell the time
--                         of day and can include the way to the car or the hotel.
--   cards.data -> route   the line on the round's card, first tee to last green, without times. The app works it out and sends it with the round.
--                         see_card() hands it out once the round is signed, to whoever may see the round, unless the player chose "only me" (id "route").
-- A deleted round takes its track along at once. Deleting the account takes everything (the rows hang on the cards and the account).

begin;

create table public.tracks (
  card_id    uuid primary key references public.cards (id) on delete cascade,
  owner      uuid not null references auth.users (id) on delete cascade,
  mark       text not null check (length(mark) between 1 and 40),                    -- fingerprint, so a phone knows the account has it already
  data       text not null check (octet_length(data) between 1 and 3000000),         -- 100 to 200 KB for a round
  size       integer generated always as (octet_length(data)) stored,
  rev        bigint not null default 1,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now()
);
create index tracks_by_owner on public.tracks (owner);
create trigger touch before update on public.tracks for each row execute function public.k_touch();

alter table public.tracks enable row level security;
create policy see    on public.tracks for select to authenticated using (owner = (select auth.uid()));
create policy add    on public.tracks for insert to authenticated with check (owner = (select auth.uid())
  and exists (select 1 from public.cards c where c.id = card_id and c.owner = (select auth.uid()) and c.deleted_at is null));
create policy change on public.tracks for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid())
  and exists (select 1 from public.cards c where c.id = card_id and c.owner = (select auth.uid()) and c.deleted_at is null));
create policy remove on public.tracks for delete to authenticated using (owner = (select auth.uid()));
revoke all on public.tracks from public, anon, authenticated;
grant select, delete, insert (card_id, owner, mark, data), update (card_id, owner, mark, data) on public.tracks to authenticated;

create function inside.drop_track() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tracks t where t.card_id = new.id; return null;
end $$;
revoke all on function inside.drop_track() from public, anon, authenticated;
create trigger drop_track after update of deleted_at on public.cards for each row when (new.deleted_at is not null and old.deleted_at is null) execute function inside.drop_track();

-- the new line of the privacy list, equal to K_PRIV in the app
insert into inside.privacy values
  ('route',    'round',    '{round,me}');

-- only what the drawing needs, and nothing at all if it doesn't look like a route
create function inside.route(r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(r) = 'object' and octet_length(r::text) <= 20000 and jsonb_typeof(r -> 'v') = 'number' and jsonb_typeof(r -> 's') = 'array' then jsonb_build_object('v', r -> 'v',
    's', (select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'string' then x else '""'::jsonb end order by n), '[]') from jsonb_array_elements(r -> 's') with ordinality q (x, n)),
    'h', case when jsonb_typeof(r -> 'h') = 'array' then (select coalesce(jsonb_agg(x order by n) filter (where jsonb_typeof(x) = 'array'), '[]') from jsonb_array_elements(r -> 'h') with ordinality q (x, n)) else '[]'::jsonb end) end
$$;
revoke all on function inside.route(jsonb) from public, anon, authenticated;

-- see_card() as in 004, plus the route
create or replace function public.see_card(card uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards; r public.rounds; near integer; out jsonb; guests integer; known jsonb;
begin
  if me is null then return null; end if;
  select x.* into c from public.cards x where x.id = card; if not found then return null; end if;
  if inside.sees_round(me, c) is not true then return null; end if;
  near := inside.near(me, c.owner, c.round_id);
  if near > 1 and not exists (select 1 from public.profiles p where p.id = c.owner) then return null; end if;
  select x.* into r from public.rounds x where x.id = c.round_id;
  out := jsonb_build_object('id', c.id, 'player', inside.person(c.owner), 'day', r.played_on, 'signed', c.signed_at is not null,
    'course', (select coalesce(jsonb_object_agg(k, r.course -> k), '{}') from unnest(array['course', 'courseId', 'club', 'layout']) k where r.course ? k),
    'tee', case when jsonb_typeof(c.data -> 'tee') = 'object' then (c.data -> 'tee') - 'gender' end,
    'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then (select coalesce(jsonb_agg(case when jsonb_typeof(h) = 'object' then
        (select coalesce(jsonb_object_agg(k, h -> k), '{}') from unnest(array['score', 'pickup', 'putts', 'fw']) k where h ? k) end order by n), '[]')
      from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n)) end)
    || (select coalesce(jsonb_object_agg(k, c.data -> k), '{}') from unnest(array['name', 'start', 'par', 'pars', 'total', 'kind', 'scoring', 'complete']) k where c.data ? k);
  if inside.wide(inside.choice(c.owner, 'hcp')) >= near and c.data ? 'hcp' then out := out || jsonb_build_object('hcp', c.data -> 'hcp'); end if;
  if near <= 1 then out := out || jsonb_build_object('teeTime', r.tee_time); end if;
  -- the route: others only once the round is signed, and never against the player's "only me"
  if near = 0 or (c.signed_at is not null and inside.choice(c.owner, 'route') <> 'me') then out := out || jsonb_strip_nulls(jsonb_build_object('route', inside.route(c.data -> 'route'))); end if;
  -- partners by name only if the viewer may see that partner's own round, otherwise "Guest" (name null)
  select greatest(0, case when jsonb_typeof(p.data -> 'round' -> 'partners') = 'array' then jsonb_array_length(p.data -> 'round' -> 'partners') else 0 end) into guests from public.card_private p where p.card_id = c.id;
  select jsonb_agg(case when inside.sees_round(me, o) then inside.person(o.owner) end order by inside.sees_round(me, o) desc nulls last, o.id) into known from public.cards o where o.round_id = c.round_id and o.id <> c.id and o.deleted_at is null;
  known := coalesce(known, '[]'); guests := least(coalesce(guests, 0), 8);
  while jsonb_array_length(known) < guests loop known := known || 'null'::jsonb; end loop;
  out := out || jsonb_build_object('partners', known);
  return out;
end $$;

commit;
