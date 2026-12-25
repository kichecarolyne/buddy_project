-- Buddy starter schema. Review existing tables before applying.
create extension if not exists pgcrypto;

create table if not exists public.communities (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 description text,
 privacy text not null default 'public' check (privacy in ('public','private')),
 owner_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);

create table if not exists public.community_members (
 community_id uuid not null references public.communities(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check (role in ('owner','admin','moderator','member')),
 status text not null default 'active' check (status in ('pending','active','removed')),
 created_at timestamptz not null default now(),
 primary key (community_id,user_id)
);

create or replace function public.buddy_add_community_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
 insert into public.community_members (community_id,user_id,role,status)
 values (new.id,new.owner_id,'owner','active')
 on conflict (community_id,user_id) do update set role='owner',status='active';
 return new;
end;
$$;
drop trigger if exists buddy_community_owner_membership on public.communities;
create trigger buddy_community_owner_membership
 after insert on public.communities
 for each row execute function public.buddy_add_community_owner();

insert into public.community_members (community_id,user_id,role,status)
select id,owner_id,'owner','active' from public.communities
on conflict (community_id,user_id) do update set role='owner',status='active';

create or replace function public.buddy_can_view_community(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
 select exists (
  select 1
  from public.communities c
  where c.id=p_community_id
   and (
    c.privacy='public'
    or c.owner_id=(select auth.uid())
    or exists (
     select 1 from public.community_members cm
     where cm.community_id=c.id
      and cm.user_id=(select auth.uid())
      and cm.status='active'
    )
   )
 );
$$;
revoke all on function public.buddy_can_view_community(uuid) from public;
grant execute on function public.buddy_can_view_community(uuid) to authenticated;

create table if not exists public.discussions (
 id uuid primary key default gen_random_uuid(),
 community_id uuid not null references public.communities(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 body text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.discussion_comments (
 id uuid primary key default gen_random_uuid(),
 discussion_id uuid not null references public.discussions(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 parent_comment_id uuid references public.discussion_comments(id) on delete cascade,
 body text not null,
 created_at timestamptz not null default now()
);

create table if not exists public.discussion_likes (
 discussion_id uuid not null references public.discussions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(discussion_id,user_id)
);

create table if not exists public.community_polls (
 id uuid primary key default gen_random_uuid(),
 community_id uuid not null references public.communities(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 question text not null,
 closes_at timestamptz,
 created_at timestamptz not null default now()
);

create table if not exists public.poll_options (
 id uuid primary key default gen_random_uuid(),
 poll_id uuid not null references public.community_polls(id) on delete cascade,
 option_text text not null
);

create table if not exists public.poll_votes (
 poll_id uuid not null references public.community_polls(id) on delete cascade,
 option_id uuid not null references public.poll_options(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(poll_id,user_id)
);

create table if not exists public.challenges (
 id uuid primary key default gen_random_uuid(),
 created_by uuid references auth.users(id) on delete set null,
 title text not null,
 description text,
 starts_at timestamptz,
 ends_at timestamptz,
 reward_coins bigint not null default 0 check(reward_coins >= 0),
 proposed_reward_coins bigint not null default 0 check(proposed_reward_coins >= 0),
 status text not null default 'draft' check(status in ('draft','active','closed'))
);
alter table public.challenges
 add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.challenges
 add column if not exists proposed_reward_coins bigint not null default 0 check(proposed_reward_coins >= 0);

create table if not exists public.challenge_participants (
 challenge_id uuid not null references public.challenges(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 primary key (challenge_id,user_id)
);

create table if not exists public.challenge_submissions (
 id uuid primary key default gen_random_uuid(),
 challenge_id uuid not null references public.challenges(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 storage_path text,
 caption text,
 review_status text not null default 'pending' check(review_status in ('pending','approved','rejected')),
 publish_consent boolean not null default false,
 visibility text not null default 'public' check(visibility in ('public','friends','private')),
 created_at timestamptz not null default now()
);

create table if not exists public.promotion_packages (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 price_minor bigint not null check(price_minor > 0),
 currency text not null default 'KES',
 duration_days integer not null check(duration_days > 0),
 active boolean not null default true
);

create table if not exists public.promotion_drafts (
 id uuid primary key default gen_random_uuid(),
 business_owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 description text not null,
 package_id uuid references public.promotion_packages(id),
 media_path text,
 created_at timestamptz not null default now()
);

create table if not exists public.promotion_payments (
 id uuid primary key default gen_random_uuid(),
 draft_id uuid not null references public.promotion_drafts(id) on delete cascade,
 payer_id uuid not null references auth.users(id) on delete cascade,
 provider text not null,
 provider_reference text unique,
 amount_minor bigint not null check(amount_minor > 0),
 currency text not null default 'KES',
 status text not null default 'pending' check(status in ('pending','verified','failed','refunded')),
 verified_at timestamptz,
 created_at timestamptz not null default now()
);

create table if not exists public.business_promotions (
 id uuid primary key default gen_random_uuid(),
 draft_id uuid not null unique references public.promotion_drafts(id) on delete cascade,
 payment_id uuid not null unique references public.promotion_payments(id),
 review_status text not null default 'pending' check(review_status in ('pending','approved','rejected')),
 campaign_status text not null default 'scheduled' check(campaign_status in ('scheduled','active','expired','paused')),
 starts_at timestamptz,
 ends_at timestamptz,
 created_at timestamptz not null default now()
);

create table if not exists public.buddy_coin_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 amount bigint not null check(amount <> 0),
 entry_type text not null,
 reference_id uuid,
 created_at timestamptz not null default now()
);

create index if not exists discussions_community_created_idx on public.discussions(community_id,created_at desc);
create index if not exists challenge_participants_user_idx on public.challenge_participants(user_id,joined_at desc);
create index if not exists challenge_submissions_user_idx on public.challenge_submissions(user_id,created_at desc);
create index if not exists challenge_submissions_public_approved_idx
 on public.challenge_submissions(challenge_id,created_at desc)
 where review_status='approved' and publish_consent=true and visibility='public';
