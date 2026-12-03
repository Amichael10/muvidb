-- Store structured Education, Film Academy, and Apprenticeship/Mentorship entries on casting_profiles

ALTER TABLE public.casting_profiles
  ADD COLUMN IF NOT EXISTS education_training JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.casting_profiles.education_training IS
  'Array of training items: { id, type: academy|university|apprenticeship|workshop, institution_or_mentor, company_id?, company_slug?, program_or_focus?, year? }.';
