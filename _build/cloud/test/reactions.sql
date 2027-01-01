-- Likes and comments (009_reactions.sql). Every line is one check. d = David (his rounds are for followers), a = Jan (follows him), b = Mike (follows him), c = Carl (stranger), e = Eve (follows him), f = no username.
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
create function public.r(n int) returns jsonb language sql as $$ select reactions(array[cid(n)]) -> cid(n)::text $$;
create function public.said(n int) returns text language sql as $$ select string_agg(x->>'words', '|' order by i) from jsonb_array_elements(comments_of(cid(n))) with ordinality q(x,i) $$;
create function public.cm(n int, w text) returns uuid language sql security definer as $$ select id from inside.comments where card_id = cid(n) and words = w $$;
create function public.hear() returns text language sql as $$ select string_agg((x->>'kind')||':'||(x->'who'->>'handle')||coalesce(':'||(x->>'count'),''), ',' order by i) from jsonb_array_elements(reaction_news()) with ordinality q(x,i) $$;
insert into profiles(id,handle,name) values (pid('d'),'david','David F'),(pid('a'),'jank','Jan K'),(pid('b'),'mike','Mike'),(pid('c'),'carl','Carl'),(pid('e'),'eve','Eve');
insert into follows(follower,player,state) select pid(w),pid('d'),'confirmed' from unnest(array['a','b','e']) w;
insert into private_parts(user_id,part,data) values (pid('d'),'settings','{"privacy":{"rounds":"followers"}}');
select mk(1,'d','2026-12-29'); select mk(2,'d','2026-12-30','bm/east','me'); select mk(3,'d','2026-12-31','bm/east',null,'08:00',false); select mk(4,'d','2026-12-28'); grant execute on all functions in schema public to authenticated;

