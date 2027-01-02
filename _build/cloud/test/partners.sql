-- Playing partners on keddie, blocking, search in groups (008_partners.sql). Every line is one check. d = David (the scorer), a = Jan (friend), b = Mike (stranger), c = Carl (same club), e = Eve, f = nobody (no username).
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
insert into private_parts(user_id,part,data) select pid(w),'homeCourse',h::jsonb from (values ('d','"bm/east"'),('c','"bm/west"'),('e','"bm/west"')) v(w,h);
insert into private_parts(user_id,part,data) values (pid('e'),'settings','{"privacy":{"home":"me"}}'),(pid('d'),'settings','{"privacy":{"rounds":"me"}}');
insert into private_parts(user_id,part,data) select pid(w),'settings','{"privacy":{"rounds":"me"}}' from unnest(array['a','b','c']) w;
select mk(1,'d','2026-12-29'); select mk(2,'d','2026-12-30'); select mk(3,'d','2026-12-31'); select mk(4,'d','2026-12-28'); select mk(5,'d','2026-12-28','bm/east',null,'14:00');
insert into box values ('s','{"complete":true,"par":72,"total":91,"start":0,"name":"evil","hcp":"1","seenBy":"everyone","route":{"v":1},"holes":[{"score":5,"notes":"x"},{"score":null,"pickup":true},{"score":"<b>"}]}');
create function public.sc() returns jsonb language sql security definer as $$ select v::jsonb from box where k='s' $$;

