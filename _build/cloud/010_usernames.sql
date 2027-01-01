-- Keddie cloud, step 10: changing the username (David, 1 January 2027). Needs 009.
--   set_me(handle, name)        as in 006, plus: { ok: false, why: 'limit', handle: the one that stays, again: when the next change is possible }. ok also brings the code
--   check_handle(handle)        as in 006, plus 'limit'. A name I had before says 'mine': I can take it back
--   my_handle()                 { handle, code, left: changes left, again: when the next one is possible, only if none is left }
--   open_invite(handle, code)   the player behind an invite link, shaped like a search result, plus me: true for the own link. Null = the link leads nowhere
--
-- Rules:
--   An old username is kept for its player for 90 days: nobody else gets it, links with it still lead to them, they can take it back. Then it is free for everybody.
--   At most two old names are kept per player, so that nobody collects names. That is "two changes in 90 days"; taking an old name back is always possible.
--   An account that is deleted leaves its name kept for 90 days too, for nobody, as a fingerprint without any account (privacy policy).
--   Invite links carry a code: https://keddie.app/@name?p=<code>. The code wins over the name, so a link never leads to somebody who took the name later. It isn't a secret, it opens nothing but the page a search finds.

begin;

-- only fingerprints, for living accounts too: one rule for both, and no list of names somebody wanted to leave behind
create table inside.old_names (
  name   bytea primary key,
  player uuid references auth.users (id) on delete set null,
  until  timestamptz not null default now() + interval '90 days'
);
create index old_names_by_player on inside.old_names (player);
create table inside.invite_codes (
  player uuid primary key references auth.users (id) on delete cascade,
  code   text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 12)
);
revoke all on inside.old_names, inside.invite_codes from public, anon, authenticated;

create function inside.name_print(handle text) returns bytea language sql immutable set search_path = '' as $$ select sha256(convert_to(handle, 'UTF8')) $$;
-- kept for somebody else, or for an account that is gone?
create function inside.name_kept(handle text, me uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from inside.old_names o where o.name = inside.name_print(handle) and o.until > now() and o.player is distinct from me)
$$;
-- when the next change is possible, null = now
create function inside.name_again(me uuid) returns timestamptz language sql stable set search_path = '' as $$
  select case when count(*) >= 2 then min(o.until) end from inside.old_names o where o.player = me and o.until > now()
$$;

-- The rules sit on the table itself, because a phone may write its row in "profiles" directly.
-- One lock for all changes of names: otherwise somebody could take a name in the moment between its release and the note that it is kept.
create function inside.change_name() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.handle = old.handle then return new; end if;
  perform pg_advisory_xact_lock(20270101);
  if tg_op <> 'DELETE' then
    if inside.name_kept(new.handle, new.id) then raise exception 'name_taken'; end if;
    if tg_op = 'INSERT' then return new; end if;
    delete from inside.old_names o where o.name = inside.name_print(new.handle);
    if inside.name_again(new.id) is not null then raise exception 'name_limit'; end if;
  end if;
  insert into inside.old_names as o (name, player) values (inside.name_print(old.handle), case when tg_op = 'UPDATE' then old.id end)
    on conflict (name) do update set player = excluded.player, until = excluded.until;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger name before insert or delete or update of handle on public.profiles for each row execute function inside.change_name();
create function inside.give_code() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into inside.invite_codes (player) values (new.id) on conflict (player) do nothing; return null; end $$;
create trigger code after insert on public.profiles for each row execute function inside.give_code();
insert into inside.invite_codes (player) select p.id from public.profiles p;

