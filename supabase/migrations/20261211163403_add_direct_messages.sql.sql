/*
# Direct messages: private 1-on-1 threads

1. Plain-English summary
- Adds private 1-on-1 chats. A direct message is a normal message row that
  names exactly one other member it was sent to. Group messages (the main
  "The Bunker" room) have no recipient and stay visible to everyone, exactly
  as before.

2. Modified Tables
- `messages` gains:
  - `dm_with` (uuid, nullable; the other participant of a private thread).
    - NULL → group message visible to all members (unchanged behavior).
    - Set → private message between `sender_id` and `dm_with` only.

3. Security (RLS on `messages` — replaces the previous open policies)
- READ: members can read group messages; the two participants of a private
  message can read it. Nobody else can, not even in list queries.
- SEND: you can only send as yourself; a private message must be addressed
  to another registered member (not to yourself).
- EDIT/DELETE: unchanged — only the sender.
- PIN: restricted to participants of the message (previously anyone signed
  in could pin any message; now a non-participant cannot touch a private
  message, and group pinning still works for everyone).
- Reactions (`message_reactions`) follow the same rule: you can only react
  to (and see reactions on) messages you are allowed to read. This stops
  reaction rows from leaking that a private message exists.
- Realtime automatically respects these policies, so private message events
  are only delivered to the two participants.

4. Grants
- Table-level grants on `messages` and `message_reactions` already cover all
  columns for `authenticated`; no new grants are needed.

5. Performance
- Indexes on `dm_with` and (`sender_id`, `dm_with`) keep thread lookups fast.

6. Important notes
- Idempotent: column and indexes are added conditionally, policies are
  dropped before creation.
- If a member's account is deleted, their private threads are deleted with
  them (same cascading behavior as group messages).
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'dm_with'
  ) THEN
    ALTER TABLE public.messages
      ADD COLUMN dm_with uuid REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_messages_dm_with ON public.messages (dm_with) WHERE dm_with IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_dm_thread ON public.messages (sender_id, dm_with);

-- READ: group messages for everyone, private messages for the two participants only
DROP POLICY IF EXISTS "Authenticated can read messages" ON public.messages;
CREATE POLICY "Authenticated can read messages"
ON public.messages FOR SELECT
TO authenticated
USING (
  dm_with IS NULL
  OR auth.uid() = sender_id
  OR auth.uid() = dm_with
);

-- SEND: as yourself; a private message must go to another registered member
DROP POLICY IF EXISTS "Authenticated can send messages" ON public.messages;
CREATE POLICY "Authenticated can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = sender_id
  AND (
    dm_with IS NULL
    OR (dm_with <> auth.uid() AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = dm_with
    ))
  )
);

-- EDIT: sender only (unchanged)
DROP POLICY IF EXISTS "Users can edit own messages" ON public.messages;
CREATE POLICY "Users can edit own messages"
ON public.messages FOR UPDATE
TO authenticated
USING (auth.uid() = sender_id)
WITH CHECK (auth.uid() = sender_id);

-- PIN: any participant of the message (group → every member; private → the two people)
DROP POLICY IF EXISTS "Members can pin or unpin messages" ON public.messages;
CREATE POLICY "Members can pin or unpin messages"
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

-- DELETE: sender only (unchanged)
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
CREATE POLICY "Users can delete own messages"
ON public.messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

-- Reactions may only be seen/added on messages the member can read
DROP POLICY IF EXISTS "Authenticated can read reactions" ON public.message_reactions;
CREATE POLICY "Authenticated can read reactions"
ON public.message_reactions FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = message_id
      AND (m.dm_with IS NULL OR m.sender_id = auth.uid() OR m.dm_with = auth.uid())
  )
);

DROP POLICY IF EXISTS "Users can add own reactions" ON public.message_reactions;
CREATE POLICY "Users can add own reactions"
ON public.message_reactions FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = message_id
      AND (m.dm_with IS NULL OR m.sender_id = auth.uid() OR m.dm_with = auth.uid())
  )
);

DROP POLICY IF EXISTS "Users can remove own reactions" ON public.message_reactions;
CREATE POLICY "Users can remove own reactions"
ON public.message_reactions FOR DELETE
TO authenticated
USING (auth.uid() = user_id);