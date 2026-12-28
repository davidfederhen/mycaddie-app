-- Keddie cloud, step 2: photos. The pictures lie as files in a private bucket, one folder per account; this table says what each one is.
-- Kinds, by name: a photo of a round ("p1798…-0", as on the phone), "scorecard" (both with card_id), "profile" and "original" (no card_id).
-- A file never changes: a new picture gets a new file, then the row points to it, then the old file goes. So a half-finished send never shows a broken photo.
-- Order when sending: file, then row. Order when deleting: row (deleted_at), then file.
-- Only the owner can reach photos, whatever the round's visibility says. Showing them to others comes later, through the server.

begin;

create table public.photos (
  id         uuid primary key,
  owner      uuid not null references auth.users (id) on delete cascade,
  card_id    uuid references public.cards (id) on delete cascade,
  name       text not null check (length(name) between 1 and 60),
  file       text not null check (length(file) <= 120),
  type       text not null default 'image/jpeg' check (type in ('image/jpeg', 'image/png', 'image/webp')),
  size       integer not null default 0,
  mark       text not null default '' check (length(mark) <= 40),                    -- fingerprint of the picture, so a phone knows it already has it
  data       jsonb not null default '{}' check (octet_length(data::text) <= 5000),   -- hole, time, framing, cover
  rev        bigint not null default 1,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint photos_once unique nulls not distinct (owner, card_id, name),
  constraint photos_own_folder check (file like owner::text || '/%')
);
create index photos_by_owner on public.photos (owner, changed_at);
create index photos_by_card on public.photos (card_id);
create trigger touch before update on public.photos for each row execute function public.k_touch();

alter table public.photos enable row level security;
create policy see    on public.photos for select to authenticated using (owner = (select auth.uid()));
create policy add    on public.photos for insert to authenticated with check (owner = (select auth.uid())
  and (card_id is null or exists (select 1 from public.cards c where c.id = card_id and c.owner = (select auth.uid()))));
create policy change on public.photos for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
revoke all on public.photos from public, anon, authenticated;
grant select, insert (id, owner, card_id, name, file, type, size, mark, data), update (file, type, size, mark, data, deleted_at) on public.photos to authenticated;

-- ---- the files ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);
create policy "photos: own folder, read"   on storage.objects for select to authenticated using      (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos: own folder, add"    on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos: own folder, delete" on storage.objects for delete to authenticated using      (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- no update on purpose: files never change

-- ---- deleting the account ----
-- The database can't delete files, only Supabase's storage can. So the app empties the folder first, and an account with files left is refused:
-- otherwise pictures of a deleted account would stay behind with nobody to delete them.
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name like me::text || '/%') then raise exception 'delete_photos_first'; end if;
  delete from public.cards where owner = me or (owner is null and keeper = me);
  delete from public.rounds r where r.started_by = me and not exists (select 1 from public.cards c where c.round_id = r.id);
  delete from auth.users where id = me;
end $$;

commit;
