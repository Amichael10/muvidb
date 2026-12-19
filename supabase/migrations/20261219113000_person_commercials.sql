-- Commercials & Brand Work for claimed professional profiles.
-- Kept separate from public.films so TVCs/adverts never inflate film_count,
-- box office, or movie search/sitemaps. Follows the Notify & Sync model:
-- entries display immediately once added by the claimed owner, and admins
-- can flag/remove if needed.

create table if not exists public.person_commercials (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  brand text not null,
  title text not null,
  role text not null,
  year integer,
  agency_or_production text,
  media_type text not null default 'video' check (media_type in ('video', 'print', 'billboard', 'radio', 'digital')),
  media_url text,
  thumbnail_url text,
  description text,
  is_featured boolean not null default false,
  status text not null default 'published' check (status in ('published', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_person_commercials_person_status
  on public.person_commercials (person_id, status, is_featured desc, year desc nulls last);

alter table public.person_commercials enable row level security;

drop policy if exists "Public can read published person commercials" on public.person_commercials;
create policy "Public can read published person commercials"
  on public.person_commercials
  for select
  using (status = 'published');

drop policy if exists "Owners can view their own commercials" on public.person_commercials;
create policy "Owners can view their own commercials"
  on public.person_commercials
  for select
  to authenticated
  using (
    exists (
      select 1 from public.people p
      where p.id = person_id and p.claimed_by = auth.uid()
    )
  );

drop policy if exists "Owners can insert their own commercials" on public.person_commercials;
create policy "Owners can insert their own commercials"
  on public.person_commercials
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.people p
      where p.id = person_id and p.claimed_by = auth.uid()
    )
  );

drop policy if exists "Owners can update their own commercials" on public.person_commercials;
create policy "Owners can update their own commercials"
  on public.person_commercials
  for update
  to authenticated
  using (
    exists (
      select 1 from public.people p
      where p.id = person_id and p.claimed_by = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.people p
      where p.id = person_id and p.claimed_by = auth.uid()
    )
  );

drop policy if exists "Owners can delete their own commercials" on public.person_commercials;
create policy "Owners can delete their own commercials"
  on public.person_commercials
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.people p
      where p.id = person_id and p.claimed_by = auth.uid()
    )
  );

drop policy if exists "Admins can manage all person commercials" on public.person_commercials;
create policy "Admins can manage all person commercials"
  on public.person_commercials
  for all
  to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = auth.uid() and u.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.users u
      where u.id = auth.uid() and u.role = 'admin'
    )
  );

grant select on public.person_commercials to anon, authenticated;
grant insert, update, delete on public.person_commercials to authenticated;
