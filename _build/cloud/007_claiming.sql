-- Keddie cloud, step 7: handing a scorecard to the player it belongs to, by a link. Applied on 31 December 2026, never edit: later changes go into a new file.
-- The sender's phone writes a card without an owner (001: cards.write), create_claim_link() gives the link, https://keddie.app/c/<token> shows the card.
--   card_by_link(token)   the card, for anybody who has the link, signed in or not: scores, course, day, first names. Nothing else
--   reject_card(token)    "This isn't my card": the copy in the cloud is gone. The sender keeps what they wrote on their own phone
--   hand_card(...)        the sender's side in one step: writes the card and gives the link, or corrects a card nobody has saved yet (same link)
--   claim_card(token)     as in 001. New: a finished card counts as signed, because saving it is the player's yes
--   kept_cards()          what became of the cards I wrote for others: open or saved. A card that is missing here is gone
-- A card nobody saved goes after 90 days (inside.sweep_cards), and at once when the sender deletes the round.

begin;

create function inside.sweep_cards() returns void language sql set search_path = '' as $$
  delete from public.claim_links l where l.expires_at <= now();
  delete from public.cards c where c.owner is null and c.created_at < now() - interval '90 days' and not exists (select 1 from public.claim_links l where l.card_id = c.id)
$$;

-- 22 letters and digits instead of 64: about 120 random bits, short enough for a message
create or replace function public.create_claim_link(card uuid) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); token text;
begin
  perform 1 from public.cards c where c.id = card and c.owner is null and c.keeper = me and c.deleted_at is null;
  if not found then raise exception 'not_your_card'; end if;
  if (select count(*) from public.claim_links l where l.created_by = me and l.expires_at > now()) >= 300 then raise exception 'too_many_links'; end if;
  token := translate(encode(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', 'xy');
  insert into public.claim_links (token_hash, card_id, created_by) values (sha256(convert_to(token, 'UTF8')), card, me);
  perform inside.sweep_cards();   -- after the new link is in, or an old card would go right now
  return token;
end $$;

create function inside.card_of(token text) returns uuid language sql stable set search_path = '' as $$
  select c.id from public.claim_links l join public.cards c on c.id = l.card_id
   where length(token) between 20 and 64 and l.token_hash = sha256(convert_to(token, 'UTF8')) and l.expires_at > now() and c.owner is null and c.deleted_at is null
$$;

create function public.card_by_link(token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('player', split_part(trim(c.player_name), ' ', 1), 'by', (select split_part(trim(p.name), ' ', 1) from public.profiles p where p.id = c.keeper), 'day', r.played_on,
    'course', (select coalesce(jsonb_object_agg(k, r.course -> k), '{}') from unnest(array['course', 'club', 'layout']) k where r.course ? k),
    'holes', case when jsonb_typeof(c.data -> 'holes') = 'array' then (select coalesce(jsonb_agg(case when jsonb_typeof(h) = 'object' then
        (select coalesce(jsonb_object_agg(k, h -> k), '{}') from unnest(array['score', 'pickup']) k where h ? k) end order by n), '[]') from jsonb_array_elements(c.data -> 'holes') with ordinality q (h, n)) else '[]'::jsonb end)
    || (select coalesce(jsonb_object_agg(k, c.data -> k), '{}') from unnest(array['start', 'par']) k where c.data ? k) || jsonb_build_object('pars', coalesce(c.data -> 'linkPars', c.data -> 'pars'))   -- linkPars = par of each hole on the card, only for this page
  from public.cards c join public.rounds r on r.id = c.round_id where c.id = inside.card_of(token)
$$;

create function public.reject_card(token text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cards c where c.id = inside.card_of(token) and c.owner is null; return found;
end $$;

create or replace function public.claim_card(token text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  select x.* into c from public.cards x join public.claim_links l on l.card_id = x.id
   where l.token_hash = sha256(convert_to(token, 'UTF8')) and l.expires_at > now() and x.deleted_at is null for update of x;
  if not found then raise exception 'link_not_valid'; end if;
  if c.owner is not null then raise exception 'already_claimed'; end if;
  if c.keeper = me or exists (select 1 from public.cards o where o.round_id = c.round_id and o.owner = me) then raise exception 'already_in_round'; end if;
  update public.cards set owner = me, claimed_at = now(), kept_data = data, data = data - 'linkPars', signed_at = case when data -> 'complete' = 'true'::jsonb then now() end where id = c.id;
  delete from public.claim_links where card_id = c.id;
  return c.id;
end $$;

create function public.hand_card(round uuid, player text, data jsonb, card uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards; id uuid;
begin
  if not exists (select 1 from public.rounds r where r.id = hand_card.round and r.started_by = me) then raise exception 'not_your_round'; end if;
  if card is not null then
    select x.* into c from public.cards x where x.id = card and x.keeper = me and x.round_id = hand_card.round and x.deleted_at is null for update;
    if found and c.owner is not null then raise exception 'card_saved'; end if;
    if found and exists (select 1 from public.claim_links l where l.card_id = c.id and l.expires_at > now()) then
      update public.cards x set player_name = hand_card.player, data = hand_card.data where x.id = c.id; return jsonb_build_object('id', c.id);
    end if;
  end if;   -- refused or too old: a new card with a new link
  if (select count(*) from public.cards x where x.round_id = hand_card.round and x.owner is null) >= 12 then raise exception 'too_many_links'; end if;
  id := gen_random_uuid();
  insert into public.cards (id, round_id, keeper, player_name, data) values (id, hand_card.round, me, hand_card.player, hand_card.data);
  return jsonb_build_object('id', id, 'token', public.create_claim_link(id));
end $$;

create function public.kept_cards() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(c.id, case when c.owner is null then 'open' else 'saved' end), '{}') from public.cards c
   where c.keeper = auth.uid() and c.owner is distinct from auth.uid() and (c.owner is not null or c.deleted_at is null)
$$;

-- the sender deletes the round: cards nobody saved go with it. Saved ones belong to their players and stay
create function inside.drop_kept() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cards c where c.round_id = new.round_id and c.owner is null and c.keeper = new.owner; return null;
end $$;
create trigger drop_kept after update of deleted_at on public.cards for each row when (new.deleted_at is not null and old.deleted_at is null and new.owner is not null) execute function inside.drop_kept();

revoke all on function inside.sweep_cards(), inside.card_of(text), inside.drop_kept() from public, anon, authenticated;
revoke all on function public.card_by_link(text), public.reject_card(text), public.kept_cards(), public.hand_card(uuid, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.card_by_link(text), public.reject_card(text) to anon, authenticated;
grant execute on function public.kept_cards(), public.hand_card(uuid, text, jsonb, uuid) to authenticated;

-- every night, where the database has a clock (Supabase does, the test server doesn't)
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('keddie-unclaimed-cards', '17 3 * * *', 'select inside.sweep_cards()');
  end if;
end $$;

commit;
