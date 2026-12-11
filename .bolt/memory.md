# Project memory

## Product intent & audience

- Private messenger ("The Bunker") for a small friend group: main group chat plus 1-on-1 direct messages, both supporting text, compressed photos, videos, voice notes, circular video notes, reactions (👍 ❤️ 😂 🔥 😢 👎), replies, edit, delete, pinning. Signed-in users only.
- All feature sets implemented and verified: group media gallery, editable realtime-synced group name, DMs, notifications + PWA, read receipts, typing indicators.

## Brand personality & voice

- Casual, modern messaging-app tone. Icon/branding: dark circle emblem ("bunker" mark) used for PWA icons.

## Visual design & UX direction

- Header: clickable chat title/member counter opens group info drawer; pencil icon opens inline rename input; profile button (avatar + gear) opens profile modal; bell icon handles notifications (permission request → chime mute toggle once granted; hidden when permission blocked).
- Group info drawer: "Members" and "Media" tabs. Media tab is a three-column grid (newest first) labeled with sender; tapping opens a full-screen viewer (video player, sender, date; close via X or Escape). Drawer title reflects live group name.
- DM navigation: back button in header inside private threads; tapping a member (drawer or sender avatar) offers "Message" to open a DM. Unread badges on members icon and tab title.
- Members tab: all registered users from `profiles`, avatar or initial-letter fallback circle, green presence dot, online members sorted first. No bio field in profile modal, by design.
- Reaction pills toggle own vote; hover/tap for actions; reply preview bar above input; quoted block jumps to and highlights original; delete confirmation; pinned sticky banner with jump/unpin.
- Read receipts: sender's own bubbles show a subtle gray single ✓ next to the timestamp, flipping to double emerald ✓✓ once another participant reads; updates live.
- Typing indicator: header subtitle temporarily replaced by animated three-dot text ("X is typing...", "X and Y are typing...", or "Several people are typing..." in group), then restores member count/status.

## Decisions, constraints & rationale

- **Schema**: `messages` uses `sender_id`, `pinned`, `edited`, `read_by uuid[] default '{}'`; `dm_with` supports 1-on-1 threads. `message_reactions` has `REPLICA IDENTITY FULL` so delete events carry full rows for live un-react. Group name in a single-row RLS-locked group-settings table, Realtime-synced.
- **Read receipts**: implemented via a locked-down DB function (participants only) rather than broad UPDATE grants — prevents faking receipts on others' private messages. Mark-as-read triggers when opening a chat and when new messages arrive while visible (`!document.hidden`); realtime UPDATE events propagate receipt changes. Broadcast/marking logic lives in `ChatRoom` per thread.
- **Typing indicator**: Supabase Realtime broadcast (`event: 'typing'`) per room, throttled to ~1.5s while typing, cleared after 3s inactivity or on send.
- **Database posture (verified)**: RLS on every table; DM policies restrict threads to the two participants; realtime publication includes messages + message_reactions + group settings; presence via Supabase Realtime `channel.track(...)`. Avatar storage restricted to `avatars/{user_id}/` in `chat-media` bucket. Leftover TRUNCATE/REFERENCES/TRIGGER grants on `messages` revoked (TRUNCATE bypasses RLS).
- **Sync-visibility pattern**: after optimistic writes (reaction toggle, edit, rename), reconcile against fetched authoritative rows; surface server errors via alert.
- **Client-side compression (canvas)**: photos max 1280px → JPEG, avatars 400px, ~0.8 quality, before upload.
- **Notifications**: permission request; native notification with sender + preview when `document.hidden`; chime with mute toggle; unread count in page title. Mute side effect kept out of state updater (bug fixed).
- **PWA**: valid `manifest.json` + `apple-mobile-web-app-capable` metas. PWABuilder packaging failure ("Unrecognised filter type - 33" in pngjs) fixed by regenerating `public/icon-192.png` / `icon-512.png` as clean 8-bit RGBA PNGs via a `.cjs` Node script (project uses ES modules — scripts needing `require` go in `.cjs` files). Manifest `icons` points exclusively to these two PNGs; favicon/apple-touch-icon too. Two manifest files exist (kept URL-compatible).
- **Project layout**: app files at root; root migrations are source of truth; production build to `dist/` is the verification gate; typecheck passes. Dev server starts automatically via preview — never manually; reads `.env` only at startup, so config edits require a restart (a "Missing Supabase configuration" browser error can be stale session state — fixed by reloading preview). Credentials live only in env file, never in memory. Guard against invalid HTML nesting and leftover hardcoded values when refactoring headers.

## Open questions & assumptions

- Read receipts and typing indicator implemented but untested in real two-browser/multi-account scenarios; needs manual verification (checkmarks flipping live, typing text appearing in the other client).
- Manual testing still pending: rename propagation across tabs, gallery grid/viewer, avatar upload, photo send, presence dots, DM flows, notification behavior on real phones, home-screen install, PWABuilder APK generation.
- Voice/video messages reaction/reply parity in DMs unconfirmed; swipe-to-reply on mobile unverified (tap may be the only path).
- Tables nearly empty; real-usage behavior untested.
- Sender display names for reply previews assumed handled by existing profiles schema.
- No separate private-messages table — DMs live in `messages` via `dm_with`, so `read_by` covers both; whether per-DM read semantics need group-style "any participant" vs recipient-only logic unconfirmed.