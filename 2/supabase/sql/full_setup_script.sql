-- ============================================================
-- The Bunker — complete database setup script
-- Run this whole file in: Supabase Dashboard > SQL Editor
-- Safe to re-run (idempotent): nothing is dropped or duplicated.
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLES: profiles + messages (with media columns)
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  content text NOT NULL DEFAULT '',
  media_url text,
  media_type text NOT NULL DEFAULT 'text',
  media_duration integer,
  reply_to_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  edited boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_media_type_check CHECK (media_type IN ('text', 'image', 'video', 'voice', 'video_note'))
);

CREATE TABLE IF NOT EXISTS message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT message_reactions_emoji_check CHECK (emoji IN ('👍', '❤️', '😂', '🔥', '😢', '👎')),
  CONSTRAINT message_reactions_unique_vote UNIQUE (message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages (created_at);
CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON messages (reply_to_id);
CREATE INDEX IF NOT EXISTS idx_messages_pinned ON messages (pinned) WHERE pinned;
CREATE INDEX IF NOT EXISTS idx_message_reactions_message ON message_reactions (message_id);

-- If the messages table already existed without media columns, add them:
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'media_url'
  ) THEN
    ALTER TABLE messages ADD COLUMN media_url text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'media_type'
  ) THEN
    ALTER TABLE messages ADD COLUMN media_type text NOT NULL DEFAULT 'text';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'media_duration'
  ) THEN
    ALTER TABLE messages ADD COLUMN media_duration integer;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'reply_to_id'
  ) THEN
    ALTER TABLE messages ADD COLUMN reply_to_id uuid REFERENCES messages(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'edited'
  ) THEN
    ALTER TABLE messages ADD COLUMN edited boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'pinned'
  ) THEN
    ALTER TABLE messages ADD COLUMN pinned boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'pinned_by'
  ) THEN
    ALTER TABLE messages ADD COLUMN pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END;
$;

-- Upgrade the media_type constraint on older installs (allow voice + video_note)
DO $
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conname = 'messages_media_type_check'
      AND c.conrelid = 'messages'::regclass
      AND pg_get_constraintdef(c.oid) NOT LIKE '%video_note%'
  ) THEN
    ALTER TABLE messages DROP CONSTRAINT messages_media_type_check;
    ALTER TABLE messages ADD CONSTRAINT messages_media_type_check
      CHECK (media_type IN ('text', 'image', 'video', 'voice', 'video_note'));
  END IF;
END;
$;

-- ------------------------------------------------------------
-- 2. ROW LEVEL SECURITY: enable + grants
-- ------------------------------------------------------------

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_reactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE (username) ON profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON messages TO authenticated;
GRANT UPDATE (content, edited, pinned, pinned_by, reply_to_id) ON messages TO authenticated;
GRANT SELECT, INSERT, DELETE ON message_reactions TO authenticated;

-- ------------------------------------------------------------
-- 3. RLS POLICIES (authenticated members only)
-- ------------------------------------------------------------

-- Profiles
DROP POLICY IF EXISTS "Members can read all profiles" ON profiles;
CREATE POLICY "Members can read all profiles"
ON profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Members can update own profile" ON profiles;
CREATE POLICY "Members can update own profile"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- Messages: everyone signed in reads the shared chat; you can only send as yourself
DROP POLICY IF EXISTS "Authenticated can read messages" ON messages;
CREATE POLICY "Authenticated can read messages"
ON messages FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated can send messages" ON messages;
CREATE POLICY "Authenticated can send messages"
ON messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sender_id);

-- Edit: only the sender may edit their own message
DROP POLICY IF EXISTS "Users can edit own messages" ON messages;
CREATE POLICY "Users can edit own messages"
ON messages FOR UPDATE
TO authenticated
USING (auth.uid() = sender_id)
WITH CHECK (auth.uid() = sender_id);

-- Pin: any member may pin or unpin any message (shared room decision)
DROP POLICY IF EXISTS "Members can pin or unpin messages" ON messages;
CREATE POLICY "Members can pin or unpin messages"
ON messages FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- Delete: only the sender may remove their own message
DROP POLICY IF EXISTS "Users can delete own messages" ON messages;
CREATE POLICY "Users can delete own messages"
ON messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

-- Reactions: everyone signed in sees reactions; you can only toggle your own
DROP POLICY IF EXISTS "Authenticated can read reactions" ON message_reactions;
CREATE POLICY "Authenticated can read reactions"
ON message_reactions FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can add own reactions" ON message_reactions;
CREATE POLICY "Users can add own reactions"
ON message_reactions FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove own reactions" ON message_reactions;
CREATE POLICY "Users can remove own reactions"
ON message_reactions FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 4. AUTO-CREATE PROFILE ON SIGNUP
-- Copies the username chosen at sign-up into a profiles row.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'username', 'user_' || left(NEW.id::text, 8))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated;

-- ------------------------------------------------------------
-- 5. REALTIME: live message updates
-- ------------------------------------------------------------

DO $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE messages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE message_reactions;
  END IF;
END;
$;

-- ------------------------------------------------------------
-- 6. STORAGE: public chat-media bucket + upload/view policies
-- ------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

-- Members can view/list everything in the bucket (it is public anyway,
-- but the policy lets signed-in clients list files through the API)
DROP POLICY IF EXISTS "Authenticated can view chat media" ON storage.objects;
CREATE POLICY "Authenticated can view chat media"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'chat-media');

-- Members can upload ONLY into their own folder: <user-id>/filename
DROP POLICY IF EXISTS "Authenticated can upload chat media" ON storage.objects;
CREATE POLICY "Authenticated can upload chat media"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chat-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
-- ============================================================
-- Done. Reload the app and all messaging features will work.
-- ============================================================
