/*
# Add voice messages and circular video notes

1. Modified Tables
- `messages`:
  - `media_duration` (integer, nullable) — length of a voice clip or video note in
    seconds, so players can show a duration before the media loads. NULL for text,
    photos and regular videos.
  - The `media_type` check constraint is recreated to also allow 'voice' (recorded
    audio) and 'video_note' (circular video note), alongside 'text', 'image', 'video'.

2. Security
- No changes: no new grants or policies. The new column inherits the existing
  authenticated grants on `messages`, and existing RLS policies are unchanged.

3. Storage
- No changes: voice clips and video notes upload to the existing public `chat-media`
  bucket under the sender's own folder, using the same upload policy as photos/videos.

4. Notes
- Idempotent: the old constraint is dropped only if it exists, and the new column is
  added only when missing. Realtime on `messages` is untouched — new values ride
  along on existing INSERT events.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'media_duration'
  ) THEN
    ALTER TABLE messages ADD COLUMN media_duration integer;
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'messages_media_type_check' AND conrelid = 'messages'::regclass
  ) THEN
    ALTER TABLE messages DROP CONSTRAINT messages_media_type_check;
  END IF;
END;
$$;

ALTER TABLE messages ADD CONSTRAINT messages_media_type_check
  CHECK (media_type IN ('text', 'image', 'video', 'voice', 'video_note'));
