# Project memory

## Product intent & audience

- Real-time chat application supporting text, voice messages, and circular video notes, plus interaction features: emoji reactions (👍 ❤️ 😂 🔥 😢 👎) with toggleable pills, replies with quoted-message jump/highlight, edit ("edited" label), delete own messages, and pinning with sticky banner.
- Users sign up / authenticate; all messaging features gated behind signed-in state.

## Brand personality & voice

- Not yet specified; assumed casual, modern messaging-app tone.

## Visual design & UX direction

- Reaction pills (emoji + count) render below message bubbles; clicking a pill toggles the current user's vote.
- Message actions (react, reply) surface on hover (desktop) / tap (mobile); swipe-to-reply on mobile unconfirmed.
- Reply flow: preview bar (sender name + snippet) above the input; quoted block inside sent bubbles; clicking a quote scrolls to and highlights the original.
- Edited messages show a small "edited" label; deletion requires confirmation.
- Pinned messages: sticky banner at chat top with jump-to-message and unpin buttons.
- Reactions, replies, and message changes must sync in real time across members.

## Decisions, constraints & rationale

- App code lives in the `2/` folder with its own `package.json`; typecheck is the verification gate.
- Database schema (profiles, messages, message_reactions; RLS enabled; reply/edit/pin columns) applied via proper migrations — migrations are the source of truth. The `supabase/sql/` setup script has broken `$$` delimiters; do not run it manually.
- RLS: members edit/delete only their own messages, toggle only their own reactions; any signed-in user can pin/unpin. Auth required.
- Fixed sync bugs: reaction removal propagates to all members; successful reaction toggle no longer clears pending optimistic reactions across messages.
- Env/config: Supabase connection settings live in a root-level settings file; since the app runs from `2/`, the app was pointed at that file (Vite otherwise wouldn't read it). Build passes and a live query against the profiles table succeeded — connection verified working with the existing (empty) database. No credentials stored here.
- Dev server can't be started manually; it runs automatically and the live preview picks it up.

## Open questions & assumptions

- Sender display names for reply previews assumed handled by existing profiles schema.
- No end-to-end live-session testing yet of reactions/replies/pinning.
- Whether voice/video messages need reaction/reply parity is unconfirmed.
- Swipe-to-reply on mobile: current implementation may only cover tap — not verified.
- Tables are empty; no users have signed up yet, so real-usage behavior untested.