/*
# Profile avatars: column + storage access

1. Modified Tables
- `profiles`: adds `avatar_url text` (nullable). Stores the public URL of the
  user's profile picture in the existing `chat-media` storage bucket. Null
  means the user has no avatar and the UI falls back to an initial letter.

2. Security (Storage)
- The bucket's current upload policy only allows files under a folder named
  with the uploader's own user id (e.g. `<user-id>/photo.jpg`).
- Adds a new INSERT policy so authenticated users can upload avatar images to
  `avatars/<user-id>/<filename>` — first folder is the shared "avatars"
  folder, second folder must match the uploader's own id. Users still cannot
  touch anyone else's files.
- Reading remains covered by the existing bucket-wide SELECT policy
  ("Authenticated can view chat media"), which already grants view access to
  every authenticated member.

3. Grants
- `profiles` already grants SELECT/UPDATE to `authenticated`; the new nullable
  column is covered automatically. No new grants needed.

4. Notes
- Idempotent: the column is added conditionally and the policy is dropped
  before creation, so re-running is safe.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'avatar_url'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN avatar_url text;
  END IF;
END $$;

DROP POLICY IF EXISTS "Authenticated can upload avatars" ON storage.objects;
CREATE POLICY "Authenticated can upload avatars"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chat-media'
  AND (storage.foldername(name))[1] = 'avatars'
  AND (storage.foldername(name))[2] = (auth.uid())::text
);