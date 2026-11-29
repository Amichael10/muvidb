-- MuviDB Marketplace Phase 1: Casting & Crew Opportunities, Applications, and Equipment Rentals
-- Additive, backward-compatible migration reusing public.people, public.companies, public.films, public.casting_profiles.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Opportunities (Casting Calls, Crew Jobs, Training, Grants, Festivals)
CREATE TABLE IF NOT EXISTS public.marketplace_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  discipline TEXT NOT NULL DEFAULT 'mixed' CHECK (discipline IN ('acting', 'crew', 'mixed', 'training', 'grant', 'festival')),
  category TEXT NOT NULL DEFAULT 'casting_call' CHECK (
    category IN (
      'casting_call', 'crew_job', 'voice_over', 'commercial', 'theatre',
      'collaboration', 'internship', 'workshop', 'fellowship', 'grant', 'festival'
    )
  ),
  source_type TEXT NOT NULL DEFAULT 'native' CHECK (source_type IN ('native', 'external')),
  source_url TEXT,
  source_platform TEXT,
  original_text TEXT,
  description TEXT NOT NULL DEFAULT '',
  production_title TEXT,
  production_type TEXT DEFAULT 'feature_film',
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  company_name TEXT,
  film_id UUID REFERENCES public.films(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recruiter_name TEXT,
  country TEXT NOT NULL DEFAULT 'Nigeria',
  city TEXT,
  work_arrangement TEXT NOT NULL DEFAULT 'on_location' CHECK (work_arrangement IN ('on_location', 'remote', 'hybrid')),
  compensation_type TEXT NOT NULL DEFAULT 'undisclosed' CHECK (compensation_type IN ('paid', 'unpaid', 'stipend', 'undisclosed')),
  compensation_min BIGINT,
  compensation_max BIGINT,
  currency TEXT NOT NULL DEFAULT 'NGN',
  compensation_unit TEXT DEFAULT 'project',
  application_deadline TIMESTAMPTZ,
  audition_dates TEXT,
  production_dates TEXT,
  application_method TEXT NOT NULL DEFAULT 'muvidb' CHECK (application_method IN ('muvidb', 'external_url', 'email', 'whatsapp')),
  external_apply_url TEXT,
  apply_email TEXT,
  apply_whatsapp TEXT,
  involves_minors BOOLEAN NOT NULL DEFAULT false,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  moderation_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (moderation_status IN ('draft', 'pending_review', 'approved', 'rejected')),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'expired', 'closed', 'archived')),
  published_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ,
  fts tsvector GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce(title, '') || ' ' ||
      coalesce(description, '') || ' ' ||
      coalesce(production_title, '') || ' ' ||
      coalesce(company_name, '') || ' ' ||
      coalesce(city, '') || ' ' ||
      coalesce(country, '')
    )
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mkt_opps_status_pub ON public.marketplace_opportunities (status, moderation_status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_mkt_opps_discipline ON public.marketplace_opportunities (discipline, category);
CREATE INDEX IF NOT EXISTS idx_mkt_opps_location ON public.marketplace_opportunities (country, city);
CREATE INDEX IF NOT EXISTS idx_mkt_opps_created_by ON public.marketplace_opportunities (created_by);
CREATE INDEX IF NOT EXISTS idx_mkt_opps_fts ON public.marketplace_opportunities USING GIN (fts);

-- 2. Child Roles (Actors & Crew Positions inside one announcement)
CREATE TABLE IF NOT EXISTS public.marketplace_opportunity_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.marketplace_opportunities(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'cast' CHECK (
    department IN (
      'cast', 'writing', 'directing', 'producing', 'camera', 'sound',
      'lighting', 'editing', 'art', 'hair_makeup', 'wardrobe', 'vfx', 'production', 'other'
    )
  ),
  profession TEXT,
  description TEXT,
  playing_age_min INTEGER,
  playing_age_max INTEGER,
  languages TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  skills TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  experience_level TEXT DEFAULT 'Any',
  openings_count INTEGER NOT NULL DEFAULT 1,
  compensation_amount BIGINT,
  currency TEXT DEFAULT 'NGN',
  deadline TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mkt_roles_opp ON public.marketplace_opportunity_roles (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_mkt_roles_dept ON public.marketplace_opportunity_roles (department);

-- 3. Applications (Apply with MuviDB for Actors & Crew)
CREATE TABLE IF NOT EXISTS public.marketplace_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.marketplace_opportunities(id) ON DELETE CASCADE,
  role_id UUID REFERENCES public.marketplace_opportunity_roles(id) ON DELETE SET NULL,
  applicant_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id UUID REFERENCES public.people(id) ON DELETE SET NULL,
  casting_profile_id UUID,
  applicant_name TEXT NOT NULL,
  applicant_profession TEXT,
  cover_note TEXT,
  portfolio_url TEXT,
  showreel_url TEXT,
  cv_r2_key TEXT,
  self_tape_r2_key TEXT,
  snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted', 'under_review', 'shortlisted', 'audition_requested', 'hired', 'rejected', 'withdrawn')
  ),
  recruiter_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mkt_apps_unique_user_opp_role
  ON public.marketplace_applications (opportunity_id, COALESCE(role_id, '00000000-0000-0000-0000-000000000000'::UUID), applicant_user_id);
CREATE INDEX IF NOT EXISTS idx_mkt_apps_applicant ON public.marketplace_applications (applicant_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mkt_apps_opp ON public.marketplace_applications (opportunity_id, status);

-- 4. Saved Opportunities
CREATE TABLE IF NOT EXISTS public.marketplace_saved_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opportunity_id UUID NOT NULL REFERENCES public.marketplace_opportunities(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, opportunity_id)
);

-- 5. Equipment & Studio Listings (Listable by Admin or any Professional/Vendor)
CREATE TABLE IF NOT EXISTS public.marketplace_equipment_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  vendor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  vendor_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'camera' CHECK (
    category IN (
      'camera', 'lens', 'lighting', 'audio_sound', 'drone', 'gimbal_grip',
      'power_generator', 'monitor_recorder', 'editing_workstation', 'studio_location',
      'vehicle', 'props_costume', 'other'
    )
  ),
  title TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  description TEXT NOT NULL DEFAULT '',
  specs JSONB NOT NULL DEFAULT '{}'::JSONB,
  included_accessories TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  daily_rate_minor BIGINT NOT NULL CHECK (daily_rate_minor >= 0),
  weekly_rate_minor BIGINT,
  currency TEXT NOT NULL DEFAULT 'NGN',
  country TEXT NOT NULL DEFAULT 'Nigeria',
  city TEXT NOT NULL DEFAULT 'Lagos',
  pickup_available BOOLEAN NOT NULL DEFAULT true,
  delivery_available BOOLEAN NOT NULL DEFAULT false,
  operator_available BOOLEAN NOT NULL DEFAULT false,
  operator_daily_rate_minor BIGINT,
  photos TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  contact_whatsapp TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('draft', 'pending_review', 'approved', 'rejected')),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'paused', 'archived')),
  fts tsvector GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce(title, '') || ' ' ||
      coalesce(brand, '') || ' ' ||
      coalesce(model, '') || ' ' ||
      coalesce(description, '') || ' ' ||
      coalesce(vendor_name, '') || ' ' ||
      coalesce(city, '')
    )
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mkt_equip_status ON public.marketplace_equipment_listings (status, moderation_status, category);
CREATE INDEX IF NOT EXISTS idx_mkt_equip_city ON public.marketplace_equipment_listings (country, city);
CREATE INDEX IF NOT EXISTS idx_mkt_equip_vendor ON public.marketplace_equipment_listings (vendor_user_id);
CREATE INDEX IF NOT EXISTS idx_mkt_equip_fts ON public.marketplace_equipment_listings USING GIN (fts);

