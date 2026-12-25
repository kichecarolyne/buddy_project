# Supabase database setup — read before running SQL

Your Buddy project already has a `public.posts` table according to the previous setup. Do NOT blindly recreate or replace it.

1. In Supabase Table Editor, inspect existing tables and columns.
2. Keep the existing `posts` table and its existing RLS policies.
3. Run `schema.sql` only after checking for table-name conflicts. It uses `CREATE TABLE IF NOT EXISTS`, but that does not reconcile mismatched existing columns. It also adds owner memberships for existing communities.
4. Run `policies.sql` only after reviewing the policies and ensuring your existing auth model matches. Community discovery and membership controls use the `buddy_can_view_community` helper defined in `schema.sql`.
5. Storage bucket and policy setup is outlined in `storage.sql`.
6. Payment confirmations, wallet ledger operations, admin approvals and M-Pesa callbacks must be implemented in trusted Edge Functions/server code. Do not put secrets in browser JS.

The SQL is a starter schema, not a complete audited production financial system.

## Community and challenge forms
Community discovery, membership, details, member rosters and owner settings use the tables in `schema.sql`. The community, discussion, poll, and challenge flows also use these tables. Apply and review `policies.sql` after `schema.sql` before using them. Poll creation calls the RLS-governed `create_community_poll` function in `functions.sql`; apply that function before enabling poll creation.

Create a **private** Storage bucket named `buddy-challenge-submissions`, set its upload size limit to 50 MB, and allow only JPG, PNG, GIF, WebP, MP4, WebM, and OGG media before accepting challenge uploads. The policies in `policies.sql` restrict files to each authenticated user's folder. Challenge submissions are stored as private and pending review; do not make this bucket public.

Challenges can be discovered, joined, and submitted to by logged-in members. After `schema.sql` has created `challenges` and `challenge_submissions`, run `challenges.sql` to create the enrollment table and its access policies; it also adds the proposed reward column and requests a PostgREST schema-cache reload. The `challenge_participants` table tracks enrollment. Challenge cards and participation screens show the configured Buddy-coin reward; member-created drafts can only suggest an amount, which remains pending review. Members can see their own submission status; only approved entries with explicit public-sharing consent appear on the leaderboard. Review and coin awards must be performed by a trusted admin/backend workflow; the browser never approves submissions or credits rewards. When applying this to an existing database, inspect the current challenge tables and policies first because `CREATE TABLE IF NOT EXISTS` does not reconcile existing columns or remove older permissive policies.

Challenge creators can edit or delete only their own drafts from **My Challenges**. Reapply the challenge section of `policies.sql` to Supabase to enable the corresponding owner-only update and delete policies; drafts cannot be published or assigned approved rewards by their creators.

## Notifications
After applying `schema.sql`, `member_profiles.sql`, and `phase2.sql`, run `notifications.sql`. It creates a recipient-private notification table and triggers for follow requests/follows, post likes, post comments, and accepted follow requests. The page supports all/unread filtering, accepting follow requests, marking one or all as read, and removing notifications. The navigation badge refreshes when a page loads.

## Member profiles and followers
Run `member_profiles.sql` in Supabase SQL Editor to add member profiles, usernames, profile privacy, follower relationships, automatic profile creation on signup, and the `buddy-profiles` image bucket. This migration is separate from the starter schema. Review existing RLS policies before applying it. Existing users are not automatically backfilled by the auth trigger; after migration, create their `profiles` rows from the Supabase Auth user list or use a trusted one-time migration. A username must be unique and 3–30 characters (letters, numbers, underscores).

## Direct messages
After `member_profiles.sql` creates `profiles` and `follows`, run `messages.sql` in Supabase SQL Editor. The inbox groups private one-to-one conversations, the chat page sends and receives messages and marks incoming messages as read, and new conversations can be started with active (accepted) connections. Members can edit their own sent messages and delete them for everyone; deleted messages remain as a placeholder. RLS restricts messages to their sender and recipient and only permits sending to an active connection. The browser polls for new messages; realtime setup is not required.
