/*
# Add photo/video messaging support (media columns + chat-media storage bucket)

1. Modified Tables
- `messages`:
  - `media_url` (text, nullable) — public URL of an uploaded photo or video in the
    `chat-media` storage bucket. NULL for plain text messages.
  - `media_type` (text, not null, default 'text') — one of 'text', 'image', 'video'.
    Check constraint keeps the value inside that set.
  - `content` gets a DEFAULT '' so media-only messages (no caption) insert cleanly;
    existing rows are unchanged.

2. Storage
- Creates a PUBLIC bucket named `chat-media` (photos/videos shared in the group chat).
- Policies on `storage.objects`, scoped to authenticated members only:
  - SELECT: members can view/list files in chat-media.
  - INSERT: members can upload, but only into their own folder (`<user-id>/filename`),
    enforced with storage.foldername so nobody can overwrite or spoof another member's files.

3. Security
- No new grants needed: `messages` already grants SELECT/INSERT to authenticated, and new
  columns inherit table-level grants. The storage schema already grants its roles.
- RLS on messages was already enabled; existing policies (read all, send as yourself) are unchanged.

4. Notes
- Idempotent: conditional column adds, ON CONFLICT bucket insert, DROP POLICY IF EXISTS.
- Realtime on `messages` is untouched — new columns ride along on existing INSERT events.
*/

-- Media columns on messages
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
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'messages_media_type_check' AND conrelid = 'messages'::regclass
  ) THEN
    ALTER TABLE messages ADD CONSTRAINT messages_media_type_check
      CHECK (media_type IN ('text', 'image', 'video'));
  END IF;
END;
$$;

-- Allow media-only messages (empty caption)
ALTER TABLE messages ALTER COLUMN content SET DEFAULT '';

-- Public chat-media bucket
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
