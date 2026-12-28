-- Keddie cloud, step 1: accounts, rounds and cards. Runs on Supabase (Postgres, schema "auth" and auth.uid() come from there).
-- Plan: https://claude.ai/artifact/XoifqbPNfS5eWwiAobyVdN
--
-- One ROUND is the shared event. Each player has one CARD in it.
--   owner  = the account the card belongs to. Empty until the player claims it.
--   keeper = the account that wrote the card down. The keeper may change it only while it has no owner.
-- Nobody outside the round can read a card yet, whatever its visibility says. Followers and public profiles add their own rules later.
-- Phones save first and send later: they create the ids, "rev" goes up with every change, and a phone sends the rev it last saw
-- (update ... where id = ? and rev = ?). No row back = somebody was faster, so read again before writing.
-- Deleting marks deleted_at, so the other phone learns about it instead of bringing the round back.

begin;

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  handle     text not null check (handle ~ '^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$'),
  name       text not null default '' check (length(name) <= 80),
  rev        bigint not null default 1,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  constraint profiles_handle_taken unique (handle),
  constraint profiles_handle_reserved check (handle not in ('admin', 'keddie', 'support', 'help', 'official', 'root'))
);

-- Everything that belongs to the player alone and not to a round: profile details, bags, settings, handicap history, pins, course notes.
-- One row per part, so changing the bag on one phone never overwrites the settings from another.
create table public.private_parts (
  user_id    uuid not null references auth.users (id) on delete cascade,
  part       text not null check (part ~ '^[a-zA-Z]{1,40}$'),
  data       jsonb not null check (octet_length(data::text) <= 1000000),
  rev        bigint not null default 1,
  changed_at timestamptz not null default now(),
  primary key (user_id, part)
);

create table public.rounds (
  id         uuid primary key,
  started_by uuid references auth.users (id) on delete set null,
  local_id   text not null check (length(local_id) <= 60),   -- the round's id on the phone; sending the same round twice can't create two
  played_on  date not null,
  tee_time   text not null default '' check (length(tee_time) <= 10),
  course     jsonb not null default '{}' check (octet_length(course::text) <= 50000),
  rev        bigint not null default 1,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  constraint rounds_sent_twice unique (started_by, local_id)
);

create table public.cards (
  id           uuid primary key,
  round_id     uuid not null references public.rounds (id) on delete cascade,
  owner        uuid references auth.users (id) on delete cascade,
  keeper       uuid references auth.users (id) on delete set null,
  player_name  text not null default '' check (length(player_name) <= 80),
  data         jsonb not null default '{}' check (octet_length(data::text) <= 200000),   -- holes, tee, handicap of the day, scoring
  signed_at    timestamptz,
  visibility   text not null default 'followers' check (visibility in ('only_me', 'followers', 'everyone'))   /* David, 2026-12-28: visible unless the player says otherwise (Private round, privacy settings). The app's 'me' = only_me */,
  kept_data    jsonb,          -- what the keeper had written when the card was claimed, to show "David wrote 5, Tom 4"
  claimed_at   timestamptz,
  rev          bigint not null default 1,
  created_at   timestamptz not null default now(),
  changed_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  constraint cards_one_per_player unique (round_id, owner)
);
create index cards_by_owner on public.cards (owner, changed_at);
create index cards_by_keeper on public.cards (keeper, changed_at);

-- Notes, single shots, bag: only ever for the owner, that's why it isn't part of the card.
create table public.card_private (
  card_id    uuid primary key references public.cards (id) on delete cascade,
  owner      uuid not null references auth.users (id) on delete cascade,
  data       jsonb not null default '{}' check (octet_length(data::text) <= 1000000),
  rev        bigint not null default 1,
  changed_at timestamptz not null default now()
);
create index card_private_by_owner on public.card_private (owner);

