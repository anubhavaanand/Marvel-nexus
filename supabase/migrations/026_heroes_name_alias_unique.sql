-- #667: seed.sql could only insert rows that were missing, so a database with a
-- stale curated row never converged. Give heroes a natural unique key so
-- seed.sql can use ON CONFLICT ... DO UPDATE instead.
--
-- Idempotent: duplicates are merged onto one survivor (their canon events and
-- movie links are re-pointed first), then the constraint is added only when
-- absent. Mirrors the pattern used by 021_movies_title_unique.sql.

-- 1. Re-point hero_movies to the surviving row of each (name, alias) pair.
UPDATE hero_movies hm
SET hero_id = keep.id
FROM (
  SELECT name, alias, min(ctid) AS keep_ctid
  FROM heroes
  GROUP BY name, alias
  HAVING count(*) > 1
) d
JOIN heroes del ON del.name = d.name AND del.alias = d.alias AND del.ctid <> d.keep_ctid
JOIN heroes keep ON keep.name = d.name AND keep.alias = d.alias AND keep.ctid = d.keep_ctid
WHERE hm.hero_id = del.id;

-- A duplicate row may already be linked to the same movie as the survivor:
-- drop those rows first so the UNIQUE(hero_id, movie_id) constraint holds.
DELETE FROM hero_movies hm
USING (
  SELECT name, alias, min(ctid) AS keep_ctid
  FROM heroes
  GROUP BY name, alias
  HAVING count(*) > 1
) d
JOIN heroes del ON del.name = d.name AND del.alias = d.alias AND del.ctid <> d.keep_ctid
JOIN heroes keep ON keep.name = d.name AND keep.alias = d.alias AND keep.ctid = d.keep_ctid
WHERE hm.hero_id = del.id
  AND EXISTS (
    SELECT 1 FROM hero_movies hm2 WHERE hm2.hero_id = keep.id AND hm2.movie_id = hm.movie_id
  );

-- 2. Re-point canon events, then delete the duplicates.
UPDATE canon_events ce
SET hero_id = keep.id
FROM (
  SELECT name, alias, min(ctid) AS keep_ctid
  FROM heroes
  GROUP BY name, alias
  HAVING count(*) > 1
) d
JOIN heroes del ON del.name = d.name AND del.alias = d.alias AND del.ctid <> d.keep_ctid
JOIN heroes keep ON keep.name = d.name AND keep.alias = d.alias AND keep.ctid = d.keep_ctid
WHERE ce.hero_id = del.id;

DELETE FROM canon_events ce
USING (
  SELECT name, alias, min(ctid) AS keep_ctid
  FROM heroes
  GROUP BY name, alias
  HAVING count(*) > 1
) d
JOIN heroes del ON del.name = d.name AND del.alias = d.alias AND del.ctid <> d.keep_ctid
JOIN heroes keep ON keep.name = d.name AND keep.alias = d.alias AND keep.ctid = d.keep_ctid
WHERE ce.hero_id = del.id
  AND EXISTS (
    SELECT 1 FROM canon_events ce2
     WHERE ce2.hero_id = keep.id
       AND ce2.movie_id IS NOT DISTINCT FROM ce.movie_id
       AND ce2.description = ce.description
  );

DELETE FROM heroes del
USING (
  SELECT name, alias, min(ctid) AS keep_ctid
  FROM heroes
  GROUP BY name, alias
  HAVING count(*) > 1
) d
JOIN heroes keep ON keep.name = d.name AND keep.alias = d.alias AND keep.ctid = d.keep_ctid
WHERE del.name = d.name
  AND del.alias = d.alias
  AND del.ctid <> d.keep_ctid;

-- 3. Add the natural key if it is not already present.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'heroes_name_alias_key'
  ) THEN
    ALTER TABLE heroes
      ADD CONSTRAINT heroes_name_alias_key UNIQUE (name, alias);
  END IF;
END $$;
