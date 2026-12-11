/*
# The Bunker: base chat schema (profiles, messages, media, realtime, storage)

1. Plain-English summary
- Sets up the tables behind the chat app: member profiles and the shared
  messages list, including support for photos, videos, voice messages and
  circular video notes, plus live updates and file storage.

2. New Tables
- `profiles`
  - `id` (uuid, primary key; same as the sign-in account id)
  - `username` (text, unique)
  - `created_at` (timestamp)
- `messages`
  - `id` (uuid, primary key, auto)
  - `sender_id` (uuid, not null; the signed-in member who sent it)
  - `sender_name` (text, not null; shown above the bubble)
  - `content` (text, default '')
  - `media_url` (text, nullable; link to an uploaded photo/video/voice/video note)
  - `media_type` (text; one of text/image/video/voice/video_note)
  - `media_duration` (integer, nullable; seconds, for voice and video notes)
  - `created_at` (timestamp)

3. Security
- RLS enabled on both tables; all policies `TO authenticated` (sign-in app).
- Profiles: everyone signed in can read; you can only change your own username.
- Messages: everyone signed in can read the shared room; you can only send
  as yourself (enforced via auth.uid() = sender_id).

4. Grants
- profiles: SELECT, UPDATE (username) for authenticated.
- messages: SELECT, INSERT for authenticated.

5. Important notes
- Realtime: messages added to supabase_realtime publication for live updates.
- Storage: creates the public `chat-media` bucket and upload policy scoped to
  per-user folders.
- All statements are idempotent so the migration is safe to re-run.
*/

-- profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- messages
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  content text NOT NULL DEFAULT '',
  media_url text,
  media_type text NOT NULL DEFAULT 'text',
  media_duration integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_media_type_check CHECK (media_type IN ('text', 'image', 'video', 'voice', 'video_note'))
);

CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages (created_at);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE (username) ON public.profiles TO authenticated;
GRANT SELECT, INSERT ON public.messages TO authenticated;

DROP POLICY IF EXISTS "Members can read all profiles" ON public.profiles;
CREATE POLICY "Members can read all profiles"
ON public.profiles FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Members can update own profile" ON public.profiles;
CREATE POLICY "Members can update own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Authenticated can read messages" ON public.messages;
CREATE POLICY "Authenticated can read messages"
ON public.messages FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated can send messages" ON public.messages;
CREATE POLICY "Authenticated can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sender_id);

-- Auto-create a profile at signup with the chosen username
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

-- Realtime for messages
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

-- Storage: public chat-media bucket, uploads scoped to per-user folders
INSERT INTO storage.buckets (id, name, public)
VALUES ('chat-media', 'chat-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated can view chat media" ON storage.objects;
CREATE POLICY "Authenticated can view chat media"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "Authenticated can upload chat media" ON storage.objects;
CREATE POLICY "Authenticated can upload chat media"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chat-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
