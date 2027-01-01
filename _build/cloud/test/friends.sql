-- Usernames, search, requests, friends' rounds (006_friends.sql). Every line is one check.
\set ON_ERROR_STOP on
\o /dev/null
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x from unnest(array['d','a','b','c','e','f']) x;
create table public.results (n serial, ok boolean, what text); grant all on public.results to anon, authenticated; grant all on sequence public.results_n_seq to anon, authenticated;
create table public.box (k text primary key, v text); grant all on public.box to authenticated;
create function public.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when who = '' then '' else '00000000-0000-0000-0000-00000000000' || who end, false) $$;
-- t: expression must be true. no: statement must be refused, or touch no row
create function public.t(what text, q text) returns void language plpgsql as $$ declare b boolean; begin begin execute 'select ' || q into b; exception when others then b := false; what := what || ' [' || sqlerrm || ']'; end; insert into public.results(ok, what) values (coalesce(b, false), what); end $$;
create function public.no(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; if n > 0 then raise exception 'KDONE'; end if; insert into public.results(ok, what) values (true, what); exception when others then insert into public.results(ok, what) values (sqlerrm <> 'KDONE', what || ' (' || sqlerrm || ')'); end; end $$;
create function public.yes(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; insert into public.results(ok, what) values (n > 0, what); exception when others then insert into public.results(ok, what) values (false, what || ' [' || sqlerrm || ']'); end; end $$;
grant execute on function public.be(text), public.t(text,text), public.no(text,text), public.yes(text,text) to anon, authenticated;


create function public.pid(who text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function public.cid(n int) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public.names(q text) returns text language sql as $$ select string_agg(x->>'handle', ',') from jsonb_array_elements(find_players(q)) x $$;
create function public.feed() returns text language sql as $$ select string_agg(ltrim(right(x->>'id',2),'0'), ',' order by i) from jsonb_array_elements(friends_rounds()) with ordinality q(x,i) $$;
insert into private_parts(user_id,part,data) select pid(w),'homeCourse',c::jsonb from (values ('d','"club-x/north"'),('a','"club-y/one"')) v(w,c);
insert into private_parts(user_id,part,data) values (pid('d'),'profile','{"hcp":"18.4","email":"secret@x"}'),(pid('a'),'profile','{"hcp":"30"}');
create function public.mk(n int, who text, day date, seen text default null, signed boolean default true) returns void language sql as $$
  insert into rounds(id,started_by,local_id,played_on,tee_time,course) values (('10000000-0000-0000-0000-0000000000'||lpad(n::text,2,'0'))::uuid,pid(who),'l'||n,day,'08:41','{"club":"X"}');
  insert into cards(id,round_id,owner,keeper,signed_at,data) values (cid(n),('10000000-0000-0000-0000-0000000000'||lpad(n::text,2,'0'))::uuid,pid(who),pid(who),case when signed then now() end,jsonb_strip_nulls(jsonb_build_object('seenBy',seen,'total',81,'from',10,'route','{"v":1,"s":["abc"],"h":[]}'::jsonb,'holes','[{"score":5}]'::jsonb)));
$$;
select mk(1,'d','2026-12-29'); select mk(2,'d','2026-12-30'); select mk(3,'d','2026-12-28','me'); select mk(4,'d','2026-12-27',null,false); select mk(5,'a','2026-12-29'); select mk(6,'a','2026-12-31'); select mk(7,'b','2026-12-31','everyone');
insert into photos(id,owner,name,file) values (gen_random_uuid(),pid('d'),'profile',pid('d')||'/face.jpg'),(gen_random_uuid(),pid('d'),'original',pid('d')||'/big.jpg'),(gen_random_uuid(),pid('f'),'profile',pid('f')||'/face.jpg');
insert into photos(id,owner,name,file,card_id) values (gen_random_uuid(),pid('d'),'p1-0',pid('d')||'/round.jpg',cid(1)),(gen_random_uuid(),pid('d'),'profile',pid('d')||'/trick.jpg',cid(1));
insert into storage.objects(bucket_id,name) select 'photos', file from photos;
create function public.files() returns text language sql as $$ select string_agg(split_part(name,'/',2), ',' order by name) from storage.objects $$;

set role authenticated;
-- usernames
select be('d'); select t('Without a username nobody is found', $$check_handle('david')='free' and find_players('david')='[]'$$);
select t('Capitals, @ and spaces are tidied up', $$set_me(' @David ','  David   F ') @> '{"ok":true,"handle":"david"}'$$); select t('and the name too', $$see_player(pid('d'))->>'name'='David F'$$);
select t('Mine stays mine', $$check_handle('DAVID')='mine' and set_me('david','David F')->>'ok'='true'$$);
select be('a'); select t('Taken is taken', $$check_handle('David')='taken' and set_me('DAVID','Anna')='{"ok":false,"why":"taken"}' and see_player(pid('a')) is null$$);
select t('Reserved too', $$check_handle('keddie')='taken' and set_me('keddie','Anna')->>'why'='taken'$$);
select t('Unfit names are refused', $$check_handle('ab')='form' and set_me('a b c','Anna')->>'why'='form' and set_me('','x')->>'why'='form' and set_me(null,null)->>'why'='form'$$);
select t('Anna gets hers', $$set_me('anna.k','Anna-Lena Kurz')->>'ok'='true'$$);
select t('and may change it', $$set_me('annak','Anna-Lena Kurz')->>'handle'='annak'$$); select t('the old one is still hers', $$check_handle('anna.k')='mine'$$);
select be('b'); select t('An old username is kept for her (010)', $$set_me('anna.k','Ben 100% Berg')->>'why'='taken'$$); select set_me('ben',repeat('x',200)); select t('A long name is cut', $$length(see_player(pid('b'))->>'name')=80$$); select set_me('ben','Ben 100% Berg');
select be('c'); select set_me('carlk','Carl Kurz');
-- search
select be('d'); select t('Found by first name, last name and username', $$names('ann')='annak' and names('KURZ')='annak,carlk' and names('carlk')='carlk'$$);
select t('Two words work', $$names('carl  kurz')='carlk'$$); select t('Three letters at least', $$find_players('an')='[]' and find_players('')='[]' and find_players(null)='[]' and find_players('@an')='[]'$$);
select t('Not from the middle of a word', $$find_players('urz')='[]'$$); select t('@ looks at usernames only', $$names('@kurz') is null and names('@carl')='carlk'$$);
select t('Signs with a meaning in searches are plain signs', $$find_players('%%%')='[]' and find_players('___')='[]' and names('100%')='ben'$$);
reset role; update auth.users set email='Anna.Post@Example.com', email_confirmed_at=now() where id=pid('a'); update auth.users set email='b@example.com', email_confirmed_at=null where id=pid('b'); set role authenticated;
select t('The whole email address finds the player', $$names(' anna.post@example.com ')='annak'$$); select t('Not a part of it', $$names('anna.post@example.co') is null and names('post@example.com') is null and names('anna.post@') is null$$);
select t('An address nobody confirmed finds nobody', $$names('b@example.com') is null$$); select t('The answer holds no address', $$find_players('anna.post@example.com')::text !~* 'example'$$);
select be('a'); insert into private_parts(user_id,part,data) values (pid('a'),'settings','{"privacy":{"email":"me"}}'); select t('Not yourself by email', $$names('anna.post@example.com') is null$$); select be('d'); select t('Switched off: not by email, still by name', $$names('anna.post@example.com') is null and names('anna') is not null$$);
select no('The list of lookups is closed', $$select * from inside.lookups$$);
select t('Not yourself, nobody without a username', $$find_players('david')='[]' and names('ffff') is null$$);
select be('c'); select t('Search shows club, handicap, picture and nothing more', $$find_players('david')=jsonb_build_array(jsonb_build_object('id',pid('d'),'handle','david','name','David F','photo',pid('d')||'/face.jpg','home','club-x/north','hcp','18.4','follow','none','group','other'))$$);
select be('d'); insert into private_parts(user_id,part,data) values (pid('d'),'settings','{"privacy":{"home":"me","hcp":"me"}}'); select be('c'); select t('Hidden club and handicap stay hidden in the search', $$not find_players('david')->0 ?| array['home','hcp']$$);
select be('d'); update private_parts set data='{}' where part='settings';
-- the exact username comes first
reset role; insert into profiles(id,handle,name) values (pid('f'),'kurz','Zoe'); set role authenticated; select t('The exact username comes first', $$names('kurz')='kurz,annak,carlk'$$); reset role; delete from profiles where id=pid('f'); set role authenticated;
-- requests with their times
select be('a'); select follow(pid('d')); select t('A waiting request tells no time', $$my_follows()->'asked'->0->>'handle'='david' and not my_follows()->'asked'->0 ? 'at' and find_players('david')->0->>'follow'='asked'$$);
select t('and shows no rounds yet', $$friends_rounds()='[]'$$);
select be('d'); select t('David sees who asks, when, and from which club', $$my_follows()->'requests'->0->>'handle'='annak' and my_follows()->'requests'->0 ? 'at' and my_follows()->'requests'->0->>'home'='club-y/one'$$);
select be('c'); select follow(pid('d')); select be('d'); select answer_follow(pid('c'),false);
select be('c'); select t('A no looks like waiting, no time either', $$not my_follows()->'asked'->0 ? 'at' and my_follows()->'asked'->0->>'handle'='david' and my_follows()::text !~ 'declined' and friends_rounds()='[]'$$);
select be('d'); select answer_follow(pid('a'),true); insert into box select 'at', my_follows()->'followers'->0->>'at'; select answer_follow(pid('a'),true);
select t('Confirming twice keeps the first time', $$my_follows()->'followers'->0->>'at'=(select v from box where k='at')$$);
-- the feed
select be('a'); select t('Anna gets the news with a time', $$my_follows()->'following'->0 ? 'at'$$);
select t('Feed: David''s signed rounds she may see, newest first, not her own', $$feed()='2,1'$$);
select t('A round in the feed equals see_card, with route and first hole', $$friends_rounds()->0=see_card(cid(2)) and friends_rounds()->0->>'from'='10' and friends_rounds()->0 ? 'route' and friends_rounds()->0->'player'->>'handle'='david'$$);
select t('No time of day in it', $$friends_rounds()::text !~ '08:41|teeTime'$$); select t('Going further back', $$friends_rounds(1)->0->>'id'=cid(1)::text and friends_rounds(9)='[]' and jsonb_array_length(friends_rounds(-5))=2 and jsonb_array_length(friends_rounds(null))=2$$);
select be('d'); select t('Being followed shows David nothing of Anna', $$friends_rounds()='[]'$$); select t('Rounds for everyone of somebody he doesn''t follow aren''t in it', $$feed() is null and see_card(cid(7)) is not null$$);
select follow(pid('a')); select be('a'); select answer_follow(pid('d'),true); select be('d'); select t('Follow back works the other way', $$feed()='6,5'$$);
select be('a'); select answer_follow(pid('d'),false); select be('d'); select t('Removed as a follower: the rounds are gone at once', $$friends_rounds()='[]'$$); select t('and it only says asked', $$jsonb_array_length(my_follows()->'asked')=1$$);
select be('a'); select answer_follow(pid('d'),true); select be('d'); select t('Let in again', $$feed()='6,5'$$);
update cards set deleted_at=now() where id=cid(2); select be('a'); select t('A deleted round leaves the feed', $$feed()='1'$$);
select unfollow(pid('d')); select t('Unfollow empties it', $$friends_rounds()='[]'$$);
-- pictures
select be('e'); select t('Profile pictures of players only, no other file', $$files()='face.jpg'$$); select no('and can''t be deleted by others', $$delete from storage.objects$$);
select be('d'); select t('David still sees all his files', $$files()='big.jpg,face.jpg,round.jpg,trick.jpg'$$);
update photos set deleted_at=now() where name='profile'; select be('e'); select t('A removed picture is closed', $$files() is null and not see_player(pid('d')) ? 'photo'$$);
-- limits
reset role; insert into auth.users(id,email) select gen_random_uuid(),'x'||n from generate_series(1,105) n; insert into profiles(id,handle,name) select id,email||'yz','Many Same' from auth.users where email like 'x%'; set role authenticated;
select be('c'); select t('Twenty results at most', $$jsonb_array_length(find_players('many'))=20$$);
reset role; insert into follows(follower,player) select pid('c'),id from auth.users where email ~ '^x[0-9]{1,2}$' limit 99; set role authenticated;
select no('Not more than 100 open requests', $$select follow(pid('a'))$$);
select be('c'); select 1 from generate_series(1,60) g where find_players('nobody'||g||'@example.com') is null; select no('Sixty addresses an hour, not more', $$select find_players('one@example.com')$$); select t('Names still work then', $$find_players('anna') is not null$$);
select be('f'); select no('No request without a username', $$select follow(pid('a'))$$);

reset role; select be(''); set role anon;
select no('Signed out: no search', $$select find_players('anna')$$); select no('Signed out: no feed', $$select friends_rounds()$$); select no('Signed out: no username', $$select set_me('zzz','z')$$); select no('Signed out: no check', $$select check_handle('zzz')$$); select t('Signed out: no pictures', $$files() is null$$);
reset role; set role authenticated; select be('e'); select no('The helpers are out of reach', $$select inside.person_for(pid('e'),pid('d'))$$);

reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
