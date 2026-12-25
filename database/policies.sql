-- Starter RLS policies. Review carefully before applying to an existing project.
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.discussions enable row level security;
alter table public.discussion_comments enable row level security;
alter table public.discussion_likes enable row level security;
alter table public.community_polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.challenge_submissions enable row level security;
alter table public.promotion_drafts enable row level security;
alter table public.promotion_payments enable row level security;
alter table public.business_promotions enable row level security;
alter table public.buddy_coin_ledger enable row level security;

-- Private communities are visible only to their owner and active members.
drop policy if exists "Authenticated can view public communities" on public.communities;
drop policy if exists "Members can view their private communities" on public.communities;
drop policy if exists "Members can view accessible communities" on public.communities;
create policy "Members can view accessible communities" on public.communities
 for select to authenticated using (public.buddy_can_view_community(id));

drop policy if exists "Members can create communities" on public.communities;
create policy "Members can create communities" on public.communities
 for insert to authenticated with check (owner_id=auth.uid());

drop policy if exists "Owners can update communities" on public.communities;
create policy "Owners can update communities" on public.communities
 for update to authenticated using (owner_id=auth.uid()) with check (owner_id=auth.uid());

drop policy if exists "Members can view their memberships" on public.community_members;
create policy "Members can view their memberships" on public.community_members
 for select to authenticated using (user_id=auth.uid());

drop policy if exists "Members can view rosters in accessible communities" on public.community_members;
create policy "Members can view rosters in accessible communities" on public.community_members
 for select to authenticated using (
  public.buddy_can_view_community(community_id)
 );

drop policy if exists "Members can join as themselves" on public.community_members;
create policy "Members can join as themselves" on public.community_members
 for insert to authenticated with check (
  user_id=auth.uid() and role='member' and status='active'
  and exists (
   select 1 from public.communities c
   where c.id=community_members.community_id and c.privacy='public'
  )
 );

drop policy if exists "Members can leave communities" on public.community_members;
create policy "Members can leave communities" on public.community_members
  for delete to authenticated using (user_id=auth.uid() and role='member');

drop policy if exists "Members can read visible discussions" on public.discussions;
create policy "Members can read visible discussions" on public.discussions
 for select to authenticated using (
  exists (
   select 1 from public.communities c
   where c.id=discussions.community_id
    and (c.privacy='public' or c.owner_id=auth.uid() or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id and cm.user_id=auth.uid() and cm.status='active'
    ))
  )
 );
drop policy if exists "Authors can create discussions" on public.discussions;
create policy "Authors can create discussions" on public.discussions
 for insert to authenticated with check (
  author_id=auth.uid() and exists (
   select 1 from public.communities c
   where c.id=discussions.community_id
    and (c.privacy='public' or c.owner_id=auth.uid() or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id and cm.user_id=auth.uid() and cm.status='active'
    ))
  )
 );
drop policy if exists "Authors can update discussions" on public.discussions;
create policy "Authors can update discussions" on public.discussions
 for update to authenticated using (author_id=auth.uid()) with check (
  author_id=auth.uid() and exists (
   select 1 from public.communities c
   where c.id=discussions.community_id
    and (c.privacy='public' or c.owner_id=auth.uid() or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id and cm.user_id=auth.uid() and cm.status='active'
    ))
  )
 );
drop policy if exists "Authors can delete discussions" on public.discussions;
create policy "Authors can delete discussions" on public.discussions
 for delete to authenticated using (author_id=auth.uid());

drop policy if exists "Authenticated can comment" on public.discussion_comments;
create policy "Authenticated can comment" on public.discussion_comments
 for insert to authenticated with check (author_id=auth.uid());
drop policy if exists "Authenticated can read comments" on public.discussion_comments;
create policy "Authenticated can read comments" on public.discussion_comments
 for select to authenticated using (true);

drop policy if exists "Members can like discussions" on public.discussion_likes;
create policy "Members can like discussions" on public.discussion_likes
 for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

drop policy if exists "Members can read visible polls" on public.community_polls;
create policy "Members can read visible polls" on public.community_polls
 for select to authenticated using (
  exists (
   select 1 from public.communities c
   where c.id=community_polls.community_id
    and (c.privacy='public' or c.owner_id=auth.uid() or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id and cm.user_id=auth.uid() and cm.status='active'
    ))
  )
 );
drop policy if exists "Members can create polls in visible communities" on public.community_polls;
create policy "Members can create polls in visible communities" on public.community_polls
 for insert to authenticated with check (
  author_id=auth.uid() and exists (
   select 1 from public.communities c
   where c.id=community_polls.community_id
    and (c.privacy='public' or c.owner_id=auth.uid() or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id and cm.user_id=auth.uid() and cm.status='active'
    ))
  )
 );
