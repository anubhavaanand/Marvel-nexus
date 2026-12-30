-- #659: admin_password_epoch stores a SHA-256 hash of ADMIN_PASSWORD, but the
-- table was created without RLS or explicit grants. On projects carrying the
-- legacy anon/authenticated table grants, the public anon key could read the
-- password hash or flip the epoch (locking the admin out).
--
-- Lock it to the service role, matching the hardening already applied to
-- admin_sessions (011_admin_sessions_rls.sql). Idempotent.

ALTER TABLE admin_password_epoch ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON admin_password_epoch FROM anon;
REVOKE ALL ON admin_password_epoch FROM authenticated;

-- Service role access is implicit (bypasses RLS); keep it explicit for clarity.
GRANT SELECT, INSERT, UPDATE, DELETE ON admin_password_epoch TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE tablename = 'admin_password_epoch'
       AND policyname = 'admin_password_epoch deny anon'
  ) THEN
    CREATE POLICY "admin_password_epoch deny anon" ON admin_password_epoch
      FOR ALL TO anon USING (false);
  END IF;
END $$;
