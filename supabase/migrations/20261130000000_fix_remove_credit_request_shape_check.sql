-- Allow remove credit requests to survive ON DELETE SET NULL on credit_id
-- when the referenced credit is deleted during approval.

alter table public.actor_credit_requests
  drop constraint if exists actor_credit_requests_shape_check;

alter table public.actor_credit_requests
  add constraint actor_credit_requests_shape_check check (
    (request_type = 'add_existing' and film_id is not null and credit_id is null and nullif(trim(role), '') is not null and proposed_film is null)
    or
    (request_type = 'add_new_film' and film_id is null and credit_id is null and nullif(trim(role), '') is not null and proposed_film is not null)
    or
    (request_type = 'remove' and proposed_film is null and nullif(trim(note), '') is not null and (credit_id is not null or status = 'approved'))
  );

create or replace function public.review_actor_credit_request(
  p_request_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.actor_credit_requests%rowtype;
  v_film_id uuid;
  v_credit_id uuid;
  v_film jsonb;
  v_title text;
  v_role text;
  v_billing integer;
begin
  if not exists (
    select 1 from public.users where id = p_admin_id and role = 'admin'::user_role
  ) then
    raise exception 'Full admin access required';
  end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Invalid decision'; end if;

  select * into v_request
  from public.actor_credit_requests
  where id = p_request_id
  for update;

  if v_request.id is null then raise exception 'Request not found'; end if;
  if v_request.status not in ('submitted', 'in_review', 'needs_information') then
    raise exception 'Request is no longer reviewable';
  end if;

  if p_decision = 'reject' then
    update public.actor_credit_requests set
      status = 'rejected', rejection_reason = nullif(trim(p_note), ''),
      reviewer_note = nullif(trim(p_note), ''), reviewed_by = p_admin_id,
      reviewed_at = now(), updated_at = now()
    where id = v_request.id;
    return jsonb_build_object('request_id', v_request.id, 'status', 'rejected');
  end if;

  if v_request.request_type = 'remove' then
    select film_id into v_film_id from public.credits
    where id = v_request.credit_id and person_id = v_request.person_id for update;
    if v_film_id is null then raise exception 'Credit no longer exists for this actor'; end if;

    -- Mark approved before deleting the credit so ON DELETE SET NULL on credit_id
    -- satisfies actor_credit_requests_shape_check.
    update public.actor_credit_requests set
      status = 'approved', reviewer_note = nullif(trim(p_note), ''),
      reviewed_by = p_admin_id, reviewed_at = now(),
      applied_film_id = v_film_id, applied_credit_id = null,
      updated_at = now()
    where id = v_request.id;

    delete from public.credits where id = v_request.credit_id and person_id = v_request.person_id;
  else
    v_role := lower(trim(v_request.role));
    if v_role = '' then raise exception 'Role is required'; end if;

    if v_request.request_type = 'add_existing' then
      v_film_id := v_request.film_id;
    else
      v_film := v_request.proposed_film;
      v_title := nullif(trim(v_film->>'title'), '');
      if v_title is null then raise exception 'Film title is required'; end if;

      if exists (
        select 1 from public.films
        where lower(trim(title)) = lower(v_title)
          and coalesce(year, 0) = coalesce(nullif(v_film->>'year', '')::integer, 0)
      ) then
        raise exception 'A film with this title and year already exists; attach the request to that film first';
      end if;

      insert into public.films (
        title, content_type, year, release_type, synopsis, genres,
        runtime_minutes, language, languages, countries, release_date,
        nfvcb_rating, youtube_watch_url, trailer_youtube_id, poster_url,
        status, source, needs_review, is_published
      ) values (
        v_title,
        coalesce(nullif(v_film->>'content_type', ''), 'movie'),
        nullif(v_film->>'year', '')::integer,
        nullif(v_film->>'release_type', ''),
        nullif(trim(v_film->>'synopsis'), ''),
        case when jsonb_typeof(v_film->'genres') = 'array' then array(select jsonb_array_elements_text(v_film->'genres')) else null end,
        nullif(v_film->>'runtime_minutes', '')::integer,
        nullif(trim(v_film->>'language'), ''),
        case when nullif(trim(v_film->>'language'), '') is not null then string_to_array(v_film->>'language', ',') else null end,
        case when jsonb_typeof(v_film->'countries') = 'array' then array(select jsonb_array_elements_text(v_film->'countries')) else null end,
        nullif(v_film->>'release_date', '')::date,
        nullif(v_film->>'nfvcb_rating', '')::nfvcb_rating,
        nullif(trim(v_film->>'youtube_watch_url'), ''),
        nullif(trim(v_film->>'trailer_youtube_id'), ''),
        nullif(trim(v_film->>'poster_url'), ''),
        case when v_film->>'release_type' = 'unreleased'
          or coalesce(nullif(v_film->>'year', '')::integer, extract(year from now())::integer) > extract(year from now())::integer
          then 'upcoming'::film_status else 'released'::film_status end,
        'actor_submission', true, true
      ) returning id into v_film_id;
    end if;

    if not exists (select 1 from public.films where id = v_film_id) then
      raise exception 'Film not found';
    end if;
    if exists (
      select 1 from public.credits
      where film_id = v_film_id and person_id = v_request.person_id and lower(trim(role)) = v_role
    ) then
      raise exception 'This actor already has the requested role on the film';
    end if;

    select coalesce(max(billing_order), 0) + 1 into v_billing
    from public.credits where film_id = v_film_id;

    insert into public.credits (
      film_id, person_id, role, character_name, billing_order, source
    ) values (
      v_film_id, v_request.person_id, v_role,
      nullif(trim(v_request.character_name), ''), v_billing, 'actor_claim'
    ) returning id into v_credit_id;

    update public.actor_credit_requests set
      status = 'approved', reviewer_note = nullif(trim(p_note), ''),
      reviewed_by = p_admin_id, reviewed_at = now(),
      applied_film_id = v_film_id, applied_credit_id = v_credit_id,
      updated_at = now()
    where id = v_request.id;
  end if;

  return jsonb_build_object(
    'request_id', v_request.id, 'status', 'approved',
    'film_id', v_film_id, 'credit_id', v_credit_id
  );
end;
$$;
