-- Add standalone Creator Link customization columns to critics so critics
-- explicitly choose a handle, theme preset, and publish their Creator Link.

alter table public.critics
  add column if not exists desk_theme text not null default 'heritage',
  add column if not exists creator_link_published boolean not null default false;

update public.critics
set creator_link_published = true
where tier = 'flagship' and creator_link_published = false;
