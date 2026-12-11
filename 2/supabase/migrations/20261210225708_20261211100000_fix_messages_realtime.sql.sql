/*
# Fix real-time message delivery (publication + replica identity)

1. Realtime
- Ensures `messages` is in the `supabase_realtime` publication so clients receive
  INSERT events (idempotent — only added if missing).
- Sets `ALTER TABLE messages REPLICA IDENTITY FULL` so realtime payloads include the
  complete row (all columns) instead of only primary-key data. Some realtime
  configurations deliver incomplete payloads without this.

2. Security
- No changes: no new tables, columns, grants, or policies.

3. Notes
- Idempotent: safe to re-run.
*/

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

ALTER TABLE messages REPLICA IDENTITY FULL;
