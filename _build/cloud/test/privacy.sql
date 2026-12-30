-- Who sees what (004_privacy.sql). Every line is one check.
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


-- d David (the player) · a Anna follows him · b Ben, same home club · c Carl played with him · e Eve, nobody · f Finn has no profile
create function public.pid(who text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function public.cid(n int) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public.rid(n int) returns uuid language sql immutable as $$ select ('10000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
insert into profiles(id,handle,name) select pid(w), n, initcap(n) from (values ('d','david'),('a','anna'),('b','ben'),('c','carl'),('e','eve')) v(w,n);
insert into private_parts(user_id,part,data) values (pid('d'),'homeCourse','"club-x/north"'),(pid('b'),'homeCourse','"club-x/south"'),(pid('e'),'homeCourse','"club-xy/south"'),
  (pid('d'),'profile','{"hcp":"18.4","email":"secret@x","gender":"m","bYear":1980}'),(pid('d'),'settings','{"units":"meters"}'),(pid('d'),'bags','["secretbag"]');
create function public.mk(n int, score int, priv jsonb, vis text default 'followers', seen text default null, signed boolean default true, nholes int default 18) returns void language sql as $$
  insert into rounds(id,started_by,local_id,played_on,tee_time,course) values (rid(n),pid('d'),'l'||n,date '2026-12-01'+n,'08:41','{"course":"X North","courseId":"club-x/north","club":"X","layout":"North","secretplace":1}');
  insert into cards(id,round_id,owner,keeper,signed_at,visibility,data) values (cid(n),rid(n),pid('d'),pid('d'),case when signed then now() end,vis,
    jsonb_strip_nulls(jsonb_build_object('seenBy',seen,'hcp','18.1','name','Sunday Cup','total',score*nholes,'par',72,'complete',signed,'tee','{"name":"Yellow","gender":"m"}'::jsonb,'later','secretlater')) || jsonb_build_object('holes',(select jsonb_agg(jsonb_build_object('score',score,'putts',2,'src','secretsrc')) from generate_series(1,nholes))));
  insert into card_private(card_id,owner,data) values (cid(n),pid('d'),priv);
$$;
select mk(1,5,'{"round":{"bagId":"secretbag","partners":[{"name":"Carl"},{"name":"Secretfriend"}]},"holes":[{"note":"secretnote","shots":[1]}]}');
select mk(2,4,'{}','only_me'); select mk(3,6,'{}','followers','followers'); select mk(4,7,'{}','followers','everyone'); select mk(5,3,'{}','followers',null,false);
select mk(6,3,'{"round":{"seenBy":"me"}}'); select mk(7,3,'{}','followers','partners'); select mk(8,3,'{}','followers','nonsense',true,9);
insert into cards(id,round_id,owner,keeper,signed_at,data) values (cid(51),rid(1),pid('c'),pid('d'),now(),'{"holes":[]}'),(cid(52),rid(2),pid('c'),pid('d'),null,'{"holes":[]}'),(cid(55),rid(5),pid('c'),pid('d'),null,'{"holes":[]}');
create function public.seen() returns text language sql as $$ select string_agg(n::text, ',' order by n) from generate_series(1,8) n where see_card(cid(n)) is not null $$;
create function public.listed() returns text language sql as $$ select string_agg(right(x->>'id',1), ',' order by right(x->>'id',1)) from jsonb_array_elements(see_player(pid('d'))->'rounds') x $$;

set role authenticated;
select be('d');
select t('David sees all his rounds', $$seen()='1,2,3,4,5,6,7,8'$$);
select be('e');
select t('Eve sees only the round for everyone', $$seen()='4'$$);
select t('and in the list too', $$listed()='4'$$);
select t('Eve: a similar club name is not the same club', $$see_card(cid(1)) is null$$);
select t('The tables stay closed for Eve', $$(select (select count(*) from cards)+(select count(*) from rounds)+(select count(*) from private_parts where user_id<>pid('e'))+(select count(*) from profiles where id<>pid('e')))=0$$);
select t('Hidden and unknown look the same', $$see_card(cid(2)) is null and see_card(gen_random_uuid()) is null$$);
select t('The page says that following helps', $$(see_player(pid('d'))->>'locked')::boolean$$);
select t('Numbers: rounds only David sees count for nothing', $$see_player(pid('d'))->>'count'='5' and see_player(pid('d'))->>'best'='54'$$);
select t('Handicap and home club are for everyone at the start', $$see_player(pid('d'))->>'hcp'='18.4' and see_player(pid('d'))->>'home'='club-x/north'$$);
select t('Nothing secret on the card', $$see_card(cid(4))::text !~* 'secret|08:41|gender|shots|note|bag|email|src|seenBy'$$);
select t('The name of a round goes with it', $$see_card(cid(4))->>'name'='Sunday Cup' and see_player(pid('d'))->'rounds'->0->>'name'='Sunday Cup'$$);
select t('Nothing secret on the page', $$see_player(pid('d'))::text !~* 'secret|08:41|gender|shots|note|bag|email|1980|src|seenBy'$$);
select t('Found by username, also with @ and capitals', $$find_player(' @David')->>'name'='David' and find_player('nobody') is null$$);
select be('b');
select t('Ben, same home club, other course: the start value', $$seen()='1,4,8' and listed()='1,4,8'$$);
select t('9 holes, an unknown choice falls back to the setting', $$jsonb_array_length(see_card(cid(8))->'holes')=9$$);
select t('Carl by name (Ben is at no club with him): Guest, and the unclaimed one too', $$see_card(cid(1))->'partners'='[null,null]'$$);
select t('Most played counts what Ben sees', $$see_player(pid('d'))->'most'='{"club":"X","rounds":3}'$$);
select be('c');
select t('Carl sees every round he played in, also private and unsigned', $$seen()='1,2,4,5'$$);
select t('and the tee time there', $$see_card(cid(1))->>'teeTime'='08:41' and see_card(cid(4))->'teeTime' is null$$);
select t('but not David''s row in the table', $$(select count(*) from cards)=3$$);
select be('d');
select t('David sees Carl by name, played together', $$see_card(cid(1))->'partners'->0->>'name'='Carl' and jsonb_array_length(see_card(cid(1))->'partners')=2$$);

-- following
select be('f'); select no('Without a profile nobody can ask', $$select follow(pid('d'))$$);
select be('d'); select no('Nobody can follow somebody without a profile', $$select follow(pid('f'))$$); select no('or himself', $$select follow(pid('d'))$$);
select t('A player without a profile can''t be seen', $$see_player(pid('f')) is null$$);
select be('a'); select follow(pid('d')); select follow(pid('d'));
select t('Anna asked, sees nothing more yet', $$seen()='4' and see_player(pid('d'))->>'follow'='asked' and my_follows()->'asked'->0->>'name'='David'$$);
select no('Anna can''t confirm herself', $$select 1 where (select state from follows)='asked'$$); select answer_follow(pid('a'), true);
select no('nor write into the table', $$update follows set state='confirmed'$$);
select t('still asked', $$seen()='4'$$);
select be('d'); select t('David has one request', $$jsonb_array_length(my_follows()->'requests')=1 and my_follows()->'requests'->0->>'handle'='anna'$$); select answer_follow(pid('a'), true);
select t('Anna follows him now', $$my_follows()->'requests'='[]' and my_follows()->'followers'->0->>'name'='Anna' and (see_player(pid('a'))->>'followsMe')::boolean$$);
select be('a');
select t('Anna sees rounds for followers and for followers and club, none for partners only', $$seen()='1,3,4,8' and see_player(pid('d'))->>'follow'='following' and not (see_player(pid('d'))->>'locked')::boolean$$);
select t('David doesn''t see more of Anna for it', $$see_player(pid('a')) is not null and my_follows()->'followers'='[]'$$);

-- a no is never told
select be('e'); select follow(pid('d')); select be('b'); select follow(pid('d'));
select be('d'); select answer_follow(pid('e'), false);
select be('e'); insert into box select 'e', (my_follows() || see_player(pid('d')))::text; select be('b'); insert into box select 'b', (my_follows() || see_player(pid('d')))::text; reset role; 
update private_parts set data='"club-x/south"' where user_id=pid('e'); set role authenticated; select be('e');
select t('Declined Eve and waiting Ben get the same answer', $$(my_follows() || see_player(pid('d')))::text=(select v from box where k='b')$$);
reset role; update private_parts set data='"club-xy/south"' where user_id=pid('e'); set role authenticated;
select unfollow(pid('d')); select t('Eve takes it back', $$see_player(pid('d'))->>'follow'='none' and my_follows()->'asked'='[]'$$);
select be('d'); select t('David has only Ben''s request', $$jsonb_array_length(my_follows()->'requests')=1$$);
select be('e'); select follow(pid('d')); select t('asks again, looks normal', $$see_player(pid('d'))->>'follow'='asked'$$);
select be('d'); select t('David gets a new request', $$jsonb_array_length(my_follows()->'requests')=2$$); select answer_follow(pid('e'), true); select be('e'); select t('and can say yes this time', $$see_player(pid('d'))->>'follow'='following' and seen()='1,3,4,8'$$); select unfollow(pid('d'));
select be('b'); select unfollow(pid('d')); select be('d'); select t('Ben takes his back: the request is gone', $$my_follows()->'requests'='[]'$$); select answer_follow(pid('b'), true);
select t('and can''t be confirmed any more', $$jsonb_array_length(my_follows()->'followers')=1$$);
select answer_follow(pid('a'), false); select be('a'); select t('David removes Anna: she sees less again', $$seen()='4'$$);
select be('d'); select answer_follow(pid('a'), true); select be('a'); select unfollow(pid('d')); select t('Anna stops following', $$seen()='4' and my_follows()->'following'='[]'$$);

-- the route of a round and the raw points (005_routes.sql)
select be('d'); update private_parts set data='{"units":"meters"}' where part='settings';
update cards set data=data || '{"route":{"v":1,"s":["abc",{"secret":1}],"h":[[1,0,5],"secret"],"secrettime":1798}}' where id in (cid(4),cid(5));
select t('David sees his route, also before the round is signed', $$see_card(cid(4))->'route'='{"v":1,"s":["abc",""],"h":[[1,0,5]]}' and see_card(cid(5)) ? 'route'$$);
select yes('David saves the points of a round', $$insert into tracks(card_id,owner,mark,data) values (cid(4),pid('d'),'m1','p 1 secret')$$);
select no('but not twice, not empty, not for another card', $$insert into tracks(card_id,owner,mark,data) values (cid(51),pid('d'),'m1','p')$$);
select no('no empty track', $$insert into tracks(card_id,owner,mark,data) values (cid(3),pid('d'),'m1','')$$);
select be('e'); select t('Eve sees the route of a round she may see, without anything else', $$see_card(cid(4))->'route'='{"v":1,"s":["abc",""],"h":[[1,0,5]]}' and see_card(cid(4))::text !~* 'secret'$$);
select t('Eve never sees the points', $$(select count(*) from tracks)=0$$);
select no('nor takes them', $$update tracks set owner=pid('e')$$); select no('nor deletes them', $$delete from tracks$$); select no('nor puts some on David''s round', $$insert into tracks(card_id,owner,mark,data) values (cid(3),pid('e'),'m','p')$$);
select be('c'); select t('A playing partner gets the route once the round is signed, never the points', $$see_card(cid(5)) is not null and not see_card(cid(5)) ? 'route' and (select count(*) from tracks)=0$$);
select be('d'); update private_parts set data='{"privacy":{"route":"me"}}' where part='settings'; select t('Route "only me": David still sees it', $$see_card(cid(4)) ? 'route'$$);
select be('e'); select t('others see the round without it', $$see_card(cid(4)) is not null and not see_card(cid(4)) ? 'route'$$);
select be('d'); update private_parts set data='{"units":"meters"}' where part='settings'; update cards set data=data || '{"route":"broken"}' where id=cid(4); select be('e'); select t('A broken route breaks nothing', $$see_card(cid(4)) is not null and not see_card(cid(4)) ? 'route'$$);
select be('d'); update cards set data=data || jsonb_build_object('route',jsonb_build_object('v',1,'s',jsonb_build_array(repeat('x',21000)))) where id=cid(4); select t('A huge one is left out', $$not see_card(cid(4)) ? 'route'$$); update cards set data=data-'route' where id in (cid(4),cid(5));
insert into tracks(card_id,owner,mark,data) values (cid(8),pid('d'),'m8','p 8'); update cards set deleted_at=now() where id=cid(8);
select t('A deleted round takes its points along, others stay', $$(select string_agg(mark,',') from tracks)='m1'$$);
select no('and gets no new ones', $$insert into tracks(card_id,owner,mark,data) values (cid(8),pid('d'),'m8','p 8')$$); update cards set deleted_at=null where id=cid(8);

-- what David changes in Settings
select be('d'); update private_parts set data='{"privacy":{"rounds":"me","hcp":"me","places":"me","scores":"me","home":"me","bag":"everyone","person":"me"}}' where part='settings';
select be('b');
select t('Rounds "Only me": the club sees only the one for everyone', $$seen()='4' and not (see_player(pid('d'))->>'locked')::boolean$$);
select t('Hidden things are missing from the page', $$not (see_player(pid('d')) ?| array['hcp','home','best','count','most']) and see_player(pid('d'))->>'name'='David'$$);
select t('Handicap hidden: the one of the day too', $$see_card(cid(4)) ? 'hcp' = false$$);
select be('c'); select t('also for playing partners', $$see_card(cid(1)) is not null and not see_card(cid(1)) ? 'hcp'$$);
select be('d'); select t('David himself still sees everything', $$see_player(pid('d'))->>'hcp'='18.4' and see_card(cid(1))->>'hcp'='18.1' and listed()='1,2,3,4,6,7,8'$$);
update private_parts set data='{"privacy":{"rounds":"everyone"},"publicProfile":{"hcp":false}}' where part='settings';
select be('e'); select t('Rounds for everyone: also the ones that follow the setting', $$seen()='1,4,8'$$); select t('The older form of the setting still counts', $$not see_player(pid('d')) ? 'hcp'$$);
select be('d'); update private_parts set data='{"privacy":{"rounds":"partners"}}' where part='settings'; select be('e'); select t('A choice that isn''t offered falls back to the start value', $$seen()='4'$$);
select be('d'); update private_parts set data='"broken"' where part='settings'; update cards set data='{"holes":"x","total":5,"seenBy":"everyone"}' where id=cid(4); select be('e'); select t('Broken data breaks nothing', $$see_player(pid('d')) is not null and see_card(cid(4)) is not null$$);
select be('d'); update cards set deleted_at=now() where id=cid(4); select be('e'); select t('A deleted round is gone', $$see_card(cid(4)) is null and listed() is null$$);
reset role; select t('The deleted round 4 took its points along', $$(select count(*) from tracks)=0$$); delete from auth.users where id=pid('d'); set role authenticated;
select be('a'); select t('David''s account deleted: nothing left to see', $$see_player(pid('d')) is null and find_player('david') is null and seen() is null$$);

reset role; select be(''); set role anon;
select no('Signed out: no player', $$select see_player(pid('a'))$$); select no('Signed out: no card', $$select see_card(cid(1))$$); select no('Signed out: no search', $$select find_player('anna')$$); select no('Signed out: no requests', $$select my_follows()$$); select no('Signed out: no points', $$select * from tracks$$);
reset role; set role authenticated; select be('e');
select no('The helpers are out of reach', $$select inside.choice(pid('d'),'hcp')$$); select no('and the list of rules can''t be changed', $$update inside.privacy set at_start='everyone'$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
