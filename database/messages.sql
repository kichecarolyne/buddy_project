-- Run after member_profiles.sql, which creates public.follows and public.profiles.
create extension if not exists pgcrypto;

create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 body text not null check (length(btrim(body)) between 1 and 4000),
 created_at timestamptz not null default now(),
 read_at timestamptz,
 edited_at timestamptz,
 deleted_at timestamptz,
 constraint messages_no_self_send check (sender_id <> recipient_id)
);
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;

create index if not exists messages_sender_created_idx
 on public.messages(sender_id,recipient_id,created_at desc);
create index if not exists messages_recipient_created_idx
 on public.messages(recipient_id,sender_id,created_at desc);
create index if not exists messages_unread_recipient_idx
 on public.messages(recipient_id,created_at desc)
 where read_at is null;

alter table public.messages enable row level security;
drop policy if exists "Members read their own messages" on public.messages;
create policy "Members read their own messages" on public.messages
 for select to authenticated using (
  sender_id=auth.uid() or recipient_id=auth.uid()
 );

drop policy if exists "Members message accepted connections" on public.messages;
create policy "Members message accepted connections" on public.messages
 for insert to authenticated with check (
  sender_id=auth.uid()
  and recipient_id<>auth.uid()
  and exists (
   select 1
   from public.follows f
   where f.status='active'
    and (
     (f.follower_id=auth.uid() and f.following_id=messages.recipient_id)
     or (f.following_id=auth.uid() and f.follower_id=messages.recipient_id)
    )
  )
 );

drop policy if exists "Recipients mark messages read" on public.messages;
create policy "Recipients mark messages read" on public.messages
 for update to authenticated using (recipient_id=auth.uid())
 with check (recipient_id=auth.uid());

drop policy if exists "Senders edit own messages" on public.messages;
create policy "Senders edit own messages" on public.messages
 for update to authenticated using (sender_id=auth.uid() and deleted_at is null)
 with check (sender_id=auth.uid() and deleted_at is null);

create or replace function public.buddy_message_edit_timestamp()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
 if old.sender_id=(select auth.uid()) then
  if old.deleted_at is not null
   or new.sender_id is distinct from old.sender_id
   or new.recipient_id is distinct from old.recipient_id
   or new.created_at is distinct from old.created_at
   or new.read_at is distinct from old.read_at
   or new.edited_at is distinct from old.edited_at then
   raise exception 'Only the message text can be edited.';
  end if;
  if new.deleted_at is distinct from old.deleted_at then
   if new.deleted_at is null or new.body<>'This message was deleted' then
    raise exception 'Invalid message deletion.';
   end if;
  elsif new.body is distinct from old.body then
   new.edited_at=now();
  end if;
 elsif old.recipient_id=(select auth.uid()) then
  if new.sender_id is distinct from old.sender_id
   or new.recipient_id is distinct from old.recipient_id
   or new.body is distinct from old.body
   or new.created_at is distinct from old.created_at
   or new.edited_at is distinct from old.edited_at
   or new.deleted_at is distinct from old.deleted_at
   or old.read_at is not null
   or new.read_at is null then
   raise exception 'Recipients can only mark an unread message as read.';
  end if;
 else
  raise exception 'You cannot update this message.';
 end if;
 return new;
end;
$$;
drop trigger if exists buddy_message_edit_timestamp on public.messages;
create trigger buddy_message_edit_timestamp
 before update on public.messages
 for each row execute function public.buddy_message_edit_timestamp();

create or replace function public.buddy_delete_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
 update public.messages
 set body='This message was deleted', deleted_at=now()
 where id=p_message_id
  and sender_id=(select auth.uid())
  and deleted_at is null;
 if not found then
  raise exception 'Message could not be deleted.' using errcode='42501';
 end if;
end;
$$;

revoke all on function public.buddy_message_edit_timestamp() from public, anon, authenticated;
revoke all on function public.buddy_delete_message(uuid) from public, anon, authenticated;
grant execute on function public.buddy_delete_message(uuid) to authenticated;

revoke all on table public.messages from public, anon, authenticated;
grant select on table public.messages to authenticated;
grant insert (sender_id,recipient_id,body) on table public.messages to authenticated;
grant update (read_at,body) on table public.messages to authenticated;

notify pgrst, 'reload schema';
