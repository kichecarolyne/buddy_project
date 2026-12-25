-- Run after schema.sql, member_profiles.sql, and phase2.sql.
create extension if not exists pgcrypto;

create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 kind text not null check (kind in (
  'new_follower',
  'follow_request',
  'follow_accepted',
  'post_like',
  'post_comment'
 )),
 entity_id uuid,
 read_at timestamptz,
 created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_created_idx
 on public.notifications(recipient_id,created_at desc);
create index if not exists notifications_unread_recipient_idx
 on public.notifications(recipient_id,created_at desc)
 where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists "Members read own notifications" on public.notifications;
create policy "Members read own notifications" on public.notifications
 for select to authenticated using (recipient_id=auth.uid());
drop policy if exists "Members mark own notifications read" on public.notifications;
create policy "Members mark own notifications read" on public.notifications
 for update to authenticated using (recipient_id=auth.uid())
 with check (recipient_id=auth.uid());
drop policy if exists "Members delete own notifications" on public.notifications;
create policy "Members delete own notifications" on public.notifications
 for delete to authenticated using (recipient_id=auth.uid());

revoke all on table public.notifications from public, anon, authenticated;
grant select, delete on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

create or replace function public.buddy_notify_follow()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
 v_recipient uuid;
 v_actor uuid;
 v_kind text;
begin
 if tg_op='INSERT' then
  v_recipient := new.following_id;
  v_actor := new.follower_id;
  v_kind := case when new.status='pending' then 'follow_request' else 'new_follower' end;
 elsif tg_op='UPDATE' and old.status='pending' and new.status='active' then
  v_recipient := new.follower_id;
  v_actor := new.following_id;
  v_kind := 'follow_accepted';
 else
  return new;
 end if;

 if v_recipient is not null and v_actor is not null and v_recipient<>v_actor then
  insert into public.notifications(recipient_id,actor_id,kind,entity_id)
  values(v_recipient,v_actor,v_kind,new.following_id);
 end if;
 return new;
end;
$$;
revoke all on function public.buddy_notify_follow() from public, anon, authenticated;

create or replace function public.buddy_notify_post_like()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
 insert into public.notifications(recipient_id,actor_id,kind,entity_id)
 select p.user_id,new.user_id,'post_like',new.post_id
 from public.posts p
 where p.id=new.post_id and p.user_id<>new.user_id;
 return new;
end;
$$;
revoke all on function public.buddy_notify_post_like() from public, anon, authenticated;

create or replace function public.buddy_notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
 insert into public.notifications(recipient_id,actor_id,kind,entity_id)
 select p.user_id,new.user_id,'post_comment',new.post_id
 from public.posts p
 where p.id=new.post_id and p.user_id<>new.user_id;
 return new;
end;
$$;
revoke all on function public.buddy_notify_post_comment() from public, anon, authenticated;

do $$
begin
 if to_regclass('public.follows') is not null then
  execute 'drop trigger if exists buddy_notify_follow_insert on public.follows';
  execute 'create trigger buddy_notify_follow_insert after insert on public.follows for each row execute function public.buddy_notify_follow()';
  execute 'drop trigger if exists buddy_notify_follow_accepted on public.follows';
  execute 'create trigger buddy_notify_follow_accepted after update of status on public.follows for each row execute function public.buddy_notify_follow()';
 end if;
 if to_regclass('public.post_likes') is not null and to_regclass('public.posts') is not null then
  execute 'drop trigger if exists buddy_notify_post_like on public.post_likes';
  execute 'create trigger buddy_notify_post_like after insert on public.post_likes for each row execute function public.buddy_notify_post_like()';
 end if;
 if to_regclass('public.post_comments') is not null and to_regclass('public.posts') is not null then
  execute 'drop trigger if exists buddy_notify_post_comment on public.post_comments';
  execute 'create trigger buddy_notify_post_comment after insert on public.post_comments for each row execute function public.buddy_notify_post_comment()';
 end if;
end;
$$;
