/*
# Tighten table grants on chat tables

1. Short descriptive title
- Remove over-broad privileges granted to `authenticated` on `messages` and
  `message_reactions`.

2. Plain-English explanation
- RLS row policies already decide WHO can touch which rows. Grants decide
  WHICH OPERATIONS a role may attempt at all. `authenticated` currently holds
  TRUNCATE, REFERENCES, and TRIGGER privileges on both chat tables. None of
  the app's queries use them, and TRUNCATE bypasses row-level security
  entirely, meaning any signed-in member could wipe every message in the
  room with a single request. Stripping the unused privileges removes that
  risk without changing anything the app does.

3. Modified tables
- `messages`: revoke TRUNCATE, REFERENCES, TRIGGER from `authenticated`.
- `message_reactions`: revoke TRUNCATE, REFERENCES, TRIGGER from
  `authenticated`.

4. Security changes
- Privilege set shrinks to exactly what the frontend uses: SELECT, INSERT,
  UPDATE, DELETE. RLS policies (unchanged) continue to scope each operation
  to the right rows. No policy, column, or row is altered.

5. Important notes
- Idempotent: revokes are no-ops if already applied.
- `service_role` is unaffected — it bypasses grants via BYPASSRLS anyway and
  no edge function in this project touches these tables.
*/

REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.messages FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.message_reactions FROM authenticated;