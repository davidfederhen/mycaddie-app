-- Keddie cloud, step 3: no new photo files for an account that is gone.
-- A second phone can stay signed in for up to an hour after the account was deleted. The tables refuse it already (no such user), but a photo is
-- sent as a file first, and that file would stay behind with nobody to delete it.

begin;

create function public.k_account_exists() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = (select auth.uid()))
$$;
revoke all on function public.k_account_exists() from public, anon, authenticated;
grant execute on function public.k_account_exists() to authenticated;

alter policy "photos: own folder, add" on storage.objects
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.k_account_exists()));

commit;
