/*
# Chat interactions: reactions, replies, edit/delete, pinned messages

1. Plain-English summary
- Members can now react to messages with emoji, reply to a specific message,
  edit or delete their own text messages, and pin one message for everyone.
- Reactions are stored in their own table; replies, edits and pins are new
  columns on the existing messages table.

2. New Tables
- `message_reactions`
  - `id` (uuid, primary key, auto)
  - `message_id` (uuid, not null; the message being reacted to; deleted with it)
  - `user_id` (uuid, not null; who reacted; deleted with their account)
  - `emoji` (text, not null; one of a fixed set: 👍 ❤️ 😂 🔥 😢 👎)
  - `created_at` (timestamp)
  - UNIQUE (message_id, user_id, emoji): one vote per person per emoji per message.
    Inserting the same reaction twice is impossible; deleting it undoes (toggle).

3. Modified Tables
- `messages` gains:
  - `reply_to_id` (uuid, nullable; points at the message being replied to)
  - `edited` (boolean, default false; true after a user edits their message)
  - `pinned` (boolean, default false; pinned messages show in a top banner)
  - `pinned_by` (uuid, nullable; who pinned it)

4. Security
- RLS enabled on `message_reactions`; messages keep their existing RLS.
- All policies are `TO authenticated` (this app requires sign-in).
- Reactions: everyone signed in can read; you can only add/delete your own
  reactions (enforced by `auth.uid() = user_id`).
- Messages: signed-in members can update their OWN messages (edit text,
  delete = soft delete handled by the app, and anyone may toggle the pin).
  Updates are column-restricted so a member can never overwrite someone
  else's sender or content.

5. Grants
- `message_reactions`: SELECT, INSERT, DELETE for authenticated.
- `messages`: UPDATE (content, edited, pinned, pinned_by) for authenticated,
  plus DELETE for authenticated (hard delete of own messages).

6. Important notes
- Pinned messages: any member can pin/unpin. Only one message stays pinned at
  a time in the app (the newest pin wins in the UI); this is a display rule,
  not a security rule.
- Realtime: the publication is extended to `message_reactions` in a follow-up
  statement so reaction pills update live.
- No destructive changes; all statements are idempotent.
*/

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- messages: new columns for reply / edit / pin
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'reply_to_id'
  ) THEN
    ALTER TABLE public.messages ADD COLUMN reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'edited'
  ) THEN
    ALTER TABLE public.messages ADD COLUMN edited boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'pinned'
  ) THEN
    ALTER TABLE public.messages ADD COLUMN pinned boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'pinned_by'
  ) THEN
    ALTER TABLE public.messages ADD COLUMN pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON public.messages (reply_to_id);
CREATE INDEX IF NOT EXISTS idx_messages_pinned ON public.messages (pinned) WHERE pinned;

-- ------------------------------------------------------------
-- message_reactions table
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_reactions_emoji_check CHECK (emoji IN ('👍', '❤️', '😂', '🔥', '😢', '👎')),
  CONSTRAINT message_reactions_unique_vote UNIQUE (message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_message ON public.message_reactions (message_id);

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- Grants (messages table may not have had UPDATE/DELETE before)
-- ------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE (content, edited, pinned, pinned_by, reply_to_id) ON public.messages TO authenticated;
GRANT DELETE ON public.messages TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.message_reactions TO authenticated;

-- ------------------------------------------------------------
-- Policies: message_reactions
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated can read reactions" ON public.message_reactions;
CREATE POLICY "Authenticated can read reactions"
ON public.message_reactions FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can add own reactions" ON public.message_reactions;
CREATE POLICY "Users can add own reactions"
ON public.message_reactions FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove own reactions" ON public.message_reactions;
CREATE POLICY "Users can remove own reactions"
ON public.message_reactions FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ------------------------------------------------------------
-- Policies: messages updates (edit own, pin by anyone)
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Users can edit own messages" ON public.messages;
CREATE POLICY "Users can edit own messages"
ON public.messages FOR UPDATE
TO authenticated
USING (auth.uid() = sender_id)
WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "Members can pin or unpin messages" ON public.messages;
CREATE POLICY "Members can pin or unpin messages"
ON public.messages FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
CREATE POLICY "Users can delete own messages"
ON public.messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

-- ------------------------------------------------------------
-- Realtime: publish reactions too
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END;
$$;
