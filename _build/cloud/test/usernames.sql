-- Changing the username, names kept for 90 days, codes in invite links (010_usernames.sql). Every line is one check.
\set ON_ERROR_STOP on
\o /dev/null
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x from unnest(array['d','a','b','c']) x;
create table public.results (n serial, ok boolean, what text); grant all on public.results to anon, authenticated; grant all on sequence public.results_n_seq to anon, authenticated;
create table public.box (k text primary key, v text); grant all on public.box to authenticated;
create function public.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when who = '' then '' else '00000000-0000-0000-0000-00000000000' || who end, false) $$;
create function public.t(what text, q text) returns void language plpgsql as $$ declare b boolean; begin begin execute 'select ' || q into b; exception when others then b := false; what := what || ' [' || sqlerrm || ']'; end; insert into public.results(ok, what) values (coalesce(b, false), what); end $$;
create function public.no(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; if n > 0 then raise exception 'KDONE'; end if; insert into public.results(ok, what) values (true, what); exception when others then insert into public.results(ok, what) values (sqlerrm <> 'KDONE', what || ' (' || sqlerrm || ')'); end; end $$;
create function public.pid(who text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function public.later(days int) returns void language sql security definer as $$ update inside.old_names set until = until - make_interval(days => days) $$;
create function public.kept() returns bigint language sql security definer as $$ select count(*) from inside.old_names $$;
grant execute on all functions in schema public to authenticated;

set role authenticated;
select be('d'); select set_me('david','David F'); select t('The first username is no change', $$my_handle()->>'handle'='david' and my_handle()->>'left'='2' and not my_handle() ? 'again'$$);
select t('It brings a code of 12 signs, always the same', $$set_me('david','David F')->>'code' ~ '^[0-9a-f]{12}$' and set_me('david','David F')->>'code'=my_handle()->>'code'$$);
insert into box select 'code', my_handle()->>'code';
select t('Another name for the person is no change either', $$set_me('david','David Fed')->>'ok'='true'$$); select t('so both changes are left', $$my_handle()->>'left'='2'$$);
select t('First change', $$set_me('dave','David F')->>'handle'='dave'$$); select t('one is left', $$my_handle()->>'left'='1'$$); select t('The code stays', $$my_handle()->>'code'=(select v from box where k='code')$$);
select be('a'); select set_me('anna','Anna'); select t('The old name is kept: taken for others', $$check_handle('David')='taken' and set_me('david','Anna')='{"ok":false,"why":"taken"}' and my_handle()->>'left'='2'$$);
select no('also when writing the table directly', $$update profiles set handle='david' where id=auth.uid()$$);
select be('b'); select no('and for a new player', $$insert into profiles(id,handle) values (auth.uid(),'david')$$); select t('who is told "taken"', $$set_me('david','Ben')->>'why'='taken'$$); select t('and still has no username', $$my_handle() is null$$);
select be('d'); select t('My old name says mine', $$check_handle('david')='mine'$$); select t('I can take it back, now the other one is kept', $$set_me('david','David F')->>'ok'='true' and my_handle()->>'left'='1' and check_handle('dave')='mine'$$);
select t('Second change', $$set_me('dfed','David F')->>'ok'='true'$$); select t('none is left', $$my_handle()->>'left'='0'$$);
select t('No third: says when', $$check_handle('newone')='limit' and set_me('newone','David F')->>'why'='limit' and set_me('newone','David F')->>'handle'='dfed' and (set_me('newone','x')->>'again')::timestamptz between now()+interval '89 days' and now()+interval '91 days' and my_handle() ? 'again'$$);
select no('nor directly in the table', $$update profiles set handle='newone' where id=auth.uid()$$);
select t('A taken name says taken, not limit', $$check_handle('anna')='taken'$$); select t('The name of the person still changes', $$set_me('dfed','Dave')->>'ok'='true'$$); select t('and shows', $$see_player(pid('d'))->>'name'='Dave'$$);
select t('Taking an old one back is always possible', $$set_me('dave','David F')->>'ok'='true' and my_handle()->>'left'='0' and check_handle('dfed')='mine' and kept()=2$$);
-- links
select be('a'); select t('A link with the old name leads to the player', $$open_invite('dfed')->>'handle'='dave' and open_invite('@DAVID')->>'id'=pid('d')::text and open_invite('dave')->>'follow'='none'$$);
select t('The code leads there, whatever the name says', $$open_invite('anna',(select v from box where k='code'))->>'handle'='dave'$$);
select t('A wrong code leads nowhere, not to the name', $$open_invite('dave','000000000000') is null and open_invite('nobody') is null and open_invite(null) is null$$);
select t('The own link says so', $$open_invite('anna')->>'me'='true'$$);
select follow(pid('d')); select t('It knows that I asked', $$open_invite('dave')->>'follow'='asked'$$); select unfollow(pid('d'));
select be('d'); select block(pid('a')); select be('a'); select t('Blocked: nowhere, with code or name', $$open_invite('dave') is null and open_invite('david') is null and open_invite('x',(select v from box where k='code')) is null$$); select be('d'); select unblock(pid('a'));
select no('The lists are closed', 'select * from inside.old_names'); select no('The codes too', 'select * from inside.invite_codes');
-- 90 days later
select later(91); select be('a'); select t('After 90 days the old name is free', $$check_handle('david')='free' and open_invite('david') is null$$); select t('Anna takes it', $$set_me('david','Anna')->>'ok'='true'$$);
select t('David''s old link still leads to David', $$open_invite('david',(select v from box where k='code'))->>'handle'='dave'$$); select t('without the code to the new one', $$open_invite('david')->>'me'='true'$$);
select be('d'); select t('David has both changes again, the name is gone', $$my_handle()->>'left'='2' and check_handle('david')='taken'$$);
reset role; select inside.sweep_cards(); select t('The nightly run clears old names, not the fresh one', $$kept()=1$$); set role authenticated;
-- an account goes
select be('a'); select set_me('annie','Anna'); select delete_my_account(); reset role; select t('Deleted: both names stay as fingerprints without an account', $$(select count(*) filter (where player is null)=3 from inside.old_names) and not exists (select 1 from inside.invite_codes where player=pid('a'))$$); set role authenticated;
select be('b'); select t('nobody gets them', $$check_handle('annie')='taken' and check_handle('david')='taken' and open_invite('annie') is null$$); select later(91); select t('90 days later they are free', $$set_me('annie','Ben')->>'ok'='true'$$);
reset role; select be(''); set role anon; select no('Signed out: no link opens', $$select open_invite('dave')$$); select no('and no names', $$select my_handle()$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
