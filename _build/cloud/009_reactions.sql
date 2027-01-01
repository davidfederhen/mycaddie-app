-- Keddie cloud, step 9: likes and comments on rounds (David, 1 January 2027). Needs 008.
--   like_round(card, yes)        like, or take it back. Not the own round
--   add_comment(card, words)     at most 500 letters. Gives the comment back
--   drop_comment(comment)        the writer takes it back, or the player whose round it is removes it. Nobody is told
--   report_comment(comment)      gone for whoever reports it; keddie looks at inside.reports
--   reactions(cards)             numbers for many rounds at once: { card: { likes, liked, comments, who: [three newest] } }
--   likes_of(card), comments_of(card)
--   reaction_news()              for Notifications: likes and comments on my rounds, and comments after mine, 30 days back
--
-- Whoever may see a signed round may like it, comment on it and read all of it, nobody else (sees_round, 004 and 008). Likes and comments of somebody I blocked, or who blocked me, don't exist for me;
-- on the round of the player who blocked them they don't exist for anybody.

begin;

-- the new line of the privacy list, equal to K_PRIV in the app
insert into inside.privacy values
  ('reactions', 'round',   '{}');

create table inside.likes (
  card_id    uuid not null references public.cards (id) on delete cascade,
  player     uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (card_id, player)
);
create index likes_by_player on inside.likes (player, created_at);
create table inside.comments (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.cards (id) on delete cascade,
  player     uuid not null references auth.users (id) on delete cascade,
  words      text not null check (length(words) between 1 and 500),
  created_at timestamptz not null default now()
);
create index comments_by_card on inside.comments (card_id, created_at);
create index comments_by_player on inside.comments (player, created_at);
-- a copy of the words: the writer could take the comment back before anybody looked
create table inside.reports (
  comment_id uuid not null,
  reporter   uuid not null references auth.users (id) on delete cascade,
  writer     uuid references auth.users (id) on delete cascade,
  words      text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, reporter)
);
revoke all on inside.likes, inside.comments, inside.reports from public, anon, authenticated;

-- may this player like, comment and read here?
create function inside.reacts(viewer uuid, card uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select c.signed_at is not null and inside.sees_round(viewer, c) and exists (select 1 from public.profiles p where p.id = c.owner) from public.cards c where c.id = card), false)
$$;
-- is there something by this player for the viewer, on the round of that owner?
create function inside.heard(viewer uuid, writer uuid, owner uuid) returns boolean language sql stable set search_path = '' as $$
  select not inside.blocked(viewer, writer) and not inside.blocked(writer, owner) and exists (select 1 from public.profiles p where p.id = writer)
$$;
create function inside.comments_for(viewer uuid, card uuid) returns setof inside.comments language sql stable set search_path = '' as $$
  select m.* from inside.comments m join public.cards c on c.id = m.card_id
   where m.card_id = card and inside.heard(viewer, m.player, c.owner) and not exists (select 1 from inside.reports r where r.comment_id = m.id and r.reporter = viewer)
$$;
create function inside.as_comment(viewer uuid, m inside.comments) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'who', inside.person(m.player), 'words', m.words, 'at', m.created_at, 'mine', m.player = viewer, 'drop', m.player = viewer or exists (select 1 from public.cards c where c.id = m.card_id and c.owner = viewer))
$$;