-- 6. Equipment Enquiries & Bookings (Request -> Quote -> Confirm)
CREATE TABLE IF NOT EXISTS public.marketplace_equipment_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id UUID NOT NULL REFERENCES public.marketplace_equipment_listings(id) ON DELETE CASCADE,
  requester_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  needs_operator BOOLEAN NOT NULL DEFAULT false,
  needs_delivery BOOLEAN NOT NULL DEFAULT false,
  project_note TEXT,
  quoted_total_minor BIGINT,
  currency TEXT NOT NULL DEFAULT 'NGN',
  vendor_note TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (
    status IN ('requested', 'quoted', 'accepted', 'confirmed', 'declined', 'cancelled', 'completed')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_mkt_enq_equip ON public.marketplace_equipment_enquiries (equipment_id, status);
CREATE INDEX IF NOT EXISTS idx_mkt_enq_req ON public.marketplace_equipment_enquiries (requester_user_id, created_at DESC);

-- RLS Policies
ALTER TABLE public.marketplace_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_opportunity_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_saved_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_equipment_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_equipment_enquiries ENABLE ROW LEVEL SECURITY;

-- Public read on approved + published opportunities & roles & equipment
DROP POLICY IF EXISTS "Public read published opportunities" ON public.marketplace_opportunities;
CREATE POLICY "Public read published opportunities" ON public.marketplace_opportunities
  FOR SELECT USING (
    (status = 'published' AND moderation_status = 'approved')
    OR created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Authenticated insert opportunities" ON public.marketplace_opportunities;
CREATE POLICY "Authenticated insert opportunities" ON public.marketplace_opportunities
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "Owner or admin update opportunities" ON public.marketplace_opportunities;
CREATE POLICY "Owner or admin update opportunities" ON public.marketplace_opportunities
  FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Public read roles of visible opportunities" ON public.marketplace_opportunity_roles;
CREATE POLICY "Public read roles of visible opportunities" ON public.marketplace_opportunity_roles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.marketplace_opportunities o
      WHERE o.id = opportunity_id
        AND ((o.status = 'published' AND o.moderation_status = 'approved') OR o.created_by = auth.uid())
    )
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Owner or admin manage roles" ON public.marketplace_opportunity_roles;
CREATE POLICY "Owner or admin manage roles" ON public.marketplace_opportunity_roles
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.marketplace_opportunities o WHERE o.id = opportunity_id AND o.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

-- Applications: applicant sees own; opportunity owner & admin see applicants for their opportunities
DROP POLICY IF EXISTS "Applicant or recruiter read applications" ON public.marketplace_applications;
CREATE POLICY "Applicant or recruiter read applications" ON public.marketplace_applications
  FOR SELECT TO authenticated
  USING (
    applicant_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_opportunities o WHERE o.id = opportunity_id AND o.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Authenticated insert own application" ON public.marketplace_applications;
CREATE POLICY "Authenticated insert own application" ON public.marketplace_applications
  FOR INSERT TO authenticated
  WITH CHECK (applicant_user_id = auth.uid());

DROP POLICY IF EXISTS "Applicant or recruiter update application" ON public.marketplace_applications;
CREATE POLICY "Applicant or recruiter update application" ON public.marketplace_applications
  FOR UPDATE TO authenticated
  USING (
    applicant_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_opportunities o WHERE o.id = opportunity_id AND o.created_by = auth.uid())
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Users manage own saved opportunities" ON public.marketplace_saved_opportunities;
CREATE POLICY "Users manage own saved opportunities" ON public.marketplace_saved_opportunities
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Equipment listings & enquiries
DROP POLICY IF EXISTS "Public read published equipment" ON public.marketplace_equipment_listings;
CREATE POLICY "Public read published equipment" ON public.marketplace_equipment_listings
  FOR SELECT USING (
    (status = 'published' AND moderation_status = 'approved')
    OR vendor_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Authenticated insert equipment" ON public.marketplace_equipment_listings;
CREATE POLICY "Authenticated insert equipment" ON public.marketplace_equipment_listings
  FOR INSERT TO authenticated
  WITH CHECK (vendor_user_id = auth.uid());

DROP POLICY IF EXISTS "Vendor or admin update equipment" ON public.marketplace_equipment_listings;
CREATE POLICY "Vendor or admin update equipment" ON public.marketplace_equipment_listings
  FOR UPDATE TO authenticated
  USING (
    vendor_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Participants read equipment enquiries" ON public.marketplace_equipment_enquiries;
CREATE POLICY "Participants read equipment enquiries" ON public.marketplace_equipment_enquiries
  FOR SELECT TO authenticated
  USING (
    requester_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_equipment_listings e WHERE e.id = equipment_id AND e.vendor_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

DROP POLICY IF EXISTS "Authenticated create equipment enquiry" ON public.marketplace_equipment_enquiries;
CREATE POLICY "Authenticated create equipment enquiry" ON public.marketplace_equipment_enquiries
  FOR INSERT TO authenticated
  WITH CHECK (requester_user_id = auth.uid());

DROP POLICY IF EXISTS "Participants update equipment enquiry" ON public.marketplace_equipment_enquiries;
CREATE POLICY "Participants update equipment enquiry" ON public.marketplace_equipment_enquiries
  FOR UPDATE TO authenticated
  USING (
    requester_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_equipment_listings e WHERE e.id = equipment_id AND e.vendor_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'admin_limited'))
  );

GRANT ALL ON TABLE
  public.marketplace_opportunities,
  public.marketplace_opportunity_roles,
  public.marketplace_applications,
  public.marketplace_saved_opportunities,
  public.marketplace_equipment_listings,
  public.marketplace_equipment_enquiries
TO service_role;
