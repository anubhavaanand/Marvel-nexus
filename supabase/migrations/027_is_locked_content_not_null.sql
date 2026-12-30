-- #588: is_locked_content was nullable, and the public policies used
-- `NOT is_locked_content`. For a NULL flag that expression is NULL (not true), so
-- a hero imported without the column was invisible to anonymous visitors even
-- though DEFAULT FALSE means "public".
--
-- Fix: backfill NULL to FALSE, make the column NOT NULL with a FALSE default,
-- and rewrite the policies to use `IS NOT TRUE` so a future NULL can never
-- hide a public hero. Idempotent.

UPDATE heroes SET is_locked_content = FALSE WHERE is_locked_content IS NULL;

ALTER TABLE heroes
  ALTER COLUMN is_locked_content SET DEFAULT FALSE,
  ALTER COLUMN is_locked_content SET NOT NULL;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'heroes' AND policyname = 'Public read access'
  ) THEN
    DROP POLICY "Public read access" ON heroes;
  END IF;
END $$;

CREATE POLICY "Public read access" ON heroes FOR SELECT USING (is_locked_content IS NOT TRUE);

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'canon_events' AND policyname = 'Public read access'
  ) THEN
    DROP POLICY "Public read access" ON canon_events;
  END IF;
END $$;

CREATE POLICY "Public read access" ON canon_events FOR SELECT
  USING (EXISTS (SELECT 1 FROM heroes h WHERE h.id = hero_id AND h.is_locked_content IS NOT TRUE));

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'hero_movies' AND policyname = 'Public read access'
  ) THEN
    DROP POLICY "Public read access" ON hero_movies;
  END IF;
END $$;

CREATE POLICY "Public read access" ON hero_movies FOR SELECT
  USING (EXISTS (SELECT 1 FROM heroes h WHERE h.id = hero_id AND h.is_locked_content IS NOT TRUE));