create or replace function public.set_me(handle text, name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); h text := lower(ltrim(trim(coalesce(set_me.handle, '')), '@')); n text := left(regexp_replace(trim(coalesce(set_me.name, '')), '\s+', ' ', 'g'), 80); broken text;
begin
  if me is null then raise exception 'sign_in_first'; end if;
  if h !~ '^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$' then return '{"ok":false,"why":"form"}'; end if;
  perform 1 from public.profiles p where p.id = me for update;   -- two phones of one player: one after the other
  begin
    insert into public.profiles as p (id, handle, name) values (me, h, n)
      on conflict (id) do update set handle = excluded.handle, name = excluded.name where (p.handle, p.name) is distinct from (excluded.handle, excluded.name);
  exception when unique_violation then return '{"ok":false,"why":"taken"}';
    when check_violation then get stacked diagnostics broken = constraint_name; if broken = 'profiles_handle_reserved' then return '{"ok":false,"why":"taken"}'; end if; raise;
    when raise_exception then
      if sqlerrm = 'name_taken' then return '{"ok":false,"why":"taken"}'; end if;
      if sqlerrm = 'name_limit' then return jsonb_build_object('ok', false, 'why', 'limit', 'handle', (select p.handle from public.profiles p where p.id = me), 'again', inside.name_again(me)); end if;
      raise;
  end;
  return jsonb_build_object('ok', true, 'handle', h, 'code', (select c.code from inside.invite_codes c where c.player = me));
end $$;
create or replace function public.check_handle(handle text) returns text language sql stable security definer set search_path = '' as $$
  select case when me is null then null
    when h !~ '^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$' then 'form'
    when exists (select 1 from public.profiles p where p.handle = h and p.id = me) then 'mine'
    when h in ('admin', 'keddie', 'support', 'help', 'official', 'root') or exists (select 1 from public.profiles p where p.handle = h) or inside.name_kept(h, me) then 'taken'
    when exists (select 1 from inside.old_names o where o.name = inside.name_print(h) and o.player = me and o.until > now()) then 'mine'
    when inside.name_again(me) is not null then 'limit'
    else 'free' end from (select lower(ltrim(trim(coalesce(check_handle.handle, '')), '@')) as h, auth.uid() as me) x
$$;
create function public.my_handle() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('handle', p.handle, 'code', c.code, 'again', inside.name_again(p.id),
    'left', greatest(0, 2 - (select count(*) from inside.old_names o where o.player = p.id and o.until > now()))))
  from public.profiles p join inside.invite_codes c on c.player = p.id where p.id = auth.uid()
$$;
create function public.open_invite(handle text, code text default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when x.id = me then inside.person(me) || '{"me":true}' when not inside.blocked(me, x.id) then inside.person_for(me, x.id) || jsonb_build_object('follow', inside.follow_state(me, x.id)) end
  from (select auth.uid() as me, lower(ltrim(trim(coalesce(open_invite.handle, '')), '@')) as h, nullif(trim(open_invite.code), '') as k) q
  cross join lateral (
    select c.player as id from inside.invite_codes c where q.k is not null and c.code = q.k
    union all select p.id from public.profiles p where q.k is null and p.handle = q.h
    union all select o.player from inside.old_names o where q.k is null and o.name = inside.name_print(q.h) and o.until > now() and o.player is not null) x
  join public.profiles p on p.id = x.id where me is not null limit 1
$$;

-- as in 009, plus: names whose 90 days are over
create or replace function inside.sweep_cards() returns void language sql set search_path = '' as $$
  delete from public.claim_links l where l.expires_at <= now();
  delete from public.cards c where c.owner is null and c.created_at < now() - interval '90 days' and not exists (select 1 from public.claim_links l where l.card_id = c.id);
  update inside.asks a set data = null where a.data is not null and a.created_at < now() - interval '90 days';
  delete from inside.comments m using public.cards c where c.id = m.card_id and c.deleted_at < now() - interval '30 days';
  delete from inside.likes k using public.cards c where c.id = k.card_id and c.deleted_at < now() - interval '30 days';
  delete from inside.old_names o where o.until <= now()
$$;

revoke all on all functions in schema inside from public, anon, authenticated;
revoke all on function public.my_handle(), public.open_invite(text, text) from public, anon, authenticated;
grant execute on function public.my_handle(), public.open_invite(text, text) to authenticated;

commit;
