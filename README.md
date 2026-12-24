# Buddy — focused social, sharing, and challenges build

This cleaned project focuses on the three product pillars requested:

1. **Connecting people** — member profiles, friend discovery/requests, communities, and messaging pages.
2. **Sharing photos, videos, and conversations** — the Supabase-backed feed supports text posts, image/video attachments, likes, comments, sharing links, reposts, and saves.
3. **Participating in challenges and earning rewards** — challenge pages, submissions, leaderboard, reward administration, and a rewards-wallet page are retained.

## What was deferred from this build

Business directories, sponsored videos, advertising campaigns, promotion analytics, promotion payments, refunds, coin purchases, coin gifting, and withdrawals have been removed from the active project package. They can be added back as a separate future phase after the core social experience is stable. Duplicate standalone pages for likes, comments, reposts, and shared posts were also removed because those actions belong in the feed. The Saved Posts page remains as a future saved-content view.

## Project layout

- `index.html` — home feed, available to guests and signed-in members.
- `create.html` — authenticated post composer.
- `friends/` — find members, friend requests, suggestions, and blocked members.
- `messages/` — message inbox, chat, and new-message screens.
- `communities/` — communities, members, discussions, announcements, polls, and settings.
- `challenges/` — challenge discovery/details, participation, submissions, achievements, and leaderboard.
- `wallet/wallet.html`, `wallet/transactions.html` — rewards balance/history screens (reward ledger backend still required).
- `admin/` — moderation and challenge/reward management screens.
- `database/` — existing SQL/schema/policy scripts; review against the live Supabase database before applying.
- `js/` and `css/` — application and shared navigation assets.

## Supabase configuration

`js/supabase.js` contains the Supabase project URL and browser-safe publishable key supplied for this project. A publishable key is expected to be present in browser code. **Never put a Supabase service-role/secret key in client-side files.**

The client enables persistent sessions, automatic token refresh, and URL session detection. Database access must be protected by Row Level Security policies.

Password recovery redirects to `/reset-password.html`. Add the local preview URL and deployed URL for that page to the Supabase Auth **Redirect URLs** allow list.

## Feed media setup

The home feed loads the same posts for guests and signed-in members. Run `database/public-posts.sql` in Supabase SQL Editor to grant anonymous read access to feed posts. This makes post text and media URLs publicly readable; creating and interacting with posts still requires sign-in.

The feed accepts images and MP4, WebM, or OGG videos up to 50 MB. Create a Supabase Storage bucket named `buddy-media`. The current feed uses public URLs, so this bucket must be public for the current implementation. Do not store private/sensitive media there. Before supporting private posts, move to a private bucket and signed URLs. Storage policies should restrict uploads to each authenticated user's own `{user_id}/` folder.

## Important implementation status — read before launch

This package is a **focused project cleanup, not a claim that every retained feature is production-complete**.

- Feed posting, media upload, and feed actions have client-side Supabase integration; they depend on the matching database tables, Storage bucket, and RLS policies.
- Authentication helpers and guest feed access are present; test sign-up, verification, sign-in, refresh, and sign-out against the live project.
- The community creation, discussion create/edit, poll creation, and private challenge-submission forms now use Supabase. Apply the reviewed schema, policies, and poll function described in `database/README.md`; create the private challenge-media bucket before accepting uploads.
- Friends, messages, discussion comments/polls browsing and voting, challenge discovery/review, and wallet JavaScript modules still need their remaining live workflows implemented. Community discovery, public join/leave, member lists, recent discussions, and owner settings are connected to Supabase. Notifications support follow and feed activity, unread counts, mark-read, and removal after applying `database/notifications.sql`.
- Challenge rewards must be granted by a trusted database function or server-side function with an auditable ledger. Never update reward balances directly from browser JavaScript.
- Admin pages are only interfaces. Enforce admin roles and every privileged action in database policies/server-side code.
- Public feed visibility, media access, and member privacy must be reviewed before launch.

## Suggested next build order

1. Verify Supabase authentication and feed posting end-to-end.
2. Implement profiles, member search, friend requests, and blocking with RLS.
3. Implement private conversations and realtime messaging.
4. Finish discussion replies/moderation and community poll browsing/voting.
5. Implement challenge submissions, review, and leaderboard calculations.
6. Implement a secure rewards ledger and wallet history using trusted server-side/database functions.
7. Complete moderation, reporting, privacy controls, backups, and mobile testing.

## Local preview

Use a local web server or your hosting preview rather than opening pages as `file://`, because Supabase auth redirects, storage requests, and root-relative routes expect a web origin. Set the Supabase Auth Site URL and allowed redirect URLs to match your deployed domain.

## Member profile and discovery improvements in this build

- Member profiles now show profile strength to the signed-in owner, join date, profile cover/avatar, follower counts, and Posts/Photos/Videos filters. Followers and Following counts open paginated lists for the selected profile.
- Private profiles hide their posts and connection lists from visitors who have not been approved. A follow request is marked pending; the profile owner approval policy is included in `database/member_profiles.sql`.
- Explore now includes live member search by full name or username and links to member profiles.
- Profile image uploads are limited to image files up to 5 MB and use the `buddy-profiles` bucket.

## Remaining work before production

This update does not turn every retained screen into a production service. Live messaging/realtime indicators, notification delivery beyond the database activity triggers, challenge lifecycle and reward ledger, admin moderation workflows, report/block enforcement, full privacy controls, and end-to-end tests still need dedicated backend work. In particular, do not issue rewards from client-side code; use trusted database functions or Supabase Edge Functions. Review all RLS policies and test with separate member accounts before launch.
