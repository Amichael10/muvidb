-- Allow 'critic' in public.set_professional_preferences so Film Critics / Reviewers
-- can complete professional signup and onboarding cleanly.

create or replace function public.set_professional_preferences(p_roles text[])
returns public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user public.users;
  v_roles text[];
  v_allowed constant text[] := array[
    'actor', 'director', 'producer', 'writer', 'cinematographer',
    'editor', 'composer', 'costume_designer', 'production_designer', 'critic', 'other'
  ];
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(array_agg(distinct lower(trim(role))), '{}')
  into v_roles
  from unnest(coalesce(p_roles, '{}')) as role
  where nullif(trim(role), '') is not null;

  if cardinality(v_roles) = 0 then
    raise exception 'Select at least one professional role';
  end if;
  if exists (select 1 from unnest(v_roles) role where not (role = any(v_allowed))) then
    raise exception 'Unsupported professional role';
  end if;

  update public.users
  set account_intent = 'professional',
      professional_roles = v_roles,
      professional_onboarding_status = case
        when professional_onboarding_status = 'verified' then 'verified'
        when professional_onboarding_status = 'claim_pending' then 'claim_pending'
        else 'discovering_profile'
      end,
      role = case when role = 'fan' then 'professional'::public.user_role else role end,
      updated_at = now()
  where id = auth.uid()
  returning * into v_user;

  if v_user.id is null then raise exception 'User profile not found'; end if;
  return v_user;
end;
$$;

revoke all on function public.set_professional_preferences(text[]) from public, anon;
grant execute on function public.set_professional_preferences(text[]) to authenticated;
