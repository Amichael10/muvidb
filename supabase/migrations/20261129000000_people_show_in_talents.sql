-- Option A opt-out toggle for Industry Talents (/talents) directory
ALTER TABLE public.people
  ADD COLUMN IF NOT EXISTS show_in_talents boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.people.show_in_talents IS
  'When true (default), claimed 100%-complete profiles appear in the /talents directory. Setting false hides the profile from /talents without affecting /people or credits.';
