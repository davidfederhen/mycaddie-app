-- Partners who aren't on keddie yet: typed names, one link, closing, taking, taking back (011_people.sql). Every line is one check. d = David (the scorer), a = Jan (friend), b = Mike (stranger), c = Carl (same club), e = Eve, f = nobody (no username).
\set ON_ERROR_STOP on
\o /dev/null
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d','david');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000'||x)::uuid, x from unnest(array['a','b','c','e','f']) x;
create table public.results (n serial, ok boolean, what text); grant all on public.results to anon, authenticated; grant all on sequence public.results_n_seq to anon, authenticated;
create table public.box (k text primary key, v text); grant all on public.box to authenticated;
create function public.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when who = '' then '' else '00000000-0000-0000-0000-00000000000' || who end, false) $$;
-- t: expression must be true. no: statement must be refused, or touch no row
create function public.t(what text, q text) returns void language plpgsql as $$ declare b boolean; begin begin execute 'select ' || q into b; exception when others then b := false; what := what || ' [' || sqlerrm || ']'; end; insert into public.results(ok, what) values (coalesce(b, false), what); end $$;
create function public.no(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; if n > 0 then raise exception 'KDONE'; end if; insert into public.results(ok, what) values (true, what); exception when others then insert into public.results(ok, what) values (sqlerrm <> 'KDONE', what || ' (' || sqlerrm || ')'); end; end $$;
create function public.yes(what text, q text) returns void language plpgsql as $$ declare n int; begin begin execute q; get diagnostics n = row_count; insert into public.results(ok, what) values (n > 0, what); exception when others then insert into public.results(ok, what) values (false, what || ' [' || sqlerrm || ']'); end; end $$;
grant execute on function public.be(text), public.t(text,text), public.no(text,text), public.yes(text,text) to anon, authenticated;
create function public.v(key text) returns text language sql security definer as $$ select v from box where k = key $$;
create function public.cid(n int) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public.rid(n int) returns uuid language sql immutable as $$ select ('10000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
grant execute on function public.v(text), public.cid(int), public.rid(int) to anon, authenticated;

create function public.askid(n int, who text) returns table(id uuid) language sql security definer as $$ select a.id from inside.asks a where a.round_id = ('10000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid and a.player = ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function public.pid(who text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || who)::uuid $$;
create function public.mk(n int, who text, day date, cid_ text default 'bm/east', seen text default null, tee text default '08:41', signed boolean default true) returns void language sql as $$
  insert into rounds(id,started_by,local_id,played_on,tee_time,course) values (rid(n),pid(who),'l'||n,day,tee,jsonb_build_object('club','BM','courseId',cid_,'course','BM · East'));
  insert into cards(id,round_id,owner,keeper,signed_at,data) values (cid(n),rid(n),pid(who),pid(who),case when signed then now() end,jsonb_strip_nulls(jsonb_build_object('seenBy',seen,'total',80+n,'hcp','9','holes','[{"score":5}]'::jsonb)));
$$;
-- what waits for the signed-in player: kinds, oldest last
create function public.news() returns text language sql as $$ select string_agg(x->>'kind', ',' order by i) from jsonb_array_elements(partner_news()) with ordinality q(x,i) $$;
create function public.say(n int, a text) returns jsonb language sql as $$ select answer_partner((partner_news()->n->>'id')::uuid, a) $$;
create function public.st(n int, who text) returns text language sql as $$ select x->>'state' from jsonb_array_elements(my_partners()) x where x->>'round' = rid(n)::text and x->>'player' = pid(who)::text $$;
insert into profiles(id,handle,name) values (pid('d'),'david','David F'),(pid('a'),'jank','Mika Jan'),(pid('b'),'miketan','Mike Tan'),(pid('c'),'carlm','Mike Carl'),(pid('e'),'evem','Mike Eve');
insert into follows(follower,player,state) values (pid('a'),pid('d'),'confirmed');
insert into private_parts(user_id,part,data) select pid(w),'settings','{"privacy":{"rounds":"me"}}' from unnest(array['d','a','b','c']) w;
select mk(1,'d','2026-12-29'); select mk(2,'d','2026-12-30'); select mk(3,'d','2026-12-31'); select mk(4,'d','2026-12-28'); select mk(11,'b','2026-12-30'); select mk(12,'a','2026-12-29');
insert into box values ('s','{"complete":true,"par":72,"total":91,"start":0,"name":"evil","hcp":"1","holes":[{"score":5,"notes":"x"},{"score":null,"pickup":true},{"score":6}]}');
create function public.sc() returns jsonb language sql security definer as $$ select v::jsonb from box where k='s' $$;
create function public.per(n int) returns uuid language sql immutable as $$ select ('30000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public.pp(n int) returns jsonb language sql as $$ select x from jsonb_array_elements(my_people()) x where x->>'id' = per(n)::text $$;
create function public.ps(n int) returns text language sql as $$ select string_agg(ltrim(right(c->>'round',2),'0')||':'||(c->>'state'), ',' order by c->>'round') from jsonb_array_elements(pp(n)->'cards') c $$;
create function public.days(n int, rn int) returns int language sql security definer as $$ select round(extract(epoch from until - now())/86400)::int from inside.person_cards where person=per(n) and round_id=rid(rn) $$;
create function public.age(d int) returns void language sql security definer as $$ update inside.person_cards set since=since-make_interval(days=>d), until=until-make_interval(days=>d), sent_at=sent_at-make_interval(days=>d); update inside.people set created_at=created_at-make_interval(days=>d), joined_at=joined_at-make_interval(days=>d) $$;
create function public.offer(rn int) returns uuid language sql security definer as $$ select id from inside.person_cards where round_id=rid(rn) and taken_at is null limit 1 $$;
create function public.keepit(k text, v text) returns void language sql security definer as $$ insert into box values (k,v) on conflict (k) do update set v=excluded.v $$;

create function public.ours15(r uuid) returns void language sql security definer as $$ insert into card_private(card_id,owner,data) select c.id,c.owner,jsonb_build_object('round',jsonb_build_object('partners',jsonb_build_array(jsonb_build_object('name','Mike','personId',per(1)),jsonb_build_object('name','Bob','personId',gen_random_uuid())))) from cards c where c.round_id=r and c.owner=pid('d') on conflict (card_id) do update set data=excluded.data $$;
create function public.names15(r uuid) returns text language sql security definer as $$ select string_agg(x->>'name', ',' order by i) from cards c join card_private p on p.card_id=c.id, jsonb_array_elements(p.data->'round'->'partners') with ordinality q(x,i) where c.round_id=r and c.owner=pid('b') $$;
set role authenticated;
-- typed names
select be('d'); select put_person(per(1),rid(1),' Mike '); select put_person(per(2),rid(1),'Mike'); select t('Two Mikes are two people', $$jsonb_array_length(my_people())=2 and pp(1)->>'name'='Mike' and ps(1)='1:noscores' and days(1,1)=7$$);
select no('A link without scores', $$select person_link(per(1))$$); select put_person(per(1),rid(1),'Mike',sc()); select put_person(per(1),rid(2),'Mike',sc()); select put_person(per(1),rid(3),'Mike',sc(),true);
select t('Scores: unsent, seven days; the old round never closes', $$ps(1)='1:unsent,2:unsent,3:unsent' and days(1,2)=7 and days(1,3) is null$$); select t('Nothing of David in the scores', $$pp(1)::text !~ 'evil|notes|hcp'$$);
select put_person(per(1),rid(1),'Mike'); select t('Without scores later: they stay', $$ps(1)='1:unsent,2:unsent,3:unsent'$$);
select be('a'); select no('Not into somebody else''s round', $$select put_person(per(9),rid(1),'X')$$); select no('Not somebody else''s person', $$select put_person(per(1),rid(12),'X')$$); select no('no link for them', $$select person_link(per(1))$$); select no('no sending', $$select person_sent(per(1))$$); select no('no taking back', $$select take_back(per(1))$$); select t('and nothing to see', $$my_people()='[]'$$);
select be('d'); select name_person(per(2),'Mike S'); select t('Another name', $$pp(2)->>'name'='Mike S'$$); select drop_person(per(2),rid(1)); select t('Taken out of the only round: gone', $$pp(2) is null$$);
-- closing
select put_person(per(2),rid(1),'Tom'); select put_person(per(3),rid(4),'Anna',sc());
select age(6); select put_person(per(2),rid(4),'Tom'); select t('Scores on the last day leave two days', $$days(2,1)=1$$); select put_person(per(2),rid(1),'Tom',sc()); select t('Now two', $$days(2,1)=2$$);
select age(3); select t('Day 9: closed for the scorer, without name and scores', $$ps(3)='4:closed' and not pp(3) ? 'name' and not pp(3)->'cards'->0 ? 'data' and pp(3)::text !~ 'Anna|score'$$); select t('the old round isn''t', $$ps(1)='1:closed,2:closed,3:unsent'$$);
select put_person(per(3),rid(4),'Anna',sc()); select t('A phone that is behind doesn''t open it', $$ps(3)='4:closed'$$); select age(5); select t('A name without scores is gone', $$ps(2)='1:closed,4:gone'$$);
select keepit('tok',person_link(per(1))); select t('Making the link isn''t sending', $$ps(1)='1:closed,2:closed,3:unsent'$$); select person_sent(per(1)); select t('Sending brings them back for 30 days', $$ps(1)='1:sent,2:sent,3:sent' and days(1,1)=30 and days(1,3) is null and pp(1)->>'name'='Mike' and pp(1)->'cards'->0->'data'->>'total'='91'$$);
-- the page
reset role; set role anon; select be(''); select t('Page, signed out: three cards, first names only', $$cards_by_link(v('tok'))->>'by'='David' and cards_by_link(v('tok'))->>'player'='Mike' and jsonb_array_length(cards_by_link(v('tok'))->'cards')=3 and cards_by_link(v('tok'))->'cards'->0->>'day'='2026-12-31'$$);
select t('A wrong link: nothing', $$cards_by_link('abcdefghijklmnopqrstuv') is null and cards_by_link('') is null and cards_by_link(null) is null and refuse_link('abcdefghijklmnopqrstuv') = false$$); select no('Signed out: no offers', $$select my_offers()$$); select no('no taking', $$select take_cards(per(1))$$);
reset role; set role authenticated;
-- the player
select be('c'); select t('Without the link no offer', $$my_offers()='[]'$$); select no('and no taking', $$select take_cards(per(1),array[offer(1)])$$);
select be('d'); select no('The own link', $$select open_link(v('tok'))$$);
select be('b'); select t('Another link isn''t ours', $$open_link('abcdefghijklmnopqrstuv')=false$$); select open_link(v('tok')); select t('Mike sees three cards, from whom, with his own round of the 30th', $$jsonb_array_length(my_offers()->0->'cards')=3 and my_offers()->0->'by'->>'name'='David F' and my_offers()->0->'cards'->1->>'own'=cid(11)::text and not my_offers()->0 ? 'name' and my_offers()->0->'cards'->0->'holes'='[5,null,6]'$$);
select keepit('c1',offer(1)::text), keepit('c2',offer(2)::text), keepit('c3',offer(3)::text);
-- 015: the scorer's list names the person, and it must not come back to them as a partner of their own round
select ours15(rid(1));
select keepit('got',take_cards(per(1),array[v('c1')::uuid],array[v('c2')::uuid])::text); select t('Takes one, joins one, leaves one', $$jsonb_array_length(v('got')::jsonb)=2 and v('got')::jsonb ? cid(11)::text$$);
select t('015: Mike finds the scorer and Bob, not himself', $$names15(rid(1))='David F,Bob'$$);
select t('Unsigned, his, with the scores', $$(select count(*) from cards where owner=pid('b') and round_id=rid(1) and signed_at is null and data->>'total'='91' and data->>'complete'='false')=1$$); select t('The offer is over, the same tap twice is once', $$my_offers()='[]' and take_cards(per(1),array[v('c1')::uuid])=v('got')::jsonb$$);
select be('d'); select t('David sees who took which', $$pp(1)->'who'->>'handle'='miketan' and ps(1)='1:taken,2:taken,3:sent' and not pp(1) ? 'kept'$$); select t('and may open both', $$(select count(*) from jsonb_array_elements(my_partners()) x where x->>'state'='card')=2 and see_card(cid(11))->>'total'='91'$$); select no('No new link for somebody who joined', $$select person_link(per(1))$$); select no('no unlinking', $$select unlink_person(per(1))$$);
select put_person(per(1),rid(4),'Mike',sc()); select t('A later round goes the other way', $$ps(1)='1:taken,2:taken,3:sent'$$);
select be('a'); select t('The link is used up', $$open_link(v('tok'))=false$$);
-- taking back
select be('b'); select keepit('mine',(select id::text from cards where owner=pid('b') and round_id=rid(1)));
select be('d'); select take_back(per(1)); select t('Back: David has them again, a week to send', $$ps(1)='1:unsent,2:unsent,3:sent' and days(1,1)=7 and not pp(1) ? 'who' and pp(1)->>'name'='Mike'$$); select t('he can''t open Mike''s round any more', $$see_card(cid(11)) is null and my_partners()='[]'$$);
select be('b'); select t('Mike''s copy is deleted and empty, his own round stays', $$(select deleted_at is not null and data='{}' from cards where id=v('mine')::uuid) and (select deleted_at is null and data->>'total'='91' from cards where id=cid(11))$$); select t('he is told which', $$jsonb_array_length(my_offers()->0->'back')=1 and my_offers()->0->'back'->0->>'day'='2026-12-29' and not my_offers()->0 ? 'cards'$$);
update cards set deleted_at=null, data='{"total":5}' where id=v('mine')::uuid; select t('A phone with an open change doesn''t bring it back', $$(select deleted_at is not null and data='{}' from cards where id=v('mine')::uuid)$$); select no('The old link is dead', $$select 1 where open_link(v('tok'))$$);
-- by hand, blocked, a no
select be('d'); select connect_person(per(1),pid('b')); select t('By hand after all: asked, counts as sent', $$pp(1)->>'asked'='true' and ps(1)='1:sent,2:sent,3:sent'$$); select be('b'); select t('Mike is asked', $$my_offers()->0->>'hand'='true' and my_offers()->0 ? 'cards'$$); select take_cards(per(1)); select t('None of these', $$my_offers()='[]'$$);
select be('d'); select t('David isn''t told', $$pp(1)->>'asked'='true' and ps(1)='1:sent,2:sent,3:sent'$$); select connect_person(per(1),pid('b')); select be('b'); select t('Asking again changes nothing', $$my_offers()='[]'$$);
select block(pid('d')); select be('d'); select keepit('tok2',person_link(per(1))); select be('b'); select open_link(v('tok2')); select t('Blocked: no offer, also with the link', $$my_offers()='[]'$$); select no('and no taking', $$select take_cards(per(1),array[v('c1')::uuid])$$);
select be('d'); select unlink_person(per(1)); select t('Link taken back: unsent, two days at least', $$ps(1)='1:unsent,2:unsent,3:unsent' and days(1,1)=2 and cards_by_link(v('tok2')) is null$$);
select no('Somebody without a username can''t be named', $$select connect_person(per(1),pid('f'))$$);
-- a no on the page
select keepit('tok3',person_link(per(1))); select person_sent(per(1)); reset role; set role anon; select t('Not mine, on the page', $$refuse_link(v('tok3'))$$); select t('nothing left there', $$cards_by_link(v('tok3')) is null$$); reset role; set role authenticated; select be('d'); select t('David isn''t told, it closes on its day', $$ps(1)='1:sent,2:sent,3:sent' and days(1,1)=30$$); select put_person(per(1),rid(1),'Mike',sc()); select t('and the scores don''t come back', $$not pp(1)->'cards'->0 ? 'data'$$);
-- two takers
select person_sent(per(3)); select keepit('tok4',person_link(per(3))); select be('c'); select open_link(v('tok4')); select be('a'); select open_link(v('tok4')); select take_cards(per(3),array[offer(4)]); select t('Two with one link: the first one has it', $$(select count(*) from cards where owner=pid('a') and round_id=rid(4))=1$$); select be('c'); select t('the other one sees nothing', $$my_offers()='[]'$$); select no('and gets nothing', $$select take_cards(per(3),array[per(1)])$$);
select be('d'); select keep_person(per(3)); select t('Yes, that''s her', $$pp(3) ? 'kept'$$); select age(15); select no('After 14 days no taking back', $$select take_back(per(3))$$);
-- cleaning up
reset role; select inside.sweep_cards(); select t('Spare copies go after 14 days', $$not exists (select 1 from inside.person_cards where taken_at is not null and data is not null)$$); select age(360); select inside.sweep_cards(); select t('After 12 months only what was taken is left', $$not exists (select 1 from inside.person_cards where taken_at is null) and (select string_agg(id::text,',') from inside.people)=per(3)::text$$); select t('Anna keeps her round', $$exists (select 1 from cards where owner=pid('a') and round_id=rid(4) and deleted_at is null)$$);
-- the scorer's round is deleted
set role authenticated; select be('d'); select put_person(per(5),rid(2),'Zoe',sc()); select person_sent(per(5)); select keepit('tok5',person_link(per(5))); update cards set deleted_at=now() where id=cid(2); select t('Round deleted: the card isn''t offered any more', $$cards_by_link(v('tok5')) is null and not pp(5) ? 'cards'$$); update cards set deleted_at=null where id=cid(2); select t('Round back: it is', $$cards_by_link(v('tok5')) is not null$$);
select no('The tables are closed', 'select * from inside.people'); select no('all of them', 'select * from inside.person_cards'); select no('links too', 'select * from inside.person_links');
-- 012: a round added later stays hidden from a link that is out, and from an open offer, until it is sent too
select be('d'); select put_person(per(6),rid(2),'Pia',sc()); select keepit('tok6',person_link(per(6))); select t('Nothing sent yet: the page isn''t empty', $$jsonb_array_length(cards_by_link(v('tok6'))->'cards')=1$$); select person_sent(per(6)); select put_person(per(6),rid(3),'Pia',sc()); select t('A new round isn''t behind the link', $$jsonb_array_length(cards_by_link(v('tok6'))->'cards')=1 and ps(6)='2:sent,3:unsent'$$); select keepit('hid',offer(3)::text);
select be('c'); select open_link(v('tok6')); select t('nor in the offer', $$jsonb_array_length(my_offers()->0->'cards')=1$$); select no('and can''t be taken', $$select take_cards(per(6),array[v('hid')::uuid])$$);
select be('d'); select put_person(per(7),rid(2),'Lea',sc()); select keepit('tok7',person_link(per(7))); select person_sent(per(7)); select put_person(per(7),rid(3),'Lea',sc()); select person_sent(per(7)); select t('Sent too: both', $$jsonb_array_length(cards_by_link(v('tok7'))->'cards')=2$$);
select be('a'); select no('Nobody else clears it', $$select clear_person(per(7),rid(2))$$); select be('d'); select clear_person(per(7),rid(2)); select t('Cleared: off the page, the person stays', $$jsonb_array_length(cards_by_link(v('tok7'))->'cards')=1 and ps(7)='2:noscores,3:sent'$$); select put_person(per(7),rid(2),'Lea',sc()); select t('Scored again: unsent', $$jsonb_array_length(cards_by_link(v('tok7'))->'cards')=1 and ps(7)='2:unsent,3:sent'$$);
reset role; set role anon; select be(''); select no('Signed out: no clearing', $$select clear_person(per(7),rid(3))$$); reset role; set role authenticated;
-- accounts go
select be('a'); select delete_my_account(); select be('d'); select t('Anna deletes her account: David''s list still works', $$pp(3)->>'joined' is not null and not pp(3) ? 'who'$$); select delete_my_account(); reset role; select t('David too: nothing is left', $$(select count(*) from inside.people)=0$$);
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
