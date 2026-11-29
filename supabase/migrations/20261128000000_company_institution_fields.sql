-- Add editable institution & academy fields to public.companies
-- All fields default to NULL so no synthetic/assumed data is ever shown.

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS affiliated_studio text,
  ADD COLUMN IF NOT EXISTS founder_name text,
  ADD COLUMN IF NOT EXISTS alumni_count text,
  ADD COLUMN IF NOT EXISTS alumni_box_office text,
  ADD COLUMN IF NOT EXISTS prospectus_url text,
  ADD COLUMN IF NOT EXISTS campus_note text,
  ADD COLUMN IF NOT EXISTS faculties jsonb,
  ADD COLUMN IF NOT EXISTS accreditations jsonb;
