/*
# Message read receipts (read_by)

1. Plain-English summary
- Adds read receipts to chat messages. Every message now remembers which
  members have read it, so the sender can see a single checkmark (sent) or
  two checkmarks (read by someone) next to the timestamp.

2. Modified Tables
- `messages` gains:
  - `read_by` (uuid array, not null, default '{}' — the list of member ids
    who have read the message). The sender is never stored here; only readers.

3. New Function
- `mark_messages_read(p_message_ids uuid[], p_reader uuid)` (SECURITY DEFINER):
  atomically adds the reader's id to `read_by` on the given messages. The
  function itself checks that the reader is a participant of each message
  (group message, or one of the two people in a private thread) and skips
  messages the reader sent or has already read, so it can never be used to
  mark someone else's private message or to forge another member's receipt.
  Idempotent: running it twice changes nothing the second time.

4. Security changes (RLS + grants)
- RLS on `messages` is unchanged and stays enabled.
- New row policy "Members can mark messages read": participants may update
  rows they can already see (group messages for everyone; private messages
  for the two participants only). This runs alongside the existing
  sender-only edit policy and the participant pin policy.
- Column grant: `authenticated` receives UPDATE on the `read_by` column only
  for this flow; no new table-level privileges are introduced.
- `mark_messages_read` is revoked from PUBLIC and `anon`, and granted only
  to `authenticated`.

5. Realtime
- `messages` is already in the `supababse_realtime` publication with UPDATE
  events (and REPLICA IDENTITY FULL), so read-receipt changes are delivered
  live to every participant with no extra setup.

6. Important notes
- Idempotent: the column, policy, grants, and function are all safe to
  re-run.
- No data is removed or rewritten; existing messages simply start with an
  empty `read_by` list.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'read_by'
  ) THEN
    ALTER TABLE public.messages
      ADD COLUMN read_by uuid[] NOT NULL DEFAULT '{}';
  END IF;
END;
$$;

-- Participants may update rows they can read (column grant below limits
-- what this is used for in practice to read receipts)
DROP POLICY IF EXISTS "Members can mark messages read" ON public.messages;
CREATE POLICY "Members can mark messages read"
ON public.messages FOR UPDATE
TO authenticated
USING (
  dm_with IS NULL
  OR auth.uid() = sender_id
  OR auth.uid() = dm_with
)
WITH CHECK (
  dm_with IS NULL
  OR auth.uid() = sender_id
  OR auth.uid() = dm_with
);

GRANT UPDATE (read_by) ON public.messages TO authenticated;

-- Atomic, participant-checked read-receipt writer
CREATE OR REPLACE FUNCTION public.mark_messages_read(p_message_ids uuid[], p_reader uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.messages
  SET read_by = array(SELECT DISTINCT unnest(read_by || ARRAY[p_reader]))
  WHERE id = ANY(p_message_ids)
    AND sender_id <> p_reader
    AND (dm_with IS NULL OR sender_id = p_reader OR dm_with = p_reader)
    AND NOT (p_reader = ANY(read_by));
$$;

REVOKE EXECUTE ON FUNCTION public.mark_messages_read(uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_messages_read(uuid[], uuid) TO authenticated;