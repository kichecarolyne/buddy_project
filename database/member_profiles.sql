-- Buddy member profiles + follower relationships.
-- Run this migration in Supabase SQL Editor after reviewing your existing policies.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  username text not null,
  bio text not null default '',
  location text not null default '',
  avatar_url text,
  cover_url text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,30}$')
);
create unique index if not exists profiles_username_lower_unique on public.profiles(lower(username));

create table if not exists public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('pending','active')),
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_no_self_follow check (follower_id <> following_id)
);
create index if not exists follows_following_status_idx on public.follows(following_id,status);
create index if not exists follows_follower_status_idx on public.follows(follower_id,status);

create or replace function public.buddy_create_profile()
returns trigger language plpgsql security definer set search_path = public
as $$
declare candidate text;
begin
  candidate := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1), 'member'), '[^a-z0-9_]', '', 'g'));
  candidate := left(candidate, 24);
  if length(candidate) < 3 then candidate := 'member_' || left(replace(new.id::text,'-',''),8); end if;
  insert into public.profiles(id,full_name,username)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name',''),candidate)
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists buddy_auth_user_profile on auth.users;
create trigger buddy_auth_user_profile after insert on auth.users
for each row execute procedure public.buddy_create_profile();

alter table public.profiles enable row level security;
alter table public.follows enable row level security;
drop policy if exists "Profiles visible to public or approved connections" on public.profiles;
create policy "Profiles visible to public or approved connections" on public.profiles for select using (
  not is_private or id = auth.uid() or exists (
    select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = profiles.id and f.status = 'active'
  )
);
drop policy if exists "Members create own profile" on public.profiles;
create policy "Members create own profile" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "Members update own profile" on public.profiles;
create policy "Members update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "Members view relevant follows" on public.follows;
create policy "Members view relevant follows" on public.follows for select using (follower_id = auth.uid() or following_id = auth.uid() or status = 'active');
drop policy if exists "Members follow as themselves" on public.follows;
create policy "Members follow as themselves" on public.follows for insert with check (follower_id = auth.uid() and following_id <> auth.uid());
drop policy if exists "Members unfollow as themselves" on public.follows;
create policy "Members unfollow as themselves" on public.follows for delete using (follower_id = auth.uid());

-- Profile image bucket. Object paths must begin with the authenticated user's UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('buddy-profiles','buddy-profiles',true,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Members upload own profile images" on storage.objects;
create policy "Members upload own profile images" on storage.objects for insert to authenticated
with check (bucket_id='buddy-profiles' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Members update own profile images" on storage.objects;
create policy "Members update own profile images" on storage.objects for update to authenticated
using (bucket_id='buddy-profiles' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='buddy-profiles' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Profile images are publicly readable" on storage.objects;
create policy "Profile images are publicly readable" on storage.objects for select
using (bucket_id='buddy-profiles');

-- Optional trigram indexes improve member search on larger profiles tables.
create extension if not exists pg_trgm;

-- Allow the recipient of a private-profile follow request to approve it.
drop policy if exists "Profile owners approve follow requests" on public.follows;
create policy "Profile owners approve follow requests" on public.follows
for update using (following_id = auth.uid() and status = 'pending')
with check (following_id = auth.uid() and status = 'active');

create index if not exists profiles_username_search_idx on public.profiles using gin (username gin_trgm_ops);
create index if not exists profiles_full_name_search_idx on public.profiles using gin (full_name gin_trgm_ops);
