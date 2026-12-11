/*
# Clean up RLS policies on messages and profiles

1. Modified Tables
- `messages`: drops every existing row level security policy and recreates two clean ones.
- `profiles`: drops the INSERT policy added earlier (the signup trigger already creates
  profiles with elevated rights, so the app-side fallback policy is no longer needed).

2. Security (final state)
- `messages`:
  - "Authenticated can read messages" — SELECT, TO authenticated, USING (true).
    Every signed-in member can read the shared group chat.
  - "Authenticated can send messages" — INSERT, TO authenticated,
    WITH CHECK (auth.uid() = sender_id). Members can only send as themselves.
  - No UPDATE or DELETE policies on purpose: messages are immutable once sent.
- `profiles`:
  - Keeps "Members can read all profiles" (SELECT) and "Members can update own profile"
    (UPDATE, auth.uid() = id) from the first migration. Drops "Users can create own profile"
    because profiles are created by the signup trigger, not by client inserts.
- Table-level grants are unchanged (SELECT, INSERT already granted to authenticated from
  the first migration; UPDATE on username too).

3. Notes
- Idempotent: drops policies first if they exist.
- Realtime publication on `messages` is untouched.
*/

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'messages'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON messages', pol.policyname);
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS "Users can create own profile" ON profiles;

CREATE POLICY "Authenticated can read messages"
ON messages FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Authenticated can send messages"
ON messages FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = sender_id);
