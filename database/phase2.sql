-- Buddy phase 2: feed interactions. Run after checking the existing posts table.
-- This script does not recreate public.posts.
create extension if not exists pgcrypto;
create table if not exists public.post_likes (
 post_id uuid not null references public.posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(post_id,user_id)
);
create table if not exists public.post_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(trim(body)) between 1 and 1000),
 created_at timestamptz not null default now()
);
create table if not exists public.post_reposts (
 post_id uuid not null references public.posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(post_id,user_id)
);
create table if not exists public.post_saves (
 post_id uuid not null references public.posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(post_id,user_id)
);
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reposts enable row level security;
alter table public.post_saves enable row level security;
drop policy if exists "likes visible to signed-in users" on public.post_likes;
create policy "likes visible to signed-in users" on public.post_likes for select to authenticated using (true);
drop policy if exists "members like as themselves" on public.post_likes;
create policy "members like as themselves" on public.post_likes for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "members remove own likes" on public.post_likes;
create policy "members remove own likes" on public.post_likes for delete to authenticated using (auth.uid()=user_id);
drop policy if exists "comments visible to signed-in users" on public.post_comments;
create policy "comments visible to signed-in users" on public.post_comments for select to authenticated using (true);
drop policy if exists "members comment as themselves" on public.post_comments;
create policy "members comment as themselves" on public.post_comments for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "members edit own comments" on public.post_comments;
create policy "members edit own comments" on public.post_comments for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists "members delete own comments" on public.post_comments;
create policy "members delete own comments" on public.post_comments for delete to authenticated using (auth.uid()=user_id);
drop policy if exists "reposts visible to signed-in users" on public.post_reposts;
create policy "reposts visible to signed-in users" on public.post_reposts for select to authenticated using (true);
drop policy if exists "members repost as themselves" on public.post_reposts;
create policy "members repost as themselves" on public.post_reposts for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "members remove own reposts" on public.post_reposts;
create policy "members remove own reposts" on public.post_reposts for delete to authenticated using (auth.uid()=user_id);
drop policy if exists "members view own saves" on public.post_saves;
create policy "members view own saves" on public.post_saves for select to authenticated using (auth.uid()=user_id);
drop policy if exists "members save as themselves" on public.post_saves;
create policy "members save as themselves" on public.post_saves for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "members remove own saves" on public.post_saves;
create policy "members remove own saves" on public.post_saves for delete to authenticated using (auth.uid()=user_id);
-- Create this bucket in Supabase Storage UI as a PUBLIC bucket named buddy-media.
-- Public media URLs are suitable only for public posts. Private media needs signed URLs and private policies.
