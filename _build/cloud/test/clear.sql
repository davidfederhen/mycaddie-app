-- Playing clear on keddie, blocking, search in groups (008_clear.sql). Every line is one check. d = David (the scorer), a = Jan (friend), b = Mike (stranger), c = Carl (same club), e = Eve, f = nobody (no username).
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
-- Checks for 013: what goes with a reset, and what stays.
select mk(1,'d','2026-12-29'); select mk(2,'d','2026-12-30'); select mk(3,'d','2026-12-31'); select mk(4,'d','2026-12-28'); select mk(5,'d','2026-12-27'); select mk(11,'a','2026-12-29');
create function public.sc() returns jsonb language sql as $$ select '{"total":90,"holes":[{"score":5},{"score":4}]}'::jsonb $$;
create function public.n(q text) returns bigint language plpgsql security definer as $$ declare x bigint; begin execute 'select count(*) from ' || q into x; return x; end $$;
insert into storage.objects(bucket_id,name) values ('photos',pid('d')||'/1.jpg'),('photos',pid('d')||'/2.jpg'),('photos',pid('a')||'/1.jpg');
insert into photos(id,owner,card_id,name,file) values (gen_random_uuid(),pid('d'),cid(1),'p1',pid('d')||'/1.jpg'),(gen_random_uuid(),pid('d'),null,'profile',pid('d')||'/2.jpg'),(gen_random_uuid(),pid('a'),null,'profile',pid('a')||'/1.jpg');
insert into tracks(card_id,owner,mark,data) values (cid(1),pid('d'),'m','points');
insert into private_parts(user_id,part,data) values (pid('d'),'profile','{"name":"David F","hcp":"18","bDay":"1"}'),(pid('d'),'bags','[1]'),(pid('d'),'settings','{"units":"meters","privacy":{"rounds":"me"}}'),(pid('a'),'bags','[1]') on conflict (user_id,part) do update set data=excluded.data;
insert into follows(follower,player,state) values (pid('a'),pid('d'),'confirmed'); insert into inside.blocks values (pid('d'),pid('e'));
set role authenticated; select be('d');
-- Jan saved one card, said no to one, never answered one; a typed partner has a link; Mike took a card by link
select put_partner(rid(1),pid('a'),sc()); select put_partner(rid(2),pid('a'),sc()); select put_partner(rid(3),pid('a'),sc()); select put_person('30000000-0000-0000-0000-000000000001',rid(4),'Zoe',sc());
select be('a'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-29'),'same'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-30'),'no'); select answer_partner((select (x->>'id')::uuid from jsonb_array_elements(partner_news()) x where x->>'day'='2026-12-31'),'yes');
select be('c'); select t('Nobody can reset another account: only your own goes', $$clear_my_data('x')->>'n'='1' and n('cards')=6$$);
select be('d'); select t('The answer: count, pictures, what is left', $$(select x->>'n'='1' and jsonb_array_length(x->'files')=2 and x->>'files' not like '%'||pid('a')||'%' and jsonb_array_length(x->'parts')=3 from clear_my_data('tick') x)$$);
select t('Rounds, photos, tracks, private things: gone', $$(select count(*) from cards)=0 and n('photos where owner=pid(''d'')')=0 and n('tracks')=0 and n('card_private where owner=pid(''d'')')=0 and n('inside.people')=0 and n('inside.person_cards')=0$$);
select t('Name, username and privacy stay, nothing else', $$(select data from private_parts where part='profile')='{"name":"David F","handle":"david"}' and (select data from private_parts where part='settings')='{"privacy":{"rounds":"me"}}' and (select count(*) from private_parts)=3 and (select data->>'by' from private_parts where part='cleared')='tick' and (select handle from profiles where id=pid('d'))='david'$$);
select t('Friends and blocks stay', $$n('follows')=1 and n('inside.blocks')=1$$);
select t('Rounds without an answer are gone, those with one keep their row', $$n('rounds where started_by=pid(''d'')')=3 and n('inside.asks where scorer=pid(''d'') and data is not null')=0$$);
select be('a'); select t('Jan keeps his own round, his photo, his bags', $$(select count(*) from cards)=1 and n('photos')=1 and (select count(*) from private_parts where part='bags')=1$$); select t('and hears nothing of the old cards', $$partner_news()='[]'$$);
-- the same rounds from a file
select be('d'); insert into cards(id,round_id,owner,keeper,data) values ('20000000-0000-0000-0000-000000000099',rid(2),pid('d'),pid('d'),'{}'); select put_partner(rid(2),pid('a'),sc()); select be('a'); select t('The no is remembered', $$partner_news()='[]'$$);
select be('d'); select t('The second reset counts on', $$clear_my_data()->>'n'='2'$$);
select t('without a ticket too', $$(select data->>'by' is null and data->>'n'='2' from private_parts where part='cleared')$$);
reset role; select be(''); set role anon; select no('Signed out: nothing', $$select clear_my_data('x')$$); reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
