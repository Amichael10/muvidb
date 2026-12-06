-- =============================================================================
-- Fast Classic Indexed Films Search (isolated in its own transaction to
-- avoid cross-table lock ordering conflicts with `public.people`).
-- =============================================================================

ALTER TABLE public.films
  ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' || coalesce(original_title, '') || ' ' || coalesce(replace(slug, '-', ' '), '')
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS films_search_tsv_idx
  ON public.films USING gin (search_tsv);

CREATE INDEX IF NOT EXISTS films_lower_title_idx
  ON public.films (lower(title) text_pattern_ops);

CREATE INDEX IF NOT EXISTS films_original_title_trgm
  ON public.films USING gin (original_title extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS films_slug_trgm
  ON public.films USING gin (slug extensions.gin_trgm_ops);

GRANT SELECT (search_tsv) ON public.films TO anon;

-- ---------------------------------------------------------------------------
-- Single-round-trip indexed films search RPC (`search_films_fast`)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_films_fast(
  q text,
  lim int DEFAULT 48
)
RETURNS TABLE (
  id uuid,
  slug text,
  title text,
  poster_url text,
  backdrop_url text,
  year integer,
  language text,
  runtime_minutes integer,
  view_count integer,
  average_rating double precision,
  liked_percent double precision,
  audience_rating double precision,
  tmdb_rating double precision,
  nfvcb_rating text,
  content_type text,
  youtube_watch_url text,
  release_type text,
  streaming_links jsonb,
  source text,
  countries text[],
  genres text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := trim(coalesce(q, ''));
  v_folded text := lower(v_raw);
  v_tsq tsquery;
  v_prefix text := regexp_replace(v_folded, '([%_\\])', '\\\1', 'g') || '%';
  v_lim int := greatest(1, least(coalesce(lim, 48), 100));
  v_is_admin boolean := public.is_admin();
BEGIN
  IF length(v_folded) < 2 THEN
    RETURN;
  END IF;

  v_tsq := plainto_tsquery('simple', regexp_replace(v_raw, '[^\w\s]', ' ', 'g'));

  RETURN QUERY
  WITH matches AS (
    -- 1. Exact lowercase title (B-tree <1ms)
    SELECT f.id, 1000 AS prio
    FROM public.films f
    WHERE lower(f.title) = v_folded
      AND (f.is_published OR v_is_admin)

    UNION ALL

    -- 2. Prefix title (B-tree range scan)
    (
      SELECT f.id, 800 AS prio
      FROM public.films f
      WHERE lower(f.title) LIKE v_prefix
        AND (f.is_published OR v_is_admin)
      LIMIT 80
    )

    UNION ALL

    -- 3. Full-Text inverted index across title + original_title + slug
    (
      SELECT f.id, 600 AS prio
      FROM public.films f
      WHERE v_tsq <> ''::tsquery
        AND f.search_tsv @@ v_tsq
        AND (f.is_published OR v_is_admin)
      LIMIT 120
    )

    UNION ALL

    -- 4. Substring match on title via GIN trigram index (for partials >= 3 chars)
    (
      SELECT f.id, 450 AS prio
      FROM public.films f
      WHERE length(v_raw) >= 3
        AND f.title ILIKE '%' || v_raw || '%'
        AND (f.is_published OR v_is_admin)
      LIMIT 80
    )

    UNION ALL

    -- 5. Typo-tolerant trigram similarity fallback
    (
      SELECT f.id, 250 AS prio
      FROM public.films f
      WHERE length(v_raw) >= 4
        AND f.title % v_raw
        AND (f.is_published OR v_is_admin)
      LIMIT 40
    )
  ),
  ranked_ids AS (
    SELECT m.id, max(m.prio) AS best_prio
    FROM matches m
    GROUP BY m.id
  )
  SELECT
    f.id,
    f.slug,
    f.title,
    f.poster_url,
    f.backdrop_url,
    f.year::integer,
    f.language,
    f.runtime_minutes::integer,
    f.view_count::integer,
    f.average_rating::double precision,
    f.liked_percent::double precision,
    f.audience_rating::double precision,
    f.tmdb_rating::double precision,
    f.nfvcb_rating::text,
    f.content_type,
    f.youtube_watch_url,
    f.release_type,
    f.streaming_links,
    f.source,
    f.countries,
    COALESCE(
      NULLIF(ARRAY(
        SELECT g.name
        FROM public.film_genres fg
        JOIN public.genres g ON g.id = fg.genre_id
        WHERE fg.film_id = f.id
      ), '{}'::text[]),
      f.genres,
      '{}'::text[]
    ) AS genres
  FROM ranked_ids r
  JOIN public.films f ON f.id = r.id
  WHERE (f.source IS DISTINCT FROM 'mubi' OR 'Nigeria' = ANY(coalesce(f.countries, '{}'::text[])))
  ORDER BY
    r.best_prio DESC,
    f.view_count DESC NULLS LAST,
    f.year DESC NULLS LAST,
    f.title ASC
  LIMIT v_lim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_films_fast(text, int) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Fix search_films_fuzzy (`permission denied` 42501 after column grants)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.search_films_fuzzy(text, int);
CREATE OR REPLACE FUNCTION public.search_films_fuzzy(q text, lim int DEFAULT 20)
RETURNS TABLE (
  id uuid,
  slug text,
  title text,
  poster_url text,
  backdrop_url text,
  year integer,
  language text,
  runtime_minutes integer,
  view_count integer,
  average_rating double precision,
  liked_percent double precision,
  audience_rating double precision,
  tmdb_rating double precision,
  nfvcb_rating text,
  content_type text,
  youtube_watch_url text,
  release_type text,
  streaming_links jsonb,
  source text,
  countries text[],
  genres text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_raw text := trim(coalesce(q, ''));
  v_lim int := greatest(1, least(coalesce(lim, 20), 50));
  v_is_admin boolean := public.is_admin();
BEGIN
  IF length(v_raw) < 3 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    f.id, f.slug, f.title, f.poster_url, f.backdrop_url, f.year::integer,
    f.language, f.runtime_minutes::integer, f.view_count::integer,
    f.average_rating::double precision, f.liked_percent::double precision,
    f.audience_rating::double precision, f.tmdb_rating::double precision,
    f.nfvcb_rating::text, f.content_type, f.youtube_watch_url,
    f.release_type, f.streaming_links, f.source, f.countries,
    COALESCE(f.genres, '{}'::text[]) AS genres
  FROM public.films f
  WHERE f.title % v_raw
    AND (f.is_published OR v_is_admin)
  ORDER BY similarity(f.title, v_raw) DESC, f.view_count DESC NULLS LAST
  LIMIT v_lim;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_films_fuzzy(text, int) TO anon, authenticated, service_role;