-- Only a fingerprint of the link is stored, so nobody who sees this table can use it.
create table public.claim_links (
  token_hash bytea primary key,
  card_id    uuid not null references public.cards (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '90 days'
);
create index claim_links_by_card on public.claim_links (card_id);
create index claim_links_by_creator on public.claim_links (created_by);

-- ---- every change counts up ----
create function public.k_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.rev := old.rev + 1; new.changed_at := now(); return new; end $$;
create trigger touch before update on public.profiles      for each row execute function public.k_touch();
create trigger touch before update on public.private_parts for each row execute function public.k_touch();
create trigger touch before update on public.rounds        for each row execute function public.k_touch();
create trigger touch before update on public.cards         for each row execute function public.k_touch();
create trigger touch before update on public.card_private  for each row execute function public.k_touch();

-- ---- who may do what ----
-- Runs with the owner's rights because a rule on cards that reads cards would call itself.
create function public.k_played_in(r uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cards c where c.round_id = r and c.owner = (select auth.uid()) and c.deleted_at is null)
$$;
create function public.k_started(r uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rounds x where x.id = r and x.started_by = (select auth.uid()))
$$;

alter table public.profiles      enable row level security;
alter table public.private_parts enable row level security;
alter table public.rounds        enable row level security;
alter table public.cards         enable row level security;
alter table public.card_private  enable row level security;
alter table public.claim_links   enable row level security;   -- no rules on purpose: only the functions below reach it

create policy own on public.profiles      for all to authenticated using (id = (select auth.uid()))      with check (id = (select auth.uid()));
create policy own on public.private_parts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy see    on public.rounds for select to authenticated using (started_by = (select auth.uid()) or public.k_played_in(id));
create policy start  on public.rounds for insert to authenticated with check (started_by = (select auth.uid()));
create policy change on public.rounds for update to authenticated using (started_by = (select auth.uid())) with check (started_by = (select auth.uid()));

create policy see on public.cards for select to authenticated using (
  owner = (select auth.uid()) or (owner is null and keeper = (select auth.uid()))
  or (deleted_at is null and (public.k_played_in(round_id) or public.k_started(round_id))));
create policy write on public.cards for insert to authenticated with check (
  keeper = (select auth.uid()) and (owner is null or owner = (select auth.uid())) and public.k_started(round_id));
create policy change on public.cards for update to authenticated
  using      (owner = (select auth.uid()) or (owner is null and keeper = (select auth.uid())))
  with check (owner = (select auth.uid()) or (owner is null and keeper = (select auth.uid())));

create policy own on public.card_private for all to authenticated using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.cards c where c.id = card_id and c.owner = (select auth.uid())));

-- Which columns a phone may write. Owner, keeper, round and rev are missing from the updates, so no phone can hand a card to somebody.
revoke all on public.profiles, public.private_parts, public.rounds, public.cards, public.card_private, public.claim_links from public, anon, authenticated;
grant select, insert (id, handle, name), update (handle, name) on public.profiles to authenticated;
grant select, insert (user_id, part, data), update (data) on public.private_parts to authenticated;
grant select, insert (id, started_by, local_id, played_on, tee_time, course), update (played_on, tee_time, course) on public.rounds to authenticated;
grant select, insert (id, round_id, owner, keeper, player_name, data, signed_at, visibility, deleted_at),
      update (player_name, data, signed_at, visibility, deleted_at) on public.cards to authenticated;
grant select, insert (card_id, owner, data), update (data) on public.card_private to authenticated;

-- ---- claiming a card ----
create function public.create_claim_link(card uuid) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); token text;
begin
  perform 1 from public.cards c where c.id = card and c.owner is null and c.keeper = me and c.deleted_at is null;
  if not found then raise exception 'not_your_card'; end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.claim_links (token_hash, card_id, created_by) values (sha256(convert_to(token, 'UTF8')), card, me);
  return token;
end $$;

create function public.claim_card(token text) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.cards;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  select x.* into c from public.cards x join public.claim_links l on l.card_id = x.id
   where l.token_hash = sha256(convert_to(token, 'UTF8')) and l.expires_at > now() and x.deleted_at is null for update of x;
  if not found then raise exception 'link_not_valid'; end if;
  if c.owner is not null then raise exception 'already_claimed'; end if;
  if c.keeper = me or exists (select 1 from public.cards o where o.round_id = c.round_id and o.owner = me) then raise exception 'already_in_round'; end if;
  update public.cards set owner = me, claimed_at = now(), kept_data = data where id = c.id;
  delete from public.claim_links where card_id = c.id;
  return c.id;
end $$;

-- ---- deleting the account ----
-- Takes everything of mine, also cards I wrote for people who never claimed them. A card somebody claimed is theirs and stays.
create function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  delete from public.cards where owner = me or (owner is null and keeper = me);
  delete from public.rounds r where r.started_by = me and not exists (select 1 from public.cards c where c.round_id = r.id);
  delete from auth.users where id = me;
end $$;

revoke all on function public.k_touch(), public.k_played_in(uuid), public.k_started(uuid), public.create_claim_link(uuid), public.claim_card(text), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.k_played_in(uuid), public.k_started(uuid), public.create_claim_link(uuid), public.claim_card(text), public.delete_my_account() to authenticated;

commit;