create function public.like_round(card uuid, yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if yes is not true then delete from inside.likes l where l.card_id = card and l.player = me; return; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;
  if not inside.reacts(me, card) or exists (select 1 from public.cards c where c.id = card and c.owner = me) then raise exception 'no_such_round'; end if;
  if (select count(*) from inside.likes l where l.player = me and l.created_at > now() - interval '1 hour') >= 300 then raise exception 'too_many'; end if;
  insert into inside.likes (card_id, player) values (card, me) on conflict do nothing;
end $$;
create function public.add_comment(card uuid, words text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m inside.comments; w text := trim(both E' \n\t' from regexp_replace(regexp_replace(coalesce(add_comment.words, ''), E'[\\u0001-\\u0009\\u000B-\\u001F\\u007F\\u200B\\u202A-\\u202E\\u2066-\\u2069]', '', 'g'), E'\n{3,}', E'\n\n', 'g'));
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if not exists (select 1 from public.profiles p where p.id = me) then raise exception 'profile_first'; end if;
  if not inside.reacts(me, card) then raise exception 'no_such_round'; end if;
  if w = '' then raise exception 'empty'; end if; if length(w) > 500 then raise exception 'too_long'; end if;
  if (select count(*) from inside.comments x where x.player = me and x.created_at > now() - interval '1 hour') >= 60 then raise exception 'too_many'; end if;
  -- the same words again within a minute: the answer got lost on the way, not a second comment
  select x.* into m from inside.comments x where x.card_id = card and x.player = me and x.words = w and x.created_at > now() - interval '1 minute' limit 1;
  if m.id is null then insert into inside.comments (card_id, player, words) values (card, me, w) returning * into m; end if;
  return inside.as_comment(me, m);
end $$;
create function public.drop_comment(comment uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from inside.comments m where m.id = comment and (m.player = auth.uid() or exists (select 1 from public.cards c where c.id = m.card_id and c.owner = auth.uid())); return found;
end $$;
create function public.report_comment(comment uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  insert into inside.reports (comment_id, reporter, writer, words) select m.id, me, m.player, m.words from inside.comments m where m.id = comment and m.player <> me and inside.reacts(me, m.card_id) and inside.heard(me, m.player, (select c.owner from public.cards c where c.id = m.card_id))
    on conflict do nothing; return found;
end $$;

create function public.reactions(cards uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(c.id, jsonb_build_object('likes', l.n, 'liked', l.mine, 'who', l.who, 'comments', (select count(*) from inside.comments_for(auth.uid(), c.id)))), '{}')
  from (select distinct u as id from unnest(cards[1:100]) u) q join public.cards c on c.id = q.id
    cross join lateral (select count(*) as n, coalesce(bool_or(x.player = auth.uid()), false) as mine, coalesce(jsonb_agg(inside.person(x.player) order by x.created_at desc) filter (where x.nr <= 3), '[]') as who
      from (select k.*, row_number() over (order by k.created_at desc, k.player) as nr from inside.likes k where k.card_id = c.id and inside.heard(auth.uid(), k.player, c.owner)) x) l
  where auth.uid() is not null and inside.reacts(auth.uid(), c.id)
$$;
create function public.likes_of(card uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(inside.person_for(auth.uid(), k.player) || jsonb_build_object('follow', inside.follow_state(auth.uid(), k.player)) order by k.created_at desc, k.player), '[]')
  from inside.likes k join public.cards c on c.id = k.card_id where k.card_id = card and inside.reacts(auth.uid(), card) and inside.heard(auth.uid(), k.player, c.owner)
$$;
-- oldest first, the newest 200
create function public.comments_of(card uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(inside.as_comment(auth.uid(), x.m) order by (x.m).created_at, (x.m).id), '[]')
  from (select m from inside.comments_for(auth.uid(), comments_of.card) m where inside.reacts(auth.uid(), comments_of.card) order by m.created_at desc, m.id desc limit 200) x
$$;
create function public.reaction_news() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(z.item order by z.at desc), '[]') from (select y.* from (
    -- all likes of a round in one line
    select max(k.created_at) as at, jsonb_build_object('kind', 'like', 'card', c.id, 'mine', true, 'at', max(k.created_at), 'count', count(*), 'who', (jsonb_agg(inside.person(k.player) order by k.created_at desc) -> 0)) as item
      from public.cards c join inside.likes k on k.card_id = c.id where c.owner = auth.uid() and inside.reacts(auth.uid(), c.id) and k.created_at > now() - interval '30 days' and inside.heard(auth.uid(), k.player, c.owner) group by c.id
    union all
    select m.created_at, jsonb_build_object('kind', 'comment', 'id', m.id, 'card', c.id, 'mine', c.owner = auth.uid(), 'at', m.created_at, 'who', inside.person(m.player), 'words', m.words, 'player', inside.person(c.owner))
      from public.cards c cross join lateral inside.comments_for(auth.uid(), c.id) m
      where m.created_at > now() - interval '30 days' and m.player <> auth.uid() and inside.reacts(auth.uid(), c.id)
        and c.id in (select o.id from public.cards o where o.owner = auth.uid() union select w.card_id from inside.comments w where w.player = auth.uid())
        and (c.owner = auth.uid() or exists (select 1 from inside.comments w where w.card_id = c.id and w.player = auth.uid() and w.created_at < m.created_at))
  ) y order by y.at desc limit 50) z
$$;

-- as in 008, plus: a round deleted 30 days ago takes its likes and comments along. Until then a phone that still has it can bring it back
create or replace function inside.sweep_cards() returns void language sql set search_path = '' as $$
  delete from public.claim_links l where l.expires_at <= now();
  delete from public.cards c where c.owner is null and c.created_at < now() - interval '90 days' and not exists (select 1 from public.claim_links l where l.card_id = c.id);
  update inside.asks a set data = null where a.data is not null and a.created_at < now() - interval '90 days';
  delete from inside.comments m using public.cards c where c.id = m.card_id and c.deleted_at < now() - interval '30 days';
  delete from inside.likes k using public.cards c where c.id = k.card_id and c.deleted_at < now() - interval '30 days'
$$;

revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.like_round(uuid, boolean), public.add_comment(uuid, text), public.drop_comment(uuid), public.report_comment(uuid), public.reactions(uuid[]), public.likes_of(uuid), public.comments_of(uuid), public.reaction_news() from public, anon, authenticated;
grant execute on function public.like_round(uuid, boolean), public.add_comment(uuid, text), public.drop_comment(uuid), public.report_comment(uuid), public.reactions(uuid[]), public.likes_of(uuid), public.comments_of(uuid), public.reaction_news() to authenticated;

commit;
