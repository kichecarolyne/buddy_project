-- Allow signed-out visitors to read public feed post fields.
-- Post creation and interactions remain restricted by their existing policies.
grant usage on schema public to anon, authenticated;
grant select (id, user_id, content, media_url, media_type, created_at)
  on public.posts to anon, authenticated;

drop policy if exists "Anyone can view feed posts" on public.posts;
create policy "Anyone can view feed posts"
  on public.posts
  for select
  to anon, authenticated
  using (true);
