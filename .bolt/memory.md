# Project memory

## Product intent & audience

- Private messenger ("The Bunker") for a small friend group: main group chat plus 1-on-1 direct messages, both supporting text, compressed photos, videos, voice notes, circular video notes, reactions (👍 ❤️ 😂 🔥 😢 👎), replies, edit, delete, pinning. Signed-in users only.
- All four feature sets implemented and verified: group media gallery, editable realtime-synced group name, DMs, notifications + PWA.

## Brand personality & voice

- Assumed casual, modern messaging-app tone.

## Visual design & UX direction

- Header: clickable chat title/member counter opens group info drawer; pencil icon next to title opens inline rename input; profile button (avatar + gear) opens profile modal; bell icon handles notifications (permission request → chime mute toggle once granted; hidden when permission blocked).
- Group info drawer: two tabs — "Members" and "Media". Media tab shows a three-column grid (newest first) of all group images/videos, each labeled with sender; tapping opens a full-screen viewer with video player, sender name, date; close via X or Escape. Drawer title reflects the live group name.
- DM navigation: back button in header when inside a private thread; tapping a member (in drawer or via sender avatar in chat) offers "Message" to open a DM. Unread badges on members icon and tab title.
- Members tab: all registered users from `profiles`, avatar or initial-letter fallback circle, green presence dot, online members sorted first. No bio field in profile modal, by design.
- Reaction pills toggle own vote; hover (desktop) / tap (mobile) for actions; reply preview bar above input; quoted block jumps to and highlights original; delete confirmation; pinned sticky banner with jump/unpin.

## Decisions, constraints & rationale

- **Schema**: `messages` uses `sender_id`, `pinned`, `edited`. `dm_with` column supports 1-on-1 threads. `message_reactions` has `REPLICA IDENTITY FULL` so delete events carry full rows for live un-react. Group name lives in a group-settings table (single-row, RLS-locked, Realtime-synced); six migrations total applied.
- **Database posture (verified)**: RLS on every table; DM policies restrict private threads to the two participants; realtime publication includes messages + message_reactions + group settings; presence via Supabase Realtime `channel.track(...)`. Avatar storage restricted to `avatars/{user_id}/` in `chat-media` bucket.
- **Security fix**: revoked leftover TRUNCATE (which bypasses RLS), plus unused REFERENCES/TRIGGER, grants on `messages` from `authenticated`.
- **Sync-visibility pattern**: after optimistic writes (reaction toggle, edit, rename), reconcile against fetched authoritative rows; surface server errors via alert.
- **Client-side compression (canvas)**: photos max 1280px → JPEG, avatars 400px, ~0.8 quality, before upload.
- **Notifications**: `Notification.requestPermission()`; native notification with sender name + preview when `document.hidden` (group or DM); subtle chime with mute/unmute; unread count in page title. Mute side effect kept out of state updater (bug fixed).
- **PWA**: valid `manifest.json`, icons, `apple-mobile-web-app-capable` meta tags for home-screen install.
- **Project layout**: app files at root; migrations at root are source of truth; build to `dist/` is the verification gate; typecheck passes. Dev server starts automatically via preview — never manually; it reads `.env` only at startup, so config edits require a restart (a "Missing Supabase configuration" browser error can be stale session state). Credentials live only in env file, never in memory. Guard against invalid HTML nesting (e.g., form inside button) and leftover hardcoded values when refactoring headers.

## Open questions & assumptions

- Manual testing still needed: rename propagation across tabs, gallery grid/full-screen viewer, avatar upload, photo send, presence dots, DM flows, notification behavior on real phones, home-screen install.
- Voice/video messages reaction/reply parity in DMs unconfirmed; swipe-to-reply on mobile unverified (tap may be the only path).
- Tables nearly empty; real-usage behavior untested.
- Sender display names for reply previews assumed handled by existing profiles schema.