-- Professional Self-Service ("Notify & Sync" + 24-Hour Admin Revert) & Credit Suppressions

-- 1. Persistent suppression list so automated scrapers/harvesters do not re-add credits
--    that a verified/claimed professional explicitly removed from their own filmography.
CREATE TABLE IF NOT EXISTS public.actor_credit_suppressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  film_id uuid NOT NULL REFERENCES public.films(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'actor',
  reason text,
  suppressed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS actor_credit_suppressions_unique_norm
  ON public.actor_credit_suppressions (person_id, film_id, lower(trim(role)));

CREATE INDEX IF NOT EXISTS actor_credit_suppressions_person_idx
  ON public.actor_credit_suppressions (person_id);

CREATE INDEX IF NOT EXISTS actor_credit_suppressions_film_idx
  ON public.actor_credit_suppressions (film_id);

ALTER TABLE public.actor_credit_suppressions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and owners read credit suppressions" ON public.actor_credit_suppressions;
CREATE POLICY "Admins and owners read credit suppressions"
  ON public.actor_credit_suppressions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.actor_profile_access apa
      WHERE apa.person_id = actor_credit_suppressions.person_id
        AND apa.user_id = auth.uid()
        AND apa.status = 'active'
    )
  );

-- 2. Extend actor_credit_requests with 24h auto-publish audit columns and wider checks
ALTER TABLE public.actor_credit_requests
  ADD COLUMN IF NOT EXISTS previous_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS review_mode text NOT NULL DEFAULT 'moderated',
  ADD COLUMN IF NOT EXISTS auto_published_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_email_sent_at timestamptz;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'actor_credit_requests'
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) ILIKE '%request_type%'
        OR pg_get_constraintdef(c.oid) ILIKE '%status%'
        OR c.conname = 'actor_credit_requests_shape_check'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.actor_credit_requests DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.actor_credit_requests
  ADD CONSTRAINT actor_credit_requests_request_type_check
    CHECK (request_type IN ('add_existing', 'add_new_film', 'remove', 'edit')),
  ADD CONSTRAINT actor_credit_requests_status_check
    CHECK (status IN ('submitted', 'in_review', 'needs_information', 'auto_published', 'approved', 'rejected', 'reverted', 'withdrawn')),
  ADD CONSTRAINT actor_credit_requests_review_mode_check
    CHECK (review_mode IN ('moderated', 'auto_24h')),
  ADD CONSTRAINT actor_credit_requests_shape_check
    CHECK (
      (request_type = 'add_existing' AND film_id IS NOT NULL)
      OR (request_type = 'add_new_film' AND proposed_film IS NOT NULL)
      OR request_type IN ('remove', 'edit')
    ) NOT VALID;

CREATE INDEX IF NOT EXISTS actor_credit_requests_auto_published_idx
  ON public.actor_credit_requests (status, review_deadline_at)
  WHERE status = 'auto_published';

-- 3. Extend contributions with 24h auto-publish audit columns and wider type/status checks
ALTER TABLE public.contributions
  ADD COLUMN IF NOT EXISTS previous_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS review_mode text NOT NULL DEFAULT 'moderated',
  ADD COLUMN IF NOT EXISTS auto_published_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_email_sent_at timestamptz;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'contributions'
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) ILIKE '%status%'
        OR pg_get_constraintdef(c.oid) ILIKE '%type%'
        OR pg_get_constraintdef(c.oid) ILIKE '%review_mode%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.contributions DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.contributions
  ADD CONSTRAINT contributions_status_check
    CHECK (status IN ('pending', 'auto_published', 'approved', 'rejected', 'reverted')),
  ADD CONSTRAINT contributions_type_check
    CHECK (type IN (
      'new_person',
      'new_film',
      'new_channel',
      'new_company',
      'edit_person',
      'edit_film',
      'edit_play',
      'edit_credit',
      'stage_credit',
      'report_link',
      'report_channel',
      'report_play'
    )),
  ADD CONSTRAINT contributions_review_mode_check
    CHECK (review_mode IN ('moderated', 'auto_24h'));

CREATE INDEX IF NOT EXISTS contributions_auto_published_idx
  ON public.contributions (status, review_deadline_at)
  WHERE status = 'auto_published';
