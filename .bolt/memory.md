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

- **Project restructured to root for deployment**: all app files (package.json, index.html, src/, vite.config.ts) moved from `2/` up to the project root; the `2/` folder was removed. Rationale: deployment pipeline expects root-level package.json and `dist/` build output. Root `npm run build` verified producing `dist/`.
- The app's `envDir` no longer points at a parent folder since the app now sits at the root alongside its settings file. Root settings file remains the source for Supabase connection config; no credentials stored here.
- Migrations are the source of truth; the old `supabase/sql/` setup script had broken `$$` delimiters and was not used. A duplicate stale migrations folder (with the typo-ridden scripts) in the app dir was removed; two authoritative migration files remain at root. The root placeholder lockfile was also removed.
- Schema: profiles, messages, message_reactions; RLS enabled; reply/edit/pin columns.
- RLS: members edit/delete only their own messages, toggle only their own reactions; any signed-in user can pin/unpin. Auth required.
- Fixed sync bugs: reaction removal propagates to all members; successful reaction toggle no longer clears pending optimistic reactions across messages.
- Database connection re-verified post-restructure with a live query (empty profiles table). Build is the verification gate.
- Dev server can't be started manually; it runs automatically and the live preview picks it up.

## Open questions & assumptions

- Deployment publish should be retried now that structure is fixed — success not yet confirmed.
- No end-to-end live-session testing yet of reactions/replies/pinning.
- Sender display names for reply previews assumed handled by existing profiles schema.
- Whether voice/video messages need reaction/reply parity is unconfirmed.
- Swipe-to-reply on mobile: current implementation may only cover tap — not verified.
- Tables are empty; no users have signed up yet, so real-usage behavior untested.