set role authenticated;
select be('a'); select t('Nothing yet', $$r(1) = '{"likes":0,"liked":false,"comments":0,"who":[]}'$$);
select like_round(cid(1),true); select like_round(cid(1),true); select t('Jan likes it, twice is once', $$r(1)->>'likes'='1' and (r(1)->>'liked')::boolean and r(1)->'who'->0->>'handle'='jank'$$);
select t('A comment comes back tidied up', $$add_comment(cid(1),E'  Great \u202eround!\n\n\n\nReally ')->>'words' = E'Great round!\n\nReally'$$); select t('and is his', $$(comments_of(cid(1))->0->>'mine')::boolean and (comments_of(cid(1))->0->>'drop')::boolean and r(1)->>'comments'='1'$$);
select add_comment(cid(1),'Twice'); select add_comment(cid(1),'Twice'); select t('Sent twice because the answer got lost: once', $$jsonb_array_length(comments_of(cid(1)))=2$$);
select no('Not empty', $$select add_comment(cid(1),E' \n ')$$); select no('Not longer than 500', $$select add_comment(cid(1),repeat('x',501))$$); select t('500 is fine', $$drop_comment((add_comment(cid(1),repeat('x',500))->>'id')::uuid)$$);
select no('Not on a round only David sees', $$select like_round(cid(2),true)$$); select no('no comment either', $$select add_comment(cid(2),'x')$$); select no('Not on one that isn''t signed', $$select like_round(cid(3),true)$$); select t('and no numbers', $$r(2) is null and r(3) is null and comments_of(cid(2))='[]' and likes_of(cid(2))='[]'$$);
select be('c'); select t('A stranger sees nothing of it', $$r(1) is null and comments_of(cid(1))='[]' and likes_of(cid(1))='[]'$$); select no('and can''t like', $$select like_round(cid(1),true)$$); select no('or comment', $$select add_comment(cid(1),'hi')$$); select t('or delete, or report', $$not drop_comment(cm(1,'Twice')) and not report_comment(cm(1,'Twice'))$$);
select no('The tables are closed', $$select * from inside.comments$$); select no('the likes too', $$select * from inside.likes$$);
select be('d'); select no('David can''t like his own round', $$select like_round(cid(1),true)$$); select t('News: a line per comment, one for the likes', $$hear() in ('comment:jank,comment:jank,like:jank:1')$$);
select be('b'); select like_round(cid(1),true); select add_comment(cid(1),'From Mike'); select be('d'); select t('Two likes, one line, the newest name', $$hear() like '%like:mike:2%' and hear() like 'comment:mike%'$$); select t('His news says it is his round', $$(reaction_news()->0->>'mine')::boolean$$);
select add_comment(cid(1),'Thanks!'); select t('His own answer is no news to him', $$hear() not like '%david%'$$);
select be('a'); select t('Jan hears what came after his comment', $$hear() = 'comment:david,comment:mike'$$); select t('on David''s round', $$reaction_news()->0->'player'->>'handle'='david' and not (reaction_news()->0->>'mine')::boolean$$);
select be('e'); select t('Eve, who only reads, hears nothing', $$reaction_news()='[]'$$); select t('and reads all, oldest first', $$said(1) = E'Great round!\n\nReally|Twice|From Mike|Thanks!'$$); select t('She can''t delete Mike''s', $$not drop_comment(cm(1,'From Mike'))$$);
select t('She reports it', $$report_comment(cm(1,'From Mike'))$$); select t('gone for her', $$said(1) not like '%From Mike%' and r(1)->>'comments'='3'$$); select be('a'); select t('not for Jan', $$said(1) like '%From Mike%'$$); select t('Nobody reports himself', $$not report_comment(cm(1,'Twice'))$$);
select t('Jan takes one back', $$drop_comment(cm(1,'Twice')) and said(1) not like '%Twice%'$$); select like_round(cid(1),false); select t('and his like', $$r(1)->>'likes'='1' and not (r(1)->>'liked')::boolean$$); select like_round(cid(1),true);
select be('d'); select t('Who liked it, with club and follow', $$jsonb_array_length(likes_of(cid(1)))=2 and likes_of(cid(1))->0->>'follow'='none'$$); select add_comment(cid(1),'Oops');
select be('b'); select add_comment(cid(1),'Rude'); select be('d'); select t('David removes a comment from his round', $$drop_comment(cm(1,'Rude')) and said(1) not like '%Rude%'$$);
-- blocking
select be('a'); select block(pid('b')); select t('Jan blocks Mike: nothing of his left for Jan', $$said(1) not like '%From Mike%' and r(1)->>'likes'='1' and hear() not like '%mike%'$$); select be('b'); select t('nor the other way', $$said(1) not like '%Great%'$$); select be('d'); select t('David still reads both', $$said(1) like '%Great%From Mike%'$$);
select block(pid('b')); select t('David blocks Mike too', $$said(1) not like '%From Mike%' and r(1)->>'likes'='1' and hear() not like '%mike%'$$); select be('e'); select t('on David''s round Mike is gone for everybody', $$(select count(*) from jsonb_array_elements(comments_of(cid(1))) x where x->'who'->>'handle'='mike')=0 and r(1)->>'likes'='1'$$); select be('b'); select t('Mike doesn''t see the round', $$r(1) is null and said(1) is null$$);
-- the round changes hands, or goes
select be('a'); select like_round(cid(4),true); select be('d'); update cards set data = data || '{"seenBy":"me"}' where id=cid(4); select be('a'); select t('Made private: closed for Jan, news too', $$r(4) is null and reaction_news()::text not like '%'||cid(4)||'%'$$); select be('d'); select t('David keeps the like', $$r(4)->>'likes'='1'$$);
update cards set deleted_at=now() where id=cid(1); select t('Deleted: nothing in the news', $$hear() = 'like:jank:1'$$); select t('and no numbers', $$r(1) is null$$); reset role; select inside.sweep_cards(); select t('kept for 30 days', $$(select count(*) from inside.comments)>0$$); update cards set deleted_at=now()-interval '31 days' where id=cid(1); select inside.sweep_cards(); select t('then gone', $$(select count(*) from inside.comments where card_id=cid(1))=0 and (select count(*) from inside.likes where card_id=cid(1))=0$$); select t('the report keeps the words', $$(select words from inside.reports)='From Mike'$$);
-- limits
insert into inside.comments(card_id,player,words) select cid(4),pid('a'),'x'||n from generate_series(1,60) n; update cards set data = data - 'seenBy' where id=cid(4); set role authenticated; select be('a'); select no('Sixty comments an hour', $$select add_comment(cid(4),'more')$$);
select be('f'); select no('Not without a username', $$select add_comment(cid(4),'x')$$);
select be('a'); select delete_my_account(); select be('d'); select t('Jan closes his account: likes and comments go', $$r(4)='{"likes":0,"liked":false,"comments":0,"who":[]}'$$);
reset role; select be(''); set role anon; select no('Signed out: nothing', $$select reactions('{}')$$); select no('no reading', $$select comments_of(cid(4))$$); select no('no liking', $$select like_round(cid(4),true)$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
