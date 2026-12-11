# Project memory

## Product intent & audience

- Real-time chat application supporting text, voice messages, and circular video notes; now extended with core interaction features.
- Features shipped: emoji reactions (👍 ❤️ 😂 🔥 😢 👎) with toggleable pills, replies with quoted-message jump/highlight, edit (with "edited" label), delete own messages, and pinning with sticky banner.

## Brand personality & voice

- Not yet specified; assumed casual, modern messaging-app tone.

## Visual design & UX direction

- Message bubbles with reaction pills (emoji + count) rendered below the bubble; clicking a pill toggles the current user's vote.
- Message actions (react, reply) surface on hover (desktop) / tap (mobile).
- Reply flow: compact preview bar (sender name + snippet) above the input box; quoted block rendered inside sent bubbles; clicking a quote scrolls to and highlights the original message.
- Edited messages show a small "edited" label; deletion uses a confirmation step.
- Pinned messages appear as a clean sticky banner at the top of the chat with jump-to-message and unpin buttons.
- Reactions, replies, and message changes must sync in real time across all members.

## Decisions, constraints & rationale

- App code lives in the `2/` folder with its own `package.json`; typecheck is the verification gate.
- Feature data layer and types pre-existed from an earlier pass; UI was already wired — this turn's work was applying DB migrations and fixing sync bugs.
- Connected database was discovered empty (no tables at all); full schema (profiles, messages, reactions, storage bucket, realtime) applied as proper migrations rather than via the saved script.
- The setup script in `supabase/sql/` has syntax errors (broken `$$` delimiters); the applied migrations are the source of truth — do not run that script manually.
- Schema: reactions stored in a `message_reactions` table (RLS enabled); replies and edit/pin supported on messages; migrations applied directly to the connected database.
- RLS policies: members may edit/delete only their own messages, toggle only their own reactions; any signed-in user can pin/unpin. Auth required for these actions.
- Fixed live-sync bugs: reaction removal now propagates to other members; successful reaction toggle no longer clears pending optimistic reactions across all messages.

## Open questions & assumptions

- Sender identity/display names for reply previews assumed handled by existing profiles schema.
- No confirmation yet that users have tested reactions/replies/pinning end-to-end in a live session.
- Whether voice/video messages also need reaction/reply parity is unconfirmed.
- Swipe-to-reply on mobile was mentioned as an option; current implementation may only cover tap — not verified.