-- MuviDB Journal / Blog Posts table for automated, non-templated editorial articles
create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text,
  excerpt text not null,
  content_markdown text not null,
  category text not null check (category in ('box_office', 'streaming', 'cinema', 'spotlight', 'stage', 'news')),
  angle_key text not null,
  cover_image_url text,
  seo_title text,
  seo_description text,
  source_facts jsonb not null default '{}'::jsonb,
  related_entities jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'published', 'skipped')),
  published_at timestamptz,
  telegram_message_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blog_posts_status_published
  on public.blog_posts (status, published_at desc nulls last);

create index if not exists idx_blog_posts_created
  on public.blog_posts (created_at desc);

alter table public.blog_posts enable row level security;

drop policy if exists "Public can read published blog posts" on public.blog_posts;
create policy "Public can read published blog posts"
  on public.blog_posts
  for select
  using (status = 'published');

drop policy if exists "Admins can manage blog posts" on public.blog_posts;
create policy "Admins can manage blog posts"
  on public.blog_posts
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
