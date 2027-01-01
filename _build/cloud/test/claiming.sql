-- Handing over scorecards by a link (007_claiming.sql). Every line is one check. d = David, a = Tom, e = Eve.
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
create function public.v(key text) returns text language sql security definer as $$ select v from box where k = key $$;
create function public.cid(n int) returns uuid language sql immutable as $$ select ('20000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function public.rid(n int) returns uuid language sql immutable as $$ select ('10000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
grant execute on function public.v(text), public.cid(int), public.rid(int) to anon, authenticated;

set role authenticated; select be('d');
insert into profiles(id,handle,name) values (auth.uid(),'david','David Longname');
insert into rounds(id,started_by,local_id,played_on,tee_time,course) select rid(n),auth.uid(),'l'||n,'2026-12-28','08:41','{"course":"Club · Lake","club":"Club","courseId":"x/y"}' from generate_series(1,4) n;
insert into cards(id,round_id,owner,keeper,data,signed_at) select cid(n),rid(n),auth.uid(),auth.uid(),'{"complete":true,"hcp":"9.9"}',now() from generate_series(1,4) n;
insert into cards(id,round_id,keeper,player_name,data) select cid(10+n),rid(1+(n-1)/2),auth.uid(),'Tom Smith','{"complete":true,"par":72,"pars":[4,5],"start":1,"hcp":"18","holes":[{"score":5,"putts":2,"saved":true},{"score":null,"pickup":true}]}' from generate_series(1,6) n;
insert into box select 'l'||n, create_claim_link(cid(10+n)) from generate_series(1,6) n;
select t('the link is 22 letters and digits', $$v('l1') ~ '^[A-Za-z0-9]{22}$' and v('l1') <> v('l2')$$);
select t('David: all six are open', $$(select count(*) from jsonb_each_text(kept_cards()) where value='open')=6$$);
select no('David can''t claim the card he wrote', $$select claim_card(v('l1'))$$);

reset role; select be(''); set role anon;
select t('without an account: the card, first names, nothing more', $$card_by_link(v('l1')) = '{"by":"David","day":"2026-12-28","par":72,"pars":[4,5],"start":1,"holes":[{"score":5},{"score":null,"pickup":true}],"course":{"club":"Club","course":"Club · Lake"},"player":"Tom"}'$$);
select t('a guessed link shows nothing', $$card_by_link('AAAAAAAAAAAAAAAAAAAAAA') is null and card_by_link('') is null and card_by_link(null) is null$$);
select no('no claiming without an account', $$select claim_card(v('l1'))$$);
select no('no list either', $$select kept_cards()$$);
select no('the cards themselves stay closed', $$select 1 from cards$$);
select t('Not my card: gone', $$reject_card(v('l2'))$$); select t('and the link is empty', $$card_by_link(v('l2')) is null$$);
select t('twice does nothing', $$not reject_card(v('l2')) and not reject_card('AAAAAAAAAAAAAAAAAAAAAA') and not coalesce(reject_card(null), false)$$);
reset role; set role authenticated; select be('d');
select t('David sees that one is missing', $$not kept_cards() ? cid(12)::text and kept_cards() ? cid(11)::text$$);
select yes('he corrects Tom''s card', $$update cards set data = data || '{"holes":[{"score":4}]}' where id = cid(11)$$);
select t('the link shows the correction', $$card_by_link(v('l1'))->'holes' = '[{"score":4}]'$$);
select be('a');
select t('Tom saves it', $$claim_card(v('l1')) = cid(11)$$);
select t('it is his, not signed yet, with what David wrote', $$(select owner = auth.uid() and signed_at is null and data->'complete' = 'false' and not data ? 'linkPars' and kept_data->'complete' = 'true' and kept_data->'par' = '72' from cards where id = cid(11))$$);
select t('the link is used up', $$card_by_link(v('l1')) is null and not reject_card(v('l1'))$$);
select no('and can''t be used again', $$select claim_card(v('l1'))$$);
select t('Tom has no cards that he kept', $$kept_cards() = '{}'$$);
select be('e'); select no('Eve can''t have it either', $$select claim_card(v('l1'))$$);
select t('Eve saves the other card of another round', $$claim_card(v('l3')) = cid(13)$$);
select no('but only one card per round', $$select claim_card(v('l4'))$$);
select be('d');
select t('David: two saved, one refused, three open', $$(select string_agg(value, ',' order by key) from jsonb_each_text(kept_cards())) = 'saved,saved,open,open,open'$$);
select no('David can''t change a saved card', $$update cards set data='{}' where id = cid(11)$$);
select yes('David deletes round 2', $$update cards set deleted_at = now() where id = cid(2)$$);
select t('the open card of that round is gone, Eve''s stays', $$card_by_link(v('l4')) is null and kept_cards() ? cid(13)::text and not kept_cards() ? cid(14)::text$$);
select no('nobody reaches the clean-up', $$select inside.sweep_cards()$$);
reset role;
update cards set created_at = now() - interval '91 days' where id in (cid(15), cid(16), cid(11)); update claim_links set expires_at = now() where card_id = cid(15);
select inside.sweep_cards();
select t('after 90 days: the open card without a valid link is gone', $$not exists (select 1 from cards where id = cid(15))$$);
select t('a card with a valid link stays, a saved one too, David''s own too', $$(select count(*) from cards where id in (cid(16), cid(11), cid(1))) = 3$$);
set role authenticated; select be('d');
insert into cards(id,round_id,keeper,player_name) values (cid(20),rid(3),auth.uid(),'Old'); reset role; update cards set created_at = now() - interval '200 days' where id = cid(20); set role authenticated; select be('d');
insert into box select 'old', create_claim_link(cid(20)); select t('a link for an old round works', $$card_by_link(v('old'))->>'player' = 'Old'$$);
insert into box select 'h', hand_card(rid(4),'Ann','{"holes":[{"score":4}],"pars":null,"linkPars":[3],"complete":true}')::text;
create temp view h as select v('h')::jsonb->>'id' id, v('h')::jsonb->>'token' token; select t('hand_card: card and link in one step, par of the page', $$(select card_by_link(token)->'pars' from h) = '[3]'$$);
select t('again: the same card, no new link', $$hand_card(rid(4),'Ann B','{"holes":[{"score":5}],"linkPars":[3],"complete":true}',(select id::uuid from h)) = jsonb_build_object('id',(select id from h))$$);
select t('and the link shows the new score', $$(select card_by_link(token)->'holes'->0->>'score' from h) = '5'$$);
select be('e'); select no('Eve can''t hand out cards in David''s round', $$select hand_card(rid(4),'x','{}')$$); select no('nor change this one', $$select hand_card(rid(4),'x','{}',(select id::uuid from h))$$);
select t('Eve saves it, the helper goes', $$claim_card((select token from h)) is not null$$); select t('no linkPars left on it', $$(select not data ? 'linkPars' from cards where id=(select id::uuid from h))$$);
-- 007b: a phone asks for its cards together with their round, also after a deletion
select be('a'); select t('Tom plays in David''s round', $$(select count(*) from rounds where started_by <> auth.uid()) = 1$$); select yes('he deletes his card', $$update cards set deleted_at = now() where owner = auth.uid() and deleted_at is null$$);
select t('and can still read which round it was', $$(select count(*) from rounds where started_by <> auth.uid()) = 1$$); select t('but none of the others'' cards in it', $$(select count(*) from cards where owner is distinct from auth.uid()) = 0$$); select no('nor change the round', $$update rounds set tee_time = '10:00'$$);
select yes('back again', $$update cards set deleted_at = null where owner = auth.uid()$$);
select be('d'); select no('saved: David can''t correct it', $$select hand_card(rid(4),'x','{}',(select id::uuid from h))$$);
select t('David closes his account', $$delete_my_account() is not null$$);
select be('a'); select t('Tom keeps his card', $$(select count(*) from cards) = 1$$);
reset role;
\pset format unaligned
\pset tuples_only on
\o
select case when ok then 'ok    ' else 'FAIL  ' end || what from results order by n;
select count(*) filter (where ok) || ' of ' || count(*) || ' passed' from results;