drop policy if exists "Members can read options for visible polls" on public.poll_options;
create policy "Members can read options for visible polls" on public.poll_options
 for select to authenticated using (
  exists (select 1 from public.community_polls p where p.id=poll_options.poll_id)
 );
drop policy if exists "Authors can add options to own polls" on public.poll_options;
create policy "Authors can add options to own polls" on public.poll_options
 for insert to authenticated with check (
  exists (
   select 1 from public.community_polls p
   where p.id=poll_options.poll_id and p.author_id=auth.uid()
  )
 );

drop policy if exists "Members can view active challenges" on public.challenges;
create policy "Members can view active challenges" on public.challenges
 for select to authenticated using (
  status in ('active','closed') or created_by=auth.uid()
 );
drop policy if exists "Members can create challenge drafts" on public.challenges;
create policy "Members can create challenge drafts" on public.challenges
 for insert to authenticated with check (
  created_by=auth.uid() and status='draft' and reward_coins=0 and proposed_reward_coins>=0
 );
drop policy if exists "Creators can edit their own challenge drafts" on public.challenges;
create policy "Creators can edit their own challenge drafts" on public.challenges
 for update to authenticated
 using (created_by=auth.uid() and status='draft')
 with check (
  created_by=auth.uid() and status='draft'
  and reward_coins=0 and proposed_reward_coins>=0
 );
drop policy if exists "Creators can delete their own challenge drafts" on public.challenges;
create policy "Creators can delete their own challenge drafts" on public.challenges
 for delete to authenticated using (created_by=auth.uid() and status='draft');
grant update (title,description,starts_at,ends_at,proposed_reward_coins)
 on public.challenges to authenticated;
grant delete on public.challenges to authenticated;

drop policy if exists "Members can view own challenge participation" on public.challenge_participants;
create policy "Members can view own challenge participation" on public.challenge_participants
 for select to authenticated using (user_id=auth.uid());
drop policy if exists "Members can join active challenges" on public.challenge_participants;
create policy "Members can join active challenges" on public.challenge_participants
 for insert to authenticated with check (
  user_id=auth.uid() and exists (
   select 1 from public.challenges c
   where c.id=challenge_participants.challenge_id
    and c.status='active'
    and (c.starts_at is null or c.starts_at<=now())
    and (c.ends_at is null or c.ends_at>now())
  )
 );

drop policy if exists "Owners can manage drafts" on public.promotion_drafts;
create policy "Owners can manage drafts" on public.promotion_drafts
 for all to authenticated using (business_owner_id=auth.uid()) with check (business_owner_id=auth.uid());

drop policy if exists "Owners can view own payments" on public.promotion_payments;
create policy "Owners can view own payments" on public.promotion_payments
 for select to authenticated using (payer_id=auth.uid());

-- Payment verification and insertion into business_promotions must be done by trusted backend.
-- Do not allow clients to mark payments verified or approve campaigns.
drop policy if exists "Owners can view own submissions" on public.challenge_submissions;
create policy "Owners can view own submissions" on public.challenge_submissions
 for select to authenticated using (user_id=auth.uid());
drop policy if exists "Members can view consented approved submissions" on public.challenge_submissions;
create policy "Members can view consented approved submissions" on public.challenge_submissions
 for select to authenticated using (
  review_status='approved' and publish_consent=true and visibility='public'
 );
drop policy if exists "Owners can submit own challenge" on public.challenge_submissions;
create policy "Owners can submit own challenge" on public.challenge_submissions
 for insert to authenticated with check (
  user_id=auth.uid()
  and review_status='pending'
  and publish_consent=false
  and visibility='private'
  and exists (
   select 1 from public.challenges c
   where c.id=challenge_submissions.challenge_id
    and c.status='active'
    and (c.starts_at is null or c.starts_at<=now())
    and (c.ends_at is null or c.ends_at>now())
  )
  and exists (
   select 1 from public.challenge_participants cp
   where cp.challenge_id=challenge_submissions.challenge_id
    and cp.user_id=auth.uid()
  )
 );

drop policy if exists "Members can upload own challenge media" on storage.objects;
create policy "Members can upload own challenge media" on storage.objects
 for insert to authenticated with check (
  bucket_id='buddy-challenge-submissions'
  and (storage.foldername(name))[1]=auth.uid()::text
 );
drop policy if exists "Members can view own challenge media" on storage.objects;
create policy "Members can view own challenge media" on storage.objects
 for select to authenticated using (
  bucket_id='buddy-challenge-submissions'
  and (storage.foldername(name))[1]=auth.uid()::text
 );
drop policy if exists "Members can delete own challenge media" on storage.objects;
create policy "Members can delete own challenge media" on storage.objects
 for delete to authenticated using (
  bucket_id='buddy-challenge-submissions'
  and (storage.foldername(name))[1]=auth.uid()::text
 );
