-- Explicit table-level GRANTs for newly added tables.
-- In this database default privileges are revoked, so RLS policies alone
-- result in `42501: permission denied for table ...` without explicit GRANTs.
-- RLS policies remain the real row-level access control:
--   blog_posts:
--     SELECT -> status = 'published' (or admin)
--     INSERT/UPDATE/DELETE -> admin (or service_role)
--   person_commercials:
--     SELECT -> status = 'published' (or owner / admin)
--     INSERT/UPDATE/DELETE -> claimed owner (people.claimed_by = auth.uid()) or admin (or service_role)

grant select on public.blog_posts to anon;
grant select, insert, update, delete on public.blog_posts to authenticated;
grant all on public.blog_posts to service_role;

grant select on public.person_commercials to anon;
grant select, insert, update, delete on public.person_commercials to authenticated;
grant all on public.person_commercials to service_role;
