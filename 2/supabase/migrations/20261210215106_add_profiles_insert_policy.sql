/*
# Add INSERT policy on profiles as a signup fallback

1. Modified Tables
- `profiles`: adds an INSERT row level security policy.

2. Security
- New policy "Users can create own profile" allows an authenticated user to insert
  a profile row only for their own id (`auth.uid() = id`). The normal flow does not
  need this because the `on_auth_user_created` trigger creates the profile with
  elevated rights, but this policy guarantees a client-side fallback can never fail
  with a row-level-security error.
- The table-level INSERT grant for `authenticated` already exists from the first
  migration, so no new grant is required.

3. Notes
- Idempotent: drops the policy first if it already exists.
*/

DROP POLICY IF EXISTS "Users can create own profile" ON profiles;

CREATE POLICY "Users can create own profile"
ON profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);
