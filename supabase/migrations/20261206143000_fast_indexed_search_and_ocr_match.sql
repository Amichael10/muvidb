-- =============================================================================
-- Fast Classic Indexed People Search + Instant OCR Auto-Match
-- (Kept on `people` + `person_aliases` alone to avoid cross-table locks
-- with `films` in one migration transaction.)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

ALTER TABLE public.people
  ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (to_tsvector('simple', coalesce(name, ''))) STORED;

CREATE INDEX IF NOT EXISTS people_search_tsv_idx
  ON public.people USING gin (search_tsv);

CREATE INDEX IF NOT EXISTS people_lower_name_idx
  ON public.people (lower(name) text_pattern_ops);

CREATE INDEX IF NOT EXISTS person_aliases_lower_alias_idx
  ON public.person_aliases (lower(alias) text_pattern_ops);

GRANT SELECT (search_tsv) ON public.people TO anon;

-- ---------------------------------------------------------------------------
-- 1. Rewrite match_people_by_name using indexed UNION ALL branches
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_people_by_name(
  p_name text,
  p_limit int DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  photo_url text,
  film_count integer,
  match_kind text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw text := trim(coalesce(p_name, ''));
  v_folded text := lower(v_raw);
  v_a_key text := lower(regexp_replace(v_raw, '[^a-zA-Z0-9]+', '', 'g'));
  v_key text := public.person_name_key(v_raw);
  v_lim int := greatest(1, least(coalesce(p_limit, 8), 50));
BEGIN
  IF v_raw = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH raw_hits AS (
    SELECT p.id, p.name, p.slug, p.photo_url, p.film_count, 'exact'::text AS match_kind, 0 AS prio
    FROM public.people p
    WHERE lower(p.name) = v_folded

    UNION ALL

    SELECT p.id, p.name, p.slug, p.photo_url, p.film_count, 'alias'::text AS match_kind, 1 AS prio
    FROM public.person_aliases pa
    JOIN public.people p ON p.id = pa.person_id
    WHERE (v_a_key <> '' AND pa.alias_key = v_a_key)
       OR lower(pa.alias) = v_folded

    UNION ALL

    SELECT p.id, p.name, p.slug, p.photo_url, p.film_count, 'name_key'::text AS match_kind, 2 AS prio
    FROM public.people p
    WHERE v_key IS NOT NULL AND p.name_key = v_key
  ),
  deduped AS (
    SELECT DISTINCT ON (rh.id)
      rh.id, rh.name, rh.slug, rh.photo_url, rh.film_count, rh.match_kind, rh.prio
    FROM raw_hits rh
    ORDER BY rh.id, rh.prio ASC
  )
  SELECT d.id, d.name, d.slug, d.photo_url, d.film_count, d.match_kind
  FROM deduped d
  ORDER BY
    d.prio ASC,
    d.film_count DESC NULLS LAST,
    (d.photo_url IS NOT NULL) DESC,
    d.name ASC
  LIMIT v_lim;
END;
$$;

COMMENT ON FUNCTION public.match_people_by_name(text, int) IS
  'Indexed, order-insensitive and alias-aware person lookup for OCR, search, and auto-link.';

GRANT EXECUTE ON FUNCTION public.match_people_by_name(text, int) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Rewrite suggest_similar_people so % pushes into people_name_trgm GIN index
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.suggest_similar_people(
  p_name text,
  p_limit int DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  photo_url text,
  film_count integer,
  score real
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := trim(coalesce(p_name, ''));
  v_folded text := lower(v_raw);
  v_key text := public.person_name_key(v_raw);
  v_lim int := greatest(1, least(coalesce(p_limit, 8), 50));
BEGIN
  IF v_folded = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH candidates AS (
    SELECT p.id, p.name, p.slug, p.photo_url, p.film_count, 1.0::real AS score
    FROM public.people p
    WHERE v_key IS NOT NULL AND p.name_key = v_key

    UNION ALL

    (
      SELECT p.id, p.name, p.slug, p.photo_url, p.film_count,
             similarity(lower(p.name), v_folded)::real AS score
      FROM public.people p
      WHERE length(v_raw) >= 3
        AND p.name % v_raw
      LIMIT 60
    )
  ),
  deduped AS (
    SELECT DISTINCT ON (c.id)
      c.id, c.name, c.slug, c.photo_url, c.film_count, c.score
    FROM candidates c
    ORDER BY c.id, c.score DESC
  )
  SELECT d.id, d.name, d.slug, d.photo_url, d.film_count, d.score
  FROM deduped d
  ORDER BY d.score DESC, d.film_count DESC NULLS LAST, d.name ASC
  LIMIT v_lim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.suggest_similar_people(text, int) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Single-round-trip indexed people search RPC (`search_people_fast`)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_people_fast(
  q text,
  lim int DEFAULT 24
)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  photo_url text,
  film_count integer,
  known_for_department text,
  popularity_score double precision,
  is_verified boolean,
  is_spotlight boolean,
  aliases text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := trim(coalesce(q, ''));
  v_folded text := lower(v_raw);
  v_key text := public.person_name_key(v_raw);
  v_a_key text := lower(regexp_replace(v_raw, '[^a-zA-Z0-9]+', '', 'g'));
  v_tsq tsquery;
  v_prefix text := regexp_replace(v_folded, '([%_\\])', '\\\1', 'g') || '%';
  v_lim int := greatest(1, least(coalesce(lim, 24), 100));
BEGIN
  IF length(v_folded) < 2 THEN
    RETURN;
  END IF;

  v_tsq := plainto_tsquery('simple', regexp_replace(v_raw, '[^\w\s]', ' ', 'g'));

  RETURN QUERY
  WITH matches AS (
    -- 1. Exact lowercase match (B-tree <1ms)
    SELECT p.id, 1000 AS prio
    FROM public.people p
    WHERE lower(p.name) = v_folded

    UNION ALL

    -- 2. Order-insensitive exact key match (B-tree <1ms)
    SELECT p.id, 850 AS prio
    FROM public.people p
    WHERE v_key IS NOT NULL AND p.name_key = v_key

    UNION ALL

    -- 3. Alias match via person_aliases (<1ms)
    SELECT pa.person_id AS id,
           CASE
             WHEN (v_a_key <> '' AND pa.alias_key = v_a_key) OR lower(pa.alias) = v_folded THEN 900
             ELSE 650
           END AS prio
    FROM public.person_aliases pa
    WHERE (v_a_key <> '' AND pa.alias_key = v_a_key)
       OR lower(pa.alias) = v_folded
       OR (length(v_folded) >= 3 AND pa.alias ILIKE '%' || v_folded || '%')

    UNION ALL

    -- 4. Prefix match (B-tree range scan)
    (
      SELECT p.id, 700 AS prio
      FROM public.people p
      WHERE lower(p.name) LIKE v_prefix
      LIMIT 60
    )

    UNION ALL

    -- 5. Full-Text inverted index (GIN `search_tsv` — instant multi-word & order-insensitive)
    (
      SELECT p.id, 550 AS prio
      FROM public.people p
      WHERE v_tsq <> ''::tsquery
        AND p.search_tsv @@ v_tsq
      LIMIT 120
    )

    UNION ALL

    -- 6. Trigram similarity fallback for typos (GIN `people_name_trgm`)
    (
      SELECT p.id, 300 AS prio
      FROM public.people p
      WHERE length(v_raw) >= 4
        AND p.name % v_raw
      LIMIT 40
    )
  ),
  ranked_ids AS (
    SELECT m.id, max(m.prio) AS best_prio
    FROM matches m
    GROUP BY m.id
  )
  SELECT
    p.id,
    p.slug,
    p.name,
    p.photo_url,
    p.film_count,
    p.known_for_department,
    p.popularity_score::double precision,
    p.is_verified,
    p.is_spotlight,
    COALESCE(
      (SELECT array_agg(pa.alias ORDER BY pa.alias) FROM public.person_aliases pa WHERE pa.person_id = p.id),
      '{}'::text[]
    ) AS aliases
  FROM ranked_ids r
  JOIN public.people p ON p.id = r.id
  ORDER BY
    r.best_prio DESC,
    p.film_count DESC NULLS LAST,
    p.popularity_score DESC NULLS LAST,
    p.name ASC
  LIMIT v_lim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_people_fast(text, int) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Fix search_people_fuzzy (`permission denied` after column grants)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.search_people_fuzzy(text, int);
CREATE OR REPLACE FUNCTION public.search_people_fuzzy(q text, lim int DEFAULT 20)
RETURNS TABLE (
  id uuid,
  slug text,
  name text,
  photo_url text,
  film_count integer,
  known_for_department text,
  popularity_score double precision,
  is_verified boolean,
  is_spotlight boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := trim(coalesce(q, ''));
  v_lim int := greatest(1, least(coalesce(lim, 20), 50));
BEGIN
  IF length(v_raw) < 3 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id, p.slug, p.name, p.photo_url, p.film_count,
    p.known_for_department, p.popularity_score::double precision,
    p.is_verified, p.is_spotlight
  FROM public.people p
  WHERE p.name % v_raw
  ORDER BY similarity(p.name, v_raw) DESC, p.film_count DESC NULLS LAST
  LIMIT v_lim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_people_fuzzy(text, int) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Optimize get_people_with_counts (UUID PK fast-path + indexed search_tsv)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_people_with_counts(text, text, text, text, boolean, integer, integer, text);
CREATE OR REPLACE FUNCTION public.get_people_with_counts(
  p_search TEXT DEFAULT '',
  p_verified TEXT DEFAULT 'all',
  p_spotlight TEXT DEFAULT 'all',
  p_sort_col TEXT DEFAULT 'popularity_score',
  p_sort_asc BOOLEAN DEFAULT FALSE,
  p_offset INT DEFAULT 0,
  p_limit INT DEFAULT 25,
  p_status TEXT DEFAULT 'all'
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  photo_url TEXT,
  is_verified BOOLEAN,
  is_spotlight BOOLEAN,
  popularity_score FLOAT,
  known_for_department TEXT,
  traditional_credits_count BIGINT,
  youtube_filmography_count BIGINT,
  total_filmography_count BIGINT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  clean_search TEXT := TRIM(COALESCE(p_search, ''));
  is_uuid BOOLEAN := clean_search ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_tsq tsquery := CASE
    WHEN clean_search <> '' AND NOT is_uuid THEN plainto_tsquery('simple', regexp_replace(clean_search, '[^\w\s]', ' ', 'g'))
    ELSE NULL
  END;
BEGIN
  RETURN QUERY
  WITH filtered_candidates AS (
    SELECT
      p.id,
      p.name,
      p.photo_url,
      p.is_verified,
      p.is_spotlight,
      p.popularity_score,
      p.known_for_department,
      p.created_at
    FROM public.people p
    WHERE (
      clean_search = ''
      OR (is_uuid AND p.id = clean_search::uuid)
      OR (
        NOT is_uuid AND (
          p.name ILIKE '%' || clean_search || '%'
          OR (v_tsq IS NOT NULL AND v_tsq <> ''::tsquery AND p.search_tsv @@ v_tsq)
        )
      )
    )
    AND (p_verified = 'all' OR p.is_verified = (p_verified = 'verified'))
    AND (p_spotlight = 'all' OR p.is_spotlight = (p_spotlight = 'spotlight'))
    AND (p_status = 'all' OR (
      (p_status = 'incomplete' AND (p.bio IS NULL OR p.photo_url IS NULL OR p.bio = '' OR p.photo_url = '')) OR
      (p_status = 'complete' AND (p.bio IS NOT NULL AND p.photo_url IS NOT NULL AND p.bio != '' AND p.photo_url != ''))
    ))
    ORDER BY
      CASE WHEN p_sort_col = 'popularity_score' AND p_sort_asc = FALSE THEN p.popularity_score END DESC,
      CASE WHEN p_sort_col = 'popularity_score' AND p_sort_asc = TRUE THEN p.popularity_score END ASC,
      CASE WHEN p_sort_col = 'name' AND p_sort_asc = FALSE THEN p.name END DESC,
      CASE WHEN p_sort_col = 'name' AND p_sort_asc = TRUE THEN p.name END ASC,
      CASE WHEN p_sort_col = 'created_at' AND p_sort_asc = FALSE THEN p.created_at END DESC,
      CASE WHEN p_sort_col = 'created_at' AND p_sort_asc = TRUE THEN p.created_at END ASC
    LIMIT p_limit OFFSET p_offset
  )
  SELECT
    fc.id,
    fc.name,
    fc.photo_url,
    fc.is_verified,
    fc.is_spotlight,
    fc.popularity_score::FLOAT,
    fc.known_for_department,
    (SELECT COUNT(*) FROM public.credits c WHERE c.person_id = fc.id)::BIGINT AS traditional_credits_count,
    (
      SELECT COALESCE(COUNT(*), 0)
      FROM public.channel_videos cv
      JOIN public.channels ch ON ch.id = cv.channel_id
      WHERE ch.owner_person_id = fc.id
      AND (
        (fc.known_for_department = 'Actor' AND cv.duration_seconds >= 2100) OR
        (fc.known_for_department = 'Skit Maker' AND cv.duration_seconds >= 900) OR
        (fc.known_for_department NOT IN ('Actor', 'Skit Maker') AND cv.duration_seconds >= 900)
      )
    )::BIGINT AS youtube_filmography_count,
    (
      (SELECT COUNT(*) FROM public.credits c WHERE c.person_id = fc.id) +
      (
        SELECT COALESCE(COUNT(*), 0)
        FROM public.channel_videos cv
        JOIN public.channels ch ON ch.id = cv.channel_id
        WHERE ch.owner_person_id = fc.id
        AND (
          (fc.known_for_department = 'Actor' AND cv.duration_seconds >= 2100) OR
          (fc.known_for_department = 'Skit Maker' AND cv.duration_seconds >= 900) OR
          (fc.known_for_department NOT IN ('Actor', 'Skit Maker') AND cv.duration_seconds >= 900)
        )
      )
    )::BIGINT AS total_filmography_count,
    fc.created_at
  FROM filtered_candidates fc;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_people_with_counts(text, text, text, text, boolean, integer, integer, text) TO anon, authenticated, service_role;
