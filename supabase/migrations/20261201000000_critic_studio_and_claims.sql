-- Critic Studio: critic ownership, emerging vs flagship tier, shop/services, and critic claims.

alter table public.critics
  add column if not exists claimed_by uuid references public.users(id) on delete set null,
  add column if not exists tier text not null default 'flagship' check (tier in ('flagship', 'emerging')),
  add column if not exists tagline text,
  add column if not exists beats text[] not null default '{}',
  add column if not exists booking_email text,
  add column if not exists booking_whatsapp text,
  add column if not exists services jsonb not null default '[]'::jsonb,
  add column if not exists custom_links jsonb not null default '[]'::jsonb,
  add column if not exists instagram_url text,
  add column if not exists twitter_url text,
  add column if not exists youtube_url text,
  add column if not exists tiktok_url text;

create index if not exists critics_claimed_by_idx on public.critics(claimed_by) where claimed_by is not null;
create index if not exists critics_tier_idx on public.critics(tier);

create table if not exists public.critic_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  critic_id uuid not null references public.critics(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  verification_status text not null default 'awaiting_contact' check (
    verification_status in ('awaiting_contact', 'contacted', 'confirmed', 'verified', 'rejected')
  ),
  social_platform text check (social_platform in ('instagram', 'x', 'tiktok', 'facebook', 'youtube')),
  social_handle text,
  social_url text,
  verification_code text not null default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  assigned_tier text check (assigned_tier in ('flagship', 'emerging')),
  note text,
  reviewer_note text,
  rejection_reason text,
  contacted_at timestamptz,
  verified_at timestamptz,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists critic_claims_user_idx on public.critic_claims(user_id, status);
create index if not exists critic_claims_critic_idx on public.critic_claims(critic_id, status);
create index if not exists critic_claims_status_idx on public.critic_claims(status, created_at);

alter table public.critic_claims enable row level security;

drop policy if exists "Users read own critic claims" on public.critic_claims;
create policy "Users read own critic claims" on public.critic_claims
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Users create own critic claims" on public.critic_claims;
create policy "Users create own critic claims" on public.critic_claims
  for insert to authenticated
  with check (user_id = auth.uid());

-- Allow claimed critics to update their own critic record and manage their own reviews directly (no gatekeeping)
drop policy if exists "Claimed critics update own profile" on public.critics;
create policy "Claimed critics update own profile" on public.critics
  for update to authenticated
  using (claimed_by = auth.uid() or public.is_admin())
  with check (claimed_by = auth.uid() or public.is_admin());

drop policy if exists "Claimed critics insert own reviews" on public.critic_reviews;
create policy "Claimed critics insert own reviews" on public.critic_reviews
  for insert to authenticated
  with check (
    public.is_admin() or exists (
      select 1 from public.critics c
      where c.id = critic_reviews.critic_id and c.claimed_by = auth.uid()
    )
  );

drop policy if exists "Claimed critics update own reviews" on public.critic_reviews;
create policy "Claimed critics update own reviews" on public.critic_reviews
  for update to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.critics c
      where c.id = critic_reviews.critic_id and c.claimed_by = auth.uid()
    )
  )
  with check (
    public.is_admin() or exists (
      select 1 from public.critics c
      where c.id = critic_reviews.critic_id and c.claimed_by = auth.uid()
    )
  );

drop policy if exists "Claimed critics delete own reviews" on public.critic_reviews;
create policy "Claimed critics delete own reviews" on public.critic_reviews
  for delete to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.critics c
      where c.id = critic_reviews.critic_id and c.claimed_by = auth.uid()
    )
  );
