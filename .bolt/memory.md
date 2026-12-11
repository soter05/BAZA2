# Project memory

## Product intent & audience

- Real-time chat application supporting text, voice messages, and circular video notes, plus interactions: emoji reactions (👍 ❤️ 😂 🔥 😢 👎) with toggleable pills, replies with quoted-message jump/highlight, edit ("edited" label), delete own messages, and pinning with sticky banner.
- Users sign up / authenticate; all messaging features gated behind signed-in state.

## Brand personality & voice

- Not yet specified; assumed casual, modern messaging-app tone.

## Visual design & UX direction

- Reaction pills (emoji + count) render below message bubbles; clicking a pill toggles the current user's vote.
- Message actions (react, reply) surface on hover (desktop) / tap (mobile); swipe-to-reply on mobile unconfirmed.
- Reply flow: preview bar (sender name + snippet) above the input; quoted block inside sent bubbles; clicking a quote scrolls to and highlights the original.
- Edited messages show a small "edited" label; deletion requires confirmation.
- Pinned messages: sticky banner at chat top with jump-to-message and unpin buttons.

## Decisions, constraints & rationale

- **Actual schema naming**: `messages` uses `sender_id` (not `user_id`), `pinned` and `edited` (not `is_pinned`/`is_edited`). Requests referencing those names must be adapted to real columns.
- **Database state (verified live)**: RLS policies for messages (own-message update/delete, any-authenticated pin toggle) and message_reactions (authenticated SELECT/INSERT/DELETE) all correct; realtime publication includes both tables. Root settings file holds Supabase connection config; no credentials in memory.
- **Sync-visibility pattern (key fix)**: frontend must not rely solely on realtime events to confirm optimistic writes. After each reaction toggle, reconcile by fetching authoritative reaction rows for the message from the DB; on edit save, update local state directly from the returned row. Server errors are surfaced via alert, never silently swallowed.
- **Replica identity**: `REPLICA IDENTITY FULL` enabled on `message_reactions` so delete events carry full row data — required for un-reacting to propagate live to all members.
- Edit save returns the saved row plus any error; reactions reconcile via a per-message fetch helper.
- **Project restructured to root for deployment**: app files (package.json, index.html, src/, vite.config.ts) at project root; `2/` folder removed. Root build produces `dist/` and is the verification gate. Migrations at root are the source of truth (old `supabase/sql/` had broken `$$` delimiters and was removed); stale duplicate migrations folder and placeholder lockfile removed.
- Dev server can't be started manually; it runs automatically and the live preview picks it up.

## Open questions & assumptions

- Deployment publish should be retried now that structure is fixed — success not yet confirmed.
- No end-to-end live-session testing yet of reactions/replies/pinning after the sync fixes.
- Sender display names for reply previews assumed handled by existing profiles schema.
- Whether voice/video messages need reaction/reply parity is unconfirmed.
- Swipe-to-reply on mobile may only cover tap — not verified.
- Tables are empty / few users; real-usage behavior untested. A console "Invalid login credentials" error was a wrong-password attempt, unrelated to bugs.