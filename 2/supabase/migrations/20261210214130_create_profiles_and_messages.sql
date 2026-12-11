/*
# Create profiles and messages tables for the group messenger

1. New Tables
- `profiles`
  - `id` (uuid, primary key, references auth.users — one profile per account)
  - `username` (text, unique, not null) — the display name users pick at sign-up
  - `created_at` (timestamp, defaults to now)
- `messages`
  - `id` (uuid, primary key, defaults to a random uuid)
  - `sender_id` (uuid, not null, references auth.users) — who sent the message
  - `sender_name` (text, not null) — denormalized display name so bubbles render without a join
  - `content` (text, not null) — the message text
  - `created_at` (timestamp, defaults to now)

2. Modified Tables
- `auth.users`: a database trigger creates a matching `profiles` row automatically whenever a new user signs up, using the username stored in the signup metadata.

3. Security
- Enable Row Level Security on both tables.
- Grant SELECT, INSERT on both tables to `authenticated` only (this app requires sign-in).
- Policies (all scoped `TO authenticated`):
  - `profiles`: every signed-in member can read all profiles (needed to show sender names); members can update only their own profile.
  - `messages`: every signed-in member can read all messages (shared group chat); members can insert only messages where `sender_id` is their own id.

4. Realtime
- Add `messages` to the `supabase_realtime` publication so all clients receive INSERT events instantly.

5. Notes
- Idempotent: uses IF NOT EXISTS / DROP POLICY IF EXISTS, safe to re-run.
- The username is passed at signup via `options.data.username` and copied to the profile by the trigger.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages (created_at);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON profiles TO authenticated;
GRANT SELECT, UPDATE (username) ON profiles TO authenticated;
GRANT SELECT, INSERT ON messages TO authenticated;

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

DROP POLICY IF EXISTS "Members can read all messages" ON messages;
CREATE POLICY "Members can read all messages"
ON messages FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Members can send messages as themselves" ON messages;
CREATE POLICY "Members can send messages as themselves"
ON messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sender_id);

-- Auto-create a profile row when a user signs up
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

-- Enable Realtime for messages
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE messages;
  END IF;
END;
$$;
