/*
# Enable full replica identity for live message and reaction sync

1. Plain-English summary
- Makes the live-update stream include complete row information for messages
  and reactions. Without this, removal events can arrive without enough
  detail for the app to know which reaction was removed, so reaction pills
  could appear to "pop back" after being toggled off.

2. Modified Tables
- `messages`: REPLICA IDENTITY changed from DEFAULT to FULL.
- `message_reactions`: REPLICA IDENTITY changed from DEFAULT to FULL.

3. Security
- No policy, grant, or RLS changes. This only affects how much data the
  realtime stream includes for change events.

4. Important notes
- Idempotent: re-running is harmless.
- The realtime publication already includes both tables; verified separately.
*/

ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.message_reactions REPLICA IDENTITY FULL;
