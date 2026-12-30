-- #599: canon_events.movie_id was declared with no ON DELETE behaviour, so
-- deleting a movie that has canon events raised a foreign-key violation.
-- hero_movies.movie_id already cascades; make canon_events consistent.
--
-- Idempotent: the existing constraint is dropped and re-added with the
-- cascade rule so databases created before this migration converge.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
     WHERE constraint_name = 'canon_events_movie_id_fkey'
       AND table_name = 'canon_events'
  ) THEN
    ALTER TABLE canon_events DROP CONSTRAINT canon_events_movie_id_fkey;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
     WHERE constraint_name = 'canon_events_movie_id_fkey'
       AND table_name = 'canon_events'
  ) THEN
    ALTER TABLE canon_events
      ADD CONSTRAINT canon_events_movie_id_fkey
      FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE;
  END IF;
END $$;
