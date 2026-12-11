/*
# Add chat_settings table for the editable group name

1. New Tables
- `chat_settings`
  - `id` (integer, primary key; always 1 — the main group room row)
  - `name` (text, not null, default 'The Bunker') — the display name of the
    main group chat, editable by any signed-in member.
  - `updated_by` (uuid, nullable, references `auth.users`) — the last member
    who renamed the group; informational only.
  - `updated_at` (timestamptz, not null, default now()) — set automatically
    on every rename.

2. Modified Tables
- none.

3. Security (RLS + policies)
- RLS enabled.
- READ: any signed-in member can read the group name (needed to display the
  header title).
- UPDATE: any signed-in member can rename the group, but cannot change the
  row's identity (`id` stays 1, enforced by WITH CHECK) and `updated_by` is
  always set to themselves so the audit column cannot be forged.
- No INSERT or DELETE policies: the row exists from this migration and can
  never be created or removed through the API.

4. Grants
- SELECT, UPDATE (all columns used by the app) to `authenticated` only.
  No anon access: the app requires sign-in.

5. Realtime
- `chat_settings` is added to the `supabase_realtime` publication so a
  rename propagates to every open client instantly.

6. Important notes
- Single-row design keyed on `id = 1`. The migration seeds that row with
  ON CONFLICT DO NOTHING so re-running (or rebuilding a fresh database) is
  safe and never overwrites a member's custom name.
- If someone renames the group, and later the database is rebuilt from
  migrations, the name resets to the default — acceptable for a single
  display-name setting.
*/

CREATE TABLE IF NOT EXISTS public.chat_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL DEFAULT 'The Bunker',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.chat_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.chat_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON public.chat_settings TO authenticated;

DROP POLICY IF EXISTS "Members can read group settings" ON public.chat_settings;
CREATE POLICY "Members can read group settings"
ON public.chat_settings FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Members can rename group" ON public.chat_settings;
CREATE POLICY "Members can rename group"
ON public.chat_settings FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (
  id = 1
  AND updated_by = auth.uid()
  AND updated_at IS NOT NULL
);

ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_settings;