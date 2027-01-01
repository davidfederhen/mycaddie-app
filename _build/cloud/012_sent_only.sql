-- Keddie cloud, step 12: no scorecard without the scorer's tap, and a way back (David, 2 January 2027). Needs 011.
--   take_back_partner(round, player, handed)   partners on keddie: the scores leave the server until the partner saved them. false = saved already. They stay in the round
--   clear_person(person, round)                partners who aren't: the scorer cleared the card, the person stays in the round
--
-- 1. Only what was sent is behind a link.
-- A link stays the same for all rounds of a person, and somebody may hold it or have the offer open already. A round added later was behind it as soon as its scores were complete.
-- Now a card is offered only once it was sent (person_sent, connect_person). Exception: nothing of this person was sent yet. Then nobody can hold the link, unless the message "it went out" got lost on the way, and the page must not be empty.

begin;

create or replace function inside.offered(p inside.people) returns setof inside.person_cards language sql stable set search_path = '' as $$
  select c.* from inside.person_cards c where c.person = p.id and c.data is not null and c.taken_at is null and not c.refused and inside.round_lives(c.round_id, p.keeper)
    and (c.sent_at is not null or not exists (select 1 from inside.person_cards s where s.person = p.id and s.sent_at is not null))
$$;

-- 2. Taking back. handed = the tap that is taken back, by the scorer's own clock: only a later tap sends again, also from a second phone that still has the old one.
create table inside.taken_back (
  round_id uuid not null references public.rounds (id) on delete cascade,
  player   uuid not null references auth.users (id) on delete cascade,
  handed   bigint not null,
  primary key (round_id, player)
);
create index taken_back_by_player on inside.taken_back (player);
alter table inside.taken_back enable row level security;
revoke all on inside.taken_back from public, anon, authenticated;

-- a no isn't told here either: it looks as if the scores had been taken back
create function public.take_back_partner(round uuid, player uuid, handed bigint default 0) returns boolean language plpgsql security definer set search_path = '' as $$
declare a inside.asks;
begin
  select x.* into a from inside.asks x where x.round_id = take_back_partner.round and x.player = take_back_partner.player and x.scorer = auth.uid() for update;
  if not found then return true; end if;
  if a.state in ('added', 'same', 'met') then return false; end if;
  update inside.asks x set data = null where x.id = a.id;
  insert into inside.taken_back as t values (a.round_id, a.player, greatest(coalesce(take_back_partner.handed, 0), 0)) on conflict on constraint taken_back_pkey do update set handed = greatest(t.handed, excluded.handed);
  return true;
end $$;
create or replace function public.my_partners() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('round', a.round_id, 'player', a.player) || inside.told(a) || case when t.handed is null then '{}' else jsonb_build_object('back', t.handed) end order by a.created_at desc, a.id), '[]')
  from inside.asks a left join inside.taken_back t on t.round_id = a.round_id and t.player = a.player where a.scorer = auth.uid() and not a.dropped
$$;

-- 3. Clearing a card. What the player took is theirs; a refused one stays refused
create function public.clear_person(person uuid, round uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p inside.people := inside.my_person(person);
begin
  update inside.person_cards c set data = null, sent_at = null where c.person = p.id and c.round_id = clear_person.round and c.taken_at is null and not c.refused;
end $$;

revoke all on function public.take_back_partner(uuid, uuid, bigint), public.clear_person(uuid, uuid) from public, anon, authenticated;
grant execute on function public.take_back_partner(uuid, uuid, bigint), public.clear_person(uuid, uuid) to authenticated;

commit;