create function public.keepid(k text, v text) returns void language sql security definer as $$ insert into box values (k,v) on conflict (k) do update set v=excluded.v $$;
set role authenticated;
-- search
select be('d'); select t('Search: friends, then the club, then the rest', $$(select string_agg(x->>'handle'||':'||(x->>'group'), ',' order by i) from jsonb_array_elements(find_players('mik')) with ordinality q(x,i)) = 'jank:friend,carlm:club,evem:other,miketan:other'$$);
select t('A hidden home club puts nobody among the club members', $$(select bool_and(not x ? 'home') from jsonb_array_elements(find_players('evem')) x)$$);
-- a stranger
select t('David adds a stranger: waiting', $$put_partner(rid(1),pid('b')) = '{"state":"waiting"}'$$);
select t('Twice is once', $$put_partner(rid(1),pid('b')) = '{"state":"waiting"}' and jsonb_array_length(my_partners())=1$$);
select no('Not himself', $$select put_partner(rid(1),pid('d'))$$); select no('Not somebody without a username', $$select put_partner(rid(1),pid('f'))$$);
select be('e'); select no('Not in somebody else''s round', $$select put_partner(rid(1),pid('b'))$$); select no('Eve can''t answer for Mike', $$select answer_partner(x.id,'yes') from inside.asks x$$);
select no('The table is closed', $$select * from inside.asks$$); select no('The blocks too', $$select * from inside.blocks$$);
select be('b'); select t('Mike is asked: who, which day, which course, nothing of David''s round', $$news()='ask' and partner_news()->0->'who'->>'handle'='david' and partner_news()->0->>'day'='2026-12-29' and partner_news()->0->'course'->>'club'='BM' and partner_news()::text !~ '08:41|total|hcp'$$);
select t('Before his answer he can''t open the round', $$see_card(cid(1)) is null$$);
select t('Confirm', $$say(0,'yes') is not null$$); select t('the question is gone', $$news() is null$$); select t('Confirming alone opens nothing', $$see_card(cid(1)) is null$$);
select be('d'); select t('David: in, no card to open', $$st(1,'b')='in'$$);
select t('The scores follow', $$put_partner(rid(1),pid('b'),sc())='{"state":"in"}'$$);
select t('and lie nowhere David could read them from', $$(select count(*) from cards)=5 and kept_cards()='{}'$$);
select be('b'); select t('Mike gets the card: total, par, holes', $$news()='card' and partner_news()->0->'card'='{"total":91,"par":72,"start":0,"holes":[5,null,null]}'$$);
select t('Add', $$say(0,'add') ? 'card'$$); insert into box select 'mike', id::text from cards where owner=auth.uid();
select t('It is his round now, not signed yet, with what David wrote', $$(select owner=pid('b') and keeper=pid('d') and round_id=rid(1) and signed_at is null and data->'complete'='false' and kept_data - 'complete'=data - 'complete' from cards where id=v('mike')::uuid)$$);
select t('Nothing slipped in', $$(select not data ?| array['name','hcp','seenBy','route'] and data->'holes'->0='{"score":5,"putts":null,"fw":null}' and data->'holes'->2->'score'='null' from cards where id=v('mike')::uuid)$$);
select t('Now he sees David''s card of that round', $$see_card(cid(1))->>'total'='81'$$); select t('but not the other rounds', $$see_card(cid(2)) is null$$);
select be('d'); select t('David opens Mike''s card, though Mike shows his rounds to nobody', $$st(1,'b')='card' and see_card((my_partners()->0->>'card')::uuid)->>'total'='91'$$);
select t('Later corrections do nothing', $$put_partner(rid(1),pid('b'),'{"total":70,"holes":[{"score":1}]}')->>'state'='card' and see_card(v('mike')::uuid)->>'total'='91'$$);
-- a no is never told
select put_partner(rid(2),pid('b')); select put_partner(rid(2),pid('c')); select be('b'); select say(0,'no'); select t('Declined: gone', $$news() is null$$);
select be('d'); select t('David can''t tell a no from no answer', $$(my_partners()->0) - 'player' = (my_partners()->1) - 'player' and put_partner(rid(2),pid('b'),sc()) = put_partner(rid(2),pid('c'),sc())$$);
select be('b'); select t('After a no no card comes either', $$news() is null$$); select be('c'); select t('Carl never answered, and now gets the card in the same item', $$news()='card' and jsonb_array_length(partner_news())=1$$);
select t('Not mine', $$say(0,'no') is not null and news() is null$$); select be('d'); select t('still waiting for David', $$st(2,'c')='waiting'$$);
select drop_partner(rid(2),pid('c')); select t('Taken out of the round', $$st(2,'c') is null$$); select put_partner(rid(2),pid('c'),sc()); select be('c'); select t('Put in again after a no: still no question', $$news() is null$$);
-- a friend
select be('d'); select put_partner(rid(2),pid('a')); select be('a'); select t('A friend isn''t asked whether he was there', $$news() is null$$);
select be('d'); select put_partner(rid(2),pid('a'),sc()); select be('a'); select t('and gets the card', $$news()='card'$$);
select be('d'); select drop_partner(rid(2),pid('a')); select be('a'); select t('Taken out: gone from Notifications', $$news() is null$$); select be('d'); select put_partner(rid(2),pid('a'),sc()); select be('a'); select t('Put in again: back', $$news()='card'$$);
-- an own record of the same round
reset role; select mk(11,'a','2026-12-30','bm/north'); select mk(12,'c','2026-12-31','other/one'); select mk(13,'b','2026-12-30'); set role authenticated;
select be('a'); select t('Jan has a round of that day at that club: same round?', $$news()='same' and (partner_news()->0->>'own')=cid(11)::text and partner_news()->0 ? 'card'$$);
select put_partner(rid(11),pid('d')); select put_partner(rid(11),pid('e'));
select be('d'); select t('Jan''s own round is closed until he says so', $$see_card(cid(11)) is null and st(2,'a')='waiting'$$); select t('David is asked the same', $$news()='same'$$);
select be('a'); select t('Jan can''t open David''s round yet', $$see_card(cid(2)) is null$$);
select t('Same round', $$say(0,'same')->>'card'=cid(11)::text$$); select t('no second round for Jan', $$(select count(*) from cards)=1$$);
select t('Jan opens David''s card', $$see_card(cid(2))->>'total'='82' and st(11,'d')='card'$$);
select be('d'); select t('David opens Jan''s own version', $$see_card(cid(11))->>'total'='91' and (select x->>'card' from jsonb_array_elements(my_partners()) x where x->>'round'=rid(2)::text and x->>'player'=pid('a')::text)=cid(11)::text$$);
select t('and isn''t asked any more', $$news() is null$$);
select t('Both are named on each other''s cards', $$see_card(cid(11))->'partners' @> jsonb_build_array(jsonb_build_object('handle','david')) and see_card(cid(2))->'partners' @> jsonb_build_array(jsonb_build_object('handle','jank'))$$);
select be('e'); select t('Eve, in Jan''s round only by name, sees neither', $$see_card(cid(11)) is null and see_card(cid(2)) is null$$); select say(0,'yes'); select be('a'); select put_partner(rid(11),pid('e'),sc()); select be('e'); select say(0,'add');
select t('Eve added her card: she sees Jan''s, not David''s, who never met her request', $$see_card(cid(11)) is not null and see_card(cid(2)) is null$$);
select be('b'); select t('Mike said no to round 2, his own round that day changes nothing', $$news() is null and see_card(cid(2)) is null$$);
select be('a'); select answer_partner((select x.id from public.askid(2,'a') x),'no'); select be('d'); select t('Jan takes "same" back: closed again', $$see_card(cid(11)) is null and st(2,'a')='waiting'$$);
-- another club, two rounds in one day
select put_partner(rid(3),pid('c'),sc()); select be('c'); select t('A round elsewhere that day isn''t the same round', $$news()='card'$$); select no('so "same" is refused', $$select say(0,'same')$$);
reset role; select mk(14,'a','2026-12-28','bm/east',null,'14:10'); set role authenticated;
select be('d'); select put_partner(rid(4),pid('a'),sc()); select put_partner(rid(5),pid('a'),sc());
select be('a'); select answer_partner((select x.id from public.askid(5,'a') x),'same'); select t('Two rounds in one day: the other one can still be added', $$news()='card' and say(0,'add') ? 'card'$$);
-- the scorer deletes the round
select be('d'); select put_partner(rid(3),pid('b'),sc()); select be('b'); select t('Mike has news', $$news()='card'$$); select be('d'); update cards set deleted_at=now() where id=cid(3); select be('b'); select t('The round is deleted: no news', $$news() is null$$);
select no('and nothing can be added', $$select answer_partner((select x.id from public.askid(3,'b') x),'add')$$);
-- blocking
select be('d'); select t('David follows Mike and is followed', $$follow(pid('b')) is not null$$); select be('b'); select answer_follow(pid('d'),true); select follow(pid('d')); select t('before: Mike sees David''s card', $$see_card(cid(1)) is not null$$);
reset role; update inside.asks set state='open', data=sc() where round_id=rid(2) and player=pid('b'); set role authenticated;
select be('b'); select t('before: a card waits', $$news()='same'$$); select t('Mike blocks David', $$block(pid('d')) is not null$$); select no('Nobody blocks himself', $$select block(pid('b'))$$);
select t('He is in Mike''s list', $$my_blocks()->0->>'handle'='david' and jsonb_array_length(my_blocks())=1$$); select t('the card is gone', $$news() is null$$);
select be('d'); select t('David: no Mike in the search, no page, not by username', $$find_players('miketan')='[]' and see_player(pid('b')) is null and find_player('miketan') is null$$);
select t('no card, though they played together', $$see_card(v('mike')::uuid) is null and st(1,'b')='in'$$); select t('no follow left, either way', $$not my_follows()::text ~ 'miketan'$$);
select no('no new request', $$select follow(pid('b'))$$); select t('Adding him looks as always', $$put_partner(rid(4),pid('b'),sc())='{"state":"waiting"}'$$); select t('David''s own list of blocks is empty', $$my_blocks()='[]'$$);
select be('b'); select t('Mike hears nothing', $$news() is null$$); select t('and doesn''t see David either', $$see_card(cid(1)) is null and find_players('david')='[]'$$);
select unblock(pid('d')); select t('Unblock', $$my_blocks()='[]'$$); select t('the round together opens again, no follow comes back', $$see_card(cid(1)) is not null and not my_follows()::text ~ 'david'$$);
-- 014: what was sent before and during the block was only hidden
select t('Both cards wait again, also the one sent during the block', $$jsonb_array_length(partner_news())=2 and partner_news()->0 ? 'card' and partner_news()->1 ? 'card'$$);
select be('d'); select put_partner(rid(4),pid('b'),sc()||'{"total":77}'); select be('b'); select t('A correction arrives, and isn''t called sent again', $$exists (select 1 from jsonb_array_elements(partner_news()) x where x->'card'->>'total'='77' and not x ? 'again')$$);
select keepid('n4',(select x->>'id' from jsonb_array_elements(partner_news()) x where x->'card'->>'total'='77')); select answer_partner(v('n4')::uuid,'no'); select block(pid('d')); select unblock(pid('d')); select t('His own no stays a no after block and unblock', $$jsonb_array_length(partner_news())=1$$);
-- 012: taking back
reset role; select mk(7,'d','2026-12-20'); set role authenticated; select be('d'); select put_partner(rid(7),pid('c'),sc()); select put_partner(rid(7),pid('a'),sc()); select be('c'); select t('Before: the card is in the news', $$partner_news()->0->'card' is not null and partner_news()->0->>'day'='2026-12-20'$$); select keepid('tb',(partner_news()->0->>'id'));
select take_back_partner(rid(7),pid('c')); select t('The player can''t take it back', $$partner_news()->0 ? 'card'$$);
select be('d'); select t('Taken back', $$take_back_partner(rid(7),pid('c'),500)$$); select t('the partner stays, the phone hears which tap', $$(select x from jsonb_array_elements(my_partners()) x where x->>'round'=rid(7)::text and x->>'player'=pid('c')::text) @> '{"state":"waiting","back":500}'$$); select take_back_partner(rid(7),pid('c'),3); select t('an older one changes nothing', $$(select x->>'back' from jsonb_array_elements(my_partners()) x where x->>'round'=rid(7)::text and x->>'player'=pid('c')::text)='500'$$);
select be('c'); select t('No scores in the news', $$not exists (select 1 from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-20' and x ? 'card')$$); select no('adding doesn''t work any more', $$select answer_partner(v('tb')::uuid,'add')$$);
select be('d'); select put_partner(rid(7),pid('c'),sc()); select be('c'); select t('014: sent again is new, with the time of sending', $$exists (select 1 from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-20' and x->>'again'='1' and (x->>'at')::timestamptz > now() - interval '1 minute')$$); select t('Sent again: back in the news', $$exists (select 1 from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-20' and x ? 'card')$$); select answer_partner(v('tb')::uuid,'add'); select be('d'); select be('c'); select t('014: the scorer is a playing partner of the added round', $$(select p.data->'round'->'partners' from card_private p join cards c on c.id=p.card_id where c.owner=pid('c') and c.round_id=rid(7))=jsonb_build_array(jsonb_build_object('name','David F','userId',pid('d'),'theirs',pid('d')))$$);
select t('and my_partners leads to his card', $$(select see_card((x->>'card')::uuid)->'player'->>'handle' from jsonb_array_elements(my_partners()) x where x->>'round'=rid(7)::text and x->>'player'=pid('d')::text and x->>'state'='card')='david'$$); select be('d'); select t('David gets no question for it', $$not exists (select 1 from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-20')$$); select t('Saved: too late', $$not take_back_partner(rid(7),pid('c'),900)$$); select be('c'); select t('it stays in the rounds', $$exists (select 1 from cards where owner=pid('c') and round_id=rid(7) and deleted_at is null)$$);
select be('a'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-20'),'no'); select be('d'); select t('A no isn''t told: taking back works as always', $$take_back_partner(rid(7),pid('a'),1)$$);
-- 015: everyone who played. mates() = the names in the signed-in player's card of round 8, ours() = the scorer changes his list
reset role; select mk(8,'d','2026-12-19'); create function public.mates8(who text) returns text language sql security definer as $$ select string_agg(x->>'name', ',' order by i) from cards c join card_private p on p.card_id=c.id, jsonb_array_elements(p.data->'round'->'partners') with ordinality q(x,i) where c.round_id=rid(8) and c.owner=pid(who) $$;
create function public.ours(l jsonb) returns void language sql security definer as $$ insert into card_private(card_id,owner,data) values (cid(8),pid('d'),jsonb_build_object('round',jsonb_build_object('partners',l))) on conflict (card_id) do update set data=excluded.data $$;
create function public.put8(who text, l jsonb) returns void language sql security definer as $$ update card_private p set data=jsonb_set(p.data,'{round,partners}',l) from cards c where c.id=p.card_id and c.round_id=rid(8) and c.owner=pid(who) $$;
create function public.rev8() returns bigint language sql security definer as $$ select rev from cards where round_id=rid(8) and owner=pid('c') $$;
select ours(jsonb_build_array(jsonb_build_object('name','Carl','userId',pid('c'),'card','{}'::jsonb),jsonb_build_object('name','Jan','userId',pid('a'),'handed',1),jsonb_build_object('name','Bob','personId','77777777-0000-0000-0000-000000000001','card','{"holes":[5]}'::jsonb)));
set role authenticated; select be('d'); select put_partner(rid(8),pid('c'),sc()); select put_partner(rid(8),pid('a'),sc()); select be('c'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-19'),'add');
select t('Carl finds everyone but himself', $$mates8('c')='David F,Mika Jan,Bob'$$); select t('no scores of anybody, no ids of typed names', $$(select not (p.data->'round')::text ~ 'card|handed|holes|personId' from card_private p join cards c on c.id=p.card_id where c.round_id=rid(8) and c.owner=pid('c'))$$);
select t('Jan has no card yet: nothing to open, nothing to send', $$(select x->>'state'='card' and not x ? 'card' from jsonb_array_elements(my_partners()) x where x->>'round'=rid(8)::text and x->>'player'=pid('a')::text)$$);
select be('a'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-19'),'add'); select t('Jan too', $$mates8('a')='David F,Mike Carl,Bob'$$);
select be('c'); select t('now Jan''s card opens', $$(select see_card((x->>'card')::uuid)->'player'->>'handle' from jsonb_array_elements(my_partners()) x where x->>'round'=rid(8)::text and x->>'player'=pid('a')::text)='jank'$$);
select put8('c',(select jsonb_build_array(jsonb_build_object('name','Mine'))||jsonb_agg(x) from card_private p join cards c on c.id=p.card_id, jsonb_array_elements(p.data->'round'->'partners') x where c.round_id=rid(8) and c.owner=pid('c') and x->>'name'<>'Mika Jan')); select keepid('rev',rev8()::text);
select ours(jsonb_build_array(jsonb_build_object('name','Carl','userId',pid('c')),jsonb_build_object('name','Jan','userId',pid('a')),jsonb_build_object('name','Guest','personId','77777777-0000-0000-0000-000000000001','closed',true),jsonb_build_object('name','Eve','userId',pid('e'))));
select t('The list follows: Bob closed, Eve came later. Taken out stays out, the own entry stays', $$mates8('c')='Mine,David F,Guest,Mike Eve'$$); select t('the phone hears of it', $$rev8()>v('rev')::bigint$$); select keepid('rev',rev8()::text);
select ours(jsonb_build_array(jsonb_build_object('name','Carl','userId',pid('c'),'handed',5),jsonb_build_object('name','Jan','userId',pid('a')),jsonb_build_object('name','Mike','personId','77777777-0000-0000-0000-000000000001','userId',pid('b'))));
select t('Bob is Mike on keddie now, Eve was a mistake', $$mates8('c')='Mine,David F,Mike Tan'$$); select keepid('rev',rev8()::text); select ours(jsonb_build_array(jsonb_build_object('name','Carl','userId',pid('c'),'handed',9),jsonb_build_object('name','Jan','userId',pid('a')),jsonb_build_object('name','Mike','personId','77777777-0000-0000-0000-000000000001','userId',pid('b')))); select t('Nothing new: the card isn''t touched', $$rev8()=v('rev')::bigint$$);
select be('b'); select block(pid('c')); select ours('[]'); select ours(jsonb_build_array(jsonb_build_object('name','Mike','personId','77777777-0000-0000-0000-000000000001','userId',pid('b')))); select t('Mike blocked Carl: not in Carl''s list', $$mates8('c')='Mine,David F'$$); select unblock(pid('c'));
reset role; update cards set deleted_at=now() where id=cid(8); set role authenticated; select ours('[]'); select t('David deletes his round: he stays', $$mates8('c')='Mine,David F'$$);
-- limits
reset role; insert into auth.users(id,email) select gen_random_uuid(),'x'||n from generate_series(1,40) n; insert into profiles(id,handle,name) select id,email||'yz','Many' from auth.users where email like 'x%'; select mk(20+n,'e','2026-11-01') from generate_series(1,6) n;
create function public.many(a int, b int) returns bigint language sql security definer as $$ select count(put_partner(rid(21+(n-1)/7), (select id from profiles where handle='x'||n||'yz'))) from generate_series(a,b) n $$;
set role authenticated; select be('e'); select t('Thirty strangers a day', $$many(1,30)=30$$); select no('not one more', $$select many(31,31)$$);
select no('Seven partners a round', $$select put_partner(rid(21),pid('a'))$$);
select 1 from generate_series(1,200) g where find_players('zzz'||g) is null; select no('200 searches by name an hour', $$select find_players('mik')$$); select t('an email address still works', $$find_players('q@example.com')='[]'$$);
-- cleaning up
reset role; update inside.asks set created_at=now()-interval '91 days', data=sc(); select inside.sweep_cards(); select t('After 90 days the scores are gone, the answers stay', $$(select count(*) from inside.asks where data is not null)=0 and (select count(*) from inside.asks)>5$$);
set role authenticated; select be('d'); select t('David closes his account', $$delete_my_account() is not null$$); select be('b'); select t('Mike keeps his card', $$(select count(*) from cards where id=v('mike')::uuid)=1$$);
reset role; select be(''); set role anon;
select no('Signed out: nothing', $$select partner_news()$$); select no('no adding', $$select put_partner(rid(1),pid('b'))$$); select no('no blocking', $$select block(pid('b'))$$); select no('no list', $$select my_partners()$$); select no('no taking back', $$select take_back_partner(rid(1),pid('b'))$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
