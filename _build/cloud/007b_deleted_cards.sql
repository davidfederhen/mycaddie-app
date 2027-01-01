-- Keddie cloud, step 7b: a round that came by a link and was deleted by its player must not stop the syncing (David's test, 2027-01-01).
-- The phones ask for "my cards, with their round". Of a deleted card of somebody else's round the round was hidden, the answer said "round: null", and the app stopped there, every time, on every device.
-- Now a player may still read the round (day, course, tee time) their own deleted card belongs to. The other cards of that round stay hidden from them, as before.
-- Goes in before 008: the two don't touch each other.

begin;

-- with the owner's rights, like k_played_in(): a rule on rounds that reads cards, whose rule reads rounds
create function public.k_had_card(r uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cards c where c.round_id = r and c.owner = (select auth.uid()))
$$;
revoke all on function public.k_had_card(uuid) from public, anon, authenticated;
grant execute on function public.k_had_card(uuid) to authenticated;
create policy "see, own card deleted" on public.rounds for select to authenticated using (public.k_had_card(id));

commit;
