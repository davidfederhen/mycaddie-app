-- David starts a round with Tom and Eve on it; Eve is also the nosy stranger in other rounds.
\set ON_ERROR_STOP on
\o /dev/null
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d','david'),('00000000-0000-0000-0000-00000000000a','tom'),('00000000-0000-0000-0000-00000000000e','eve');
create table public.results (n serial, ok boolean, what text); grant all on public.results to anon, authenticated; grant all on sequence public.results_n_seq to anon, authenticated;
create table public.box (k text primary key, v text); grant all on public.box to authenticated;
create function public.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when who = '' then '' else '00000000-0000-0000-0000-00000000000' || who end, false) $$;
-- t: expression must be true. no: statement must be refused, or touch no row
create function public.t(what text, q text) returns void language plpgsql as $$ declare b boolean; begin begin execute 'select ' || q into b; exception when others then b := false; what := what || ' [' || sqlerrm || ']'; end; insert into public.results(ok, what) values (coalesce(b, false), what); end $$;
create function public.no(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; if n > 0 then raise exception 'KDONE'; end if; insert into public.results(ok, what) values (true, what); exception when others then insert into public.results(ok, what) values (sqlerrm <> 'KDONE', what || ' (' || sqlerrm || ')'); end; end $$;
create function public.yes(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; insert into public.results(ok, what) values (n > 0, what); exception when others then insert into public.results(ok, what) values (false, what || ' [' || sqlerrm || ']'); end; end $$;
grant execute on function public.be(text), public.t(text,text), public.no(text,text), public.yes(text,text) to anon, authenticated;

set role authenticated;
select be('d');
select yes('David creates his profile', $$insert into profiles(id,handle,name) values (auth.uid(),'david','David')$$);
select yes('David saves his bags', $$insert into private_parts(user_id,part,data) values (auth.uid(),'bags','[1]')$$);
select yes('David starts a round', $$insert into rounds(id,started_by,local_id,played_on) values ('10000000-0000-0000-0000-000000000001',auth.uid(),'l1','2026-12-28')$$);
select no('The same round can''t be sent twice', $$insert into rounds(id,started_by,local_id,played_on) values ('10000000-0000-0000-0000-000000000002',auth.uid(),'l1','2026-12-28')$$);
select yes('His own card', $$insert into cards(id,round_id,owner,keeper,data) values ('20000000-0000-0000-0000-00000000000d','10000000-0000-0000-0000-000000000001',auth.uid(),auth.uid(),'{"s":4}')$$);
select yes('Tom''s card, without an owner', $$insert into cards(id,round_id,keeper,player_name,data) values ('20000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000001',auth.uid(),'Tom','{"s":5}')$$);
select no('He can''t write a card in Tom''s name', $$insert into cards(id,round_id,owner,keeper) values (gen_random_uuid(),'10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a',auth.uid())$$);
select yes('His private notes', $$insert into card_private(card_id,owner,data) values ('20000000-0000-0000-0000-00000000000d',auth.uid(),'{"note":"secret"}')$$);
select yes('A photo file in his folder', $$insert into storage.objects(bucket_id,name,owner_id) values ('photos','00000000-0000-0000-0000-00000000000d/1.jpg',auth.uid()::text)$$);
select no('No file in Tom''s folder', $$insert into storage.objects(bucket_id,name,owner_id) values ('photos','00000000-0000-0000-0000-00000000000a/1.jpg',auth.uid()::text)$$);
select no('No file outside a folder', $$insert into storage.objects(bucket_id,name,owner_id) values ('photos','1.jpg',auth.uid()::text)$$);
select no('A file never changes', $$update storage.objects set name='00000000-0000-0000-0000-00000000000d/9.jpg' where bucket_id='photos'$$);
select yes('A photo on his card', $$insert into photos(id,owner,card_id,name,file) values ('30000000-0000-0000-0000-000000000001',auth.uid(),'20000000-0000-0000-0000-00000000000d','p1-0','00000000-0000-0000-0000-00000000000d/1.jpg')$$);
select yes('His profile photo', $$insert into photos(id,owner,name,file) values (gen_random_uuid(),auth.uid(),'profile','00000000-0000-0000-0000-00000000000d/2.jpg')$$);
select no('Not a second profile photo', $$insert into photos(id,owner,name,file) values (gen_random_uuid(),auth.uid(),'profile','00000000-0000-0000-0000-00000000000d/3.jpg')$$);
select no('No photo on Tom''s card', $$insert into photos(id,owner,card_id,name,file) values (gen_random_uuid(),auth.uid(),'20000000-0000-0000-0000-00000000000a','p1-0','00000000-0000-0000-0000-00000000000d/1.jpg')$$);
select no('A photo can''t point into Tom''s folder', $$update photos set file='00000000-0000-0000-0000-00000000000a/1.jpg'$$);
select no('A photo can''t move to another account', $$update photos set owner='00000000-0000-0000-0000-00000000000a'$$);
select no('Private notes on a card that isn''t his', $$insert into card_private(card_id,owner,data) values ('20000000-0000-0000-0000-00000000000a',auth.uid(),'{}')$$);
select t('New cards start as visible to followers', $$(select bool_and(visibility='followers') from cards)$$);
select yes('He corrects Tom''s card before it is claimed', $$update cards set data='{"s":6}' where id='20000000-0000-0000-0000-00000000000a' and rev=1$$);
select no('A phone with an old version can''t overwrite', $$update cards set data='{"s":7}' where id='20000000-0000-0000-0000-00000000000a' and rev=1$$);
select no('He can''t hand a card to someone', $$update cards set owner='00000000-0000-0000-0000-00000000000a' where id='20000000-0000-0000-0000-00000000000a'$$);
insert into box select 'link', create_claim_link('20000000-0000-0000-0000-00000000000a');
select no('He can''t claim Tom''s card himself', format('select claim_card(%L)', (select v from box where k='link')));
select no('The links table is closed', 'select 1 from claim_links');

select be('e');
select t('Eve sees no rounds, cards, notes, bags or profiles', $$(select (select count(*) from rounds)+(select count(*) from cards)+(select count(*) from card_private)+(select count(*) from private_parts)+(select count(*) from profiles))=0$$);
select t('Eve sees no photos and no files', $$(select (select count(*) from photos)+(select count(*) from storage.objects where bucket_id='photos'))=0$$);
select no('Eve can''t delete a file', $$delete from storage.objects where bucket_id='photos'$$);
select no('Eve can''t change a photo', $$update photos set deleted_at=now()$$);
select no('Eve can''t change David''s card', $$update cards set data='{}' where id='20000000-0000-0000-0000-00000000000d'$$);
select no('Eve can''t change the round', $$update rounds set tee_time='x'$$);
select no('Eve can''t add herself to the round', $$insert into cards(id,round_id,owner,keeper) values (gen_random_uuid(),'10000000-0000-0000-0000-000000000001',auth.uid(),auth.uid())$$);
select no('Eve can''t write into David''s bags', $$insert into private_parts(user_id,part,data) values ('00000000-0000-0000-0000-00000000000d','settings','{}')$$);
select no('Eve can''t take the username david', $$insert into profiles(id,handle) values (auth.uid(),'david')$$);
select no('Eve can''t use a reserved username', $$insert into profiles(id,handle) values (auth.uid(),'keddie')$$);
select no('Eve can''t make a link for Tom''s card', $$select create_claim_link('20000000-0000-0000-0000-00000000000a')$$);
select no('A guessed link doesn''t work', $$select claim_card('guess')$$);

select be('d'); select yes('David keeps one of his cards private', $$update cards set visibility='only_me' where id='20000000-0000-0000-0000-00000000000d'$$);
select be('a');
select t('Tom claims his card', format('claim_card(%L) is not null', (select v from box where k='link')));
select t('Tom sees the round and his card; David''s only through see_card', $$(select count(*) from rounds)=1 and (select count(*) from cards)=1 and see_card('20000000-0000-0000-0000-00000000000d') is not null$$);
select t('Tom can''t see David''s notes', $$(select count(*) from card_private where owner<>auth.uid() or data::text like '%secret%')=0$$);
select t('Tom plays in the round and still can''t see David''s photos', $$(select (select count(*) from photos)+(select count(*) from storage.objects where bucket_id='photos'))=0$$);
select yes('Tom corrects his score', $$update cards set data='{"s":4}' where id='20000000-0000-0000-0000-00000000000a'$$);
select t('What David wrote is kept beside it', $$(select kept_data->>'s'='6' from cards where id='20000000-0000-0000-0000-00000000000a')$$);
select no('Tom can''t change David''s card', $$update cards set data='{}' where id='20000000-0000-0000-0000-00000000000d'$$);

select be('e');
select no('A used link doesn''t work again', format('select claim_card(%L)', (select v from box where k='link')));
select be('d');
select no('David can''t change the claimed card any more', $$update cards set data='{}' where id='20000000-0000-0000-0000-00000000000a'$$);
select t('David still sees it', $$see_card('20000000-0000-0000-0000-00000000000a') is not null and (select count(*) from cards)=1$$);
select yes('David deletes his own card', $$update cards set deleted_at=now() where id='20000000-0000-0000-0000-00000000000d'$$);
select t('His other phone still learns about the deletion', $$(select deleted_at is not null from cards where id='20000000-0000-0000-0000-00000000000d')$$);
select be('a');
select t('Tom keeps his card and no longer sees David''s', $$(select count(*) from cards)=1 and (select count(*) from rounds)=1 and see_card('20000000-0000-0000-0000-00000000000d') is null$$);

select be('d');
select yes('David starts a second round', $$insert into rounds(id,started_by,local_id,played_on) values ('10000000-0000-0000-0000-000000000003',auth.uid(),'l3','2026-12-29')$$);
select yes('with an unclaimed card', $$insert into cards(id,round_id,keeper,player_name) values (gen_random_uuid(),'10000000-0000-0000-0000-000000000003',auth.uid(),'Ben')$$);
select t('David sees his photos and his file', $$(select count(*) from photos)=2 and (select count(*) from storage.objects where bucket_id='photos')=1$$);
select no('The account can''t go while photo files are left', $$select delete_my_account()$$);
reset role; update storage.objects set name = 'gone/1.jpg' where bucket_id = 'photos' and name like '%00000d/1.jpg'; set role authenticated;
select delete_my_account();
select no('A second phone still signed in can''t leave a file behind', $$insert into storage.objects(bucket_id,name) values ('photos','00000000-0000-0000-0000-00000000000d/late.jpg')$$);
select yes('Deleting twice does no harm', 'select delete_my_account()');
reset role;
-- 014: Tom's own list of who he played with keeps the name, as if he had typed it
select t('Nothing of David is left', $$(select (select count(*) from auth.users where email='david')+(select count(*) from profiles)+(select count(*) from private_parts)+(select count(*) from photos)+(select count(*) from card_private where owner is distinct from '00000000-0000-0000-0000-00000000000a')+(select count(*) from rounds where started_by is not null)+(select count(*) from cards where keeper is not null or owner is distinct from '00000000-0000-0000-0000-00000000000a'))=0$$);
set role authenticated; select be('a');
select t('Tom''s claimed card survives David''s account', $$(select count(*) from cards)=1 and (select count(*) from rounds)=1$$);

reset role; select be(''); set role anon;
select no('Signed out: no cards', 'select 1 from cards');
select no('Signed out: no photos', 'select 1 from photos');
select no('Signed out: no files', $$select 1 from storage.objects where bucket_id='photos'$$);
select no('Signed out: no profiles', 'select 1 from profiles');
select no('Signed out: no claiming', $$select claim_card('x')$$);
select no('Signed out: no account deletion', $$select delete_my_account()$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
