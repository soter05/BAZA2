# Project memory

## Product intent & audience

- Real-time chat application ("The Bunker") supporting text, voice messages, and circular video notes; interactions: emoji reactions (👍 ❤️ 😂 🔥 😢 👎) with toggleable pills, replies with quoted-message jump/highlight, edit ("edited" label), delete own messages, pinning with sticky banner.
- Signed-in-only messaging; all features gated behind auth.

## Brand personality & voice

- Not specified; assumed casual, modern messaging-app tone.

## Visual design & UX direction

- Header: chat title/member counter is clickable → opens members drawer; profile button (own avatar + gear icon) opens profile modal.
- Members drawer: all registered users from `profiles`, avatar or initial-letter fallback circle, green "Online" presence dot, online members sorted first.
- Profile modal: avatar upload (camera affordance on avatar) + optional username change; deliberately NO bio/description field.
- Avatars shown next to messages in chat, in members list, and in header.
- Reaction pills below bubbles toggle current user's vote; actions on hover (desktop) / tap (mobile).
- Reply flow: preview bar above input; quoted block in bubbles; clicking quote scrolls to and highlights original; edited label; delete confirmation; pinned sticky banner with jump/unpin.

## Decisions, constraints & rationale

- **Schema naming**: `messages` uses `sender_id`, `pinned`, `edited` (not `user_id`/`is_pinned`/`is_edited`).
- **Database state**: RLS policies for messages, message_reactions, and profiles all correct; realtime publication includes messages + message_reactions; presence via Supabase Realtime `channel.track(...)`.
- **Migration applied**: `profiles.avatar_url` column added plus storage policy restricting avatar uploads to the user's own folder (`avatars/{user_id}/`) in the `chat-media` bucket. Storage connection config lives in the root settings/env file — never store credentials in memory.
- **Sync-visibility pattern (key fix)**: don't rely solely on realtime events to confirm optimistic writes. After reaction toggles, reconcile by fetching authoritative reaction rows; on edit save, update local state from returned row. Server errors surfaced via alert, never silently swallowed.
- **Replica identity**: `REPLICA IDENTITY FULL` on `message_reactions` so delete events carry full rows (needed for live un-react).
- **Image compression (client-side, canvas)**: chat photos resized to max 1280px longest side → JPEG; avatars to 400px; ~0.8 quality; happens before upload. Non-image files produce a clear error.
- **Project restructured to root for deployment**: app files at root; migrations at root are source of truth (old broken `supabase/sql/` and stale duplicates removed). Build to `dist/` is the verification gate; typecheck passes.
- Dev server runs automatically; can't be started manually — live preview picks it up.

## Open questions & assumptions

- Camera/file-upload flows not exercised live — needs manual test (avatar upload, photo send, presence dots).
- Deployment publish not yet confirmed successful.
- No end-to-end live testing of reactions/replies/pinning after sync fixes.
- Sender display names for reply previews assumed handled by existing profiles schema.
- Voice/video messages reaction/reply parity unconfirmed.
- Swipe-to-reply on mobile unverified (tap may be the only path).
- Tables nearly empty; real-usage behavior untested.