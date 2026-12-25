-- Production-only trusted functions to implement and test:
-- 1. verify_promotion_payment(provider_reference, provider_payload)
-- 2. submit_paid_promotion(draft_id) -- only if payment status = verified
-- 3. approve_challenge_submission(submission_id, moderator_id)
-- 4. award_challenge_coins(submission_id) -- idempotent ledger entry
-- 5. transfer_buddy_coins(sender_id, recipient_id, amount) -- atomic ledger entries
-- These operations must verify roles and provider signatures server-side.

-- Invoker function: poll inserts remain subject to the caller's RLS policies.
create or replace function public.create_community_poll(
 p_community_id uuid,
 p_question text,
 p_options text[],
 p_closes_at timestamptz default null
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
 v_user_id uuid := auth.uid();
 v_poll_id uuid;
 v_option_count integer;
begin
 if v_user_id is null then
  raise exception 'Sign in to create a poll.' using errcode = '28000';
 end if;
 if nullif(btrim(p_question), '') is null or length(btrim(p_question)) > 240 then
  raise exception 'Poll question must be between 1 and 240 characters.' using errcode = '22023';
 end if;
 v_option_count := coalesce(array_length(p_options, 1), 0);
 if v_option_count < 2 or v_option_count > 6 then
  raise exception 'Polls need between 2 and 6 options.' using errcode = '22023';
 end if;
 if exists (
  select 1 from unnest(p_options) as options(option_text)
  where nullif(btrim(option_text), '') is null or length(btrim(option_text)) > 120
 ) then
  raise exception 'Each poll option must be between 1 and 120 characters.' using errcode = '22023';
 end if;
 if (
  select count(distinct lower(btrim(option_text)))
  from unnest(p_options) as options(option_text)
 ) <> v_option_count then
  raise exception 'Poll options must be unique.' using errcode = '22023';
 end if;
 if p_closes_at is not null and p_closes_at <= now() then
  raise exception 'Poll closing time must be in the future.' using errcode = '22023';
 end if;

 insert into public.community_polls (community_id, author_id, question, closes_at)
 values (p_community_id, v_user_id, btrim(p_question), p_closes_at)
 returning id into v_poll_id;

 insert into public.poll_options (poll_id, option_text)
 select v_poll_id, btrim(option_text)
 from unnest(p_options) as options(option_text);

 return v_poll_id;
end;
$$;
revoke all on function public.create_community_poll(uuid, text, text[], timestamptz) from public;
grant execute on function public.create_community_poll(uuid, text, text[], timestamptz) to authenticated;
