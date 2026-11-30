-- Add poster_url to marketplace_opportunities so casting calls can display flyers/posters on cards & detail pages.
alter table public.marketplace_opportunities
  add column if not exists poster_url text;

update public.marketplace_opportunities
set poster_url = source_url
where poster_url is null
  and source_url ~* '\.(webp|png|jpe?g|gif|avif)(\?|$)';
