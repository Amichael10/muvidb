-- Outreach Eligibility & Permanent Exclusion Controls
-- Prevents non-film professionals (professors, doctors, dancers, politicians, etc.)
-- and one-time cameos from being re-selected into Instagram DM outreach batches.

ALTER TABLE public.people
  ADD COLUMN IF NOT EXISTS outreach_excluded boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS outreach_excluded_reason text;

CREATE INDEX IF NOT EXISTS people_outreach_eligible_idx
  ON public.people (film_count, outreach_excluded)
  WHERE instagram_url IS NOT NULL AND claimed_by IS NULL AND outreach_excluded = false;

-- Pre-exclude known non-film one-timer surfaced in review (Kaffy Dance / Kafayat Oluwatoyin Shafau)
UPDATE public.people
SET
  outreach_excluded = true,
  outreach_excluded_reason = 'Non-film primary profession (dancer/choreographer, one-timer)'
WHERE lower(slug) LIKE 'kafayat-oluwatoyin-shafau%'
   OR lower(name) LIKE '%kafayat%shafau%'
   OR lower(name) = 'kaffy';

INSERT INTO public.artist_outreach (person_id, status, notes, updated_at)
SELECT id, 'skipped', 'Excluded: Non-film primary profession (one-timer)', now()
FROM public.people
WHERE outreach_excluded = true
ON CONFLICT (person_id) DO UPDATE
SET
  status = 'skipped',
  notes = COALESCE(artist_outreach.notes, EXCLUDED.notes),
  updated_at = now();
