-- Persist every paper-form field in save_optional_profile, and make Area / Zone optional.
-- New migration only.

create or replace function public.save_optional_profile(payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if length(coalesce(payload->>'other_names','')) > 150
    or length(coalesce(payload->>'occupation','')) > 150
    or length(coalesce(payload->>'workplace','')) > 150
    or length(coalesce(payload->>'work_address','')) > 200
    or length(coalesce(payload->>'nationality','')) > 100
    or length(coalesce(payload->>'alt_phone','')) > 30
    or length(coalesce(payload->>'email','')) > 254
    or length(coalesce(payload->>'position_held','')) > 150
    or length(coalesce(payload->>'prior_fula_org_name','')) > 150
    or length(coalesce(payload->>'private_encrypted','')) > 20000
    or jsonb_array_length(coalesce(payload->'skills','[]')) > 50
    or jsonb_array_length(coalesce(payload->'languages','[]')) > 25
    or jsonb_array_length(coalesce(payload->'serve_areas','[]')) > 25
  then
    raise exception 'Details too long';
  end if;

  update public.profiles set
    other_names = nullif(payload->>'other_names',''),
    nationality = nullif(payload->>'nationality',''),
    alt_phone = nullif(payload->>'alt_phone',''),
    email = nullif(payload->>'email',''),
    occupation = nullif(payload->>'occupation',''),
    workplace = nullif(payload->>'workplace',''),
    work_address = nullif(payload->>'work_address',''),
    education_level = nullif(payload->>'education_level',''),
    skills = array(select jsonb_array_elements_text(coalesce(payload->'skills','[]'::jsonb))),
    languages = array(select jsonb_array_elements_text(coalesce(payload->'languages','[]'::jsonb))),
    position_held = nullif(payload->>'position_held',''),
    prior_fula_org = case when coalesce(payload->>'prior_fula_org','') = '' then null else (payload->>'prior_fula_org')::boolean end,
    prior_fula_org_name = nullif(payload->>'prior_fula_org_name',''),
    heard_via = nullif(payload->>'heard_via',''),
    serve_areas = array(select jsonb_array_elements_text(coalesce(payload->'serve_areas','[]'::jsonb))),
    reads_fulfulde = case when coalesce(payload->>'reads_fulfulde','') = '' then null else (payload->>'reads_fulfulde')::boolean end,
    directory_opt_in = coalesce((payload->>'directory_opt_in')::boolean, false),
    contact_visible = coalesce((payload->>'contact_visible')::boolean, false),
    private_encrypted = payload->>'private_encrypted',
    updated_at = now()
  where id = auth.uid();
end;
$$;

revoke all on function public.save_optional_profile(jsonb) from public, anon;
grant execute on function public.save_optional_profile(jsonb) to authenticated;

-- Area / Zone is optional on the paper form; only full name, sex, district, phone and photo block submission.
create or replace function public.validate_profile() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status='PENDING' and (
    length(trim(new.full_name)) < 2
    or new.sex is null
    or new.chapter_id is null
    or new.photo_path is null
  ) then
    raise exception 'Required membership details missing';
  end if;
  return new;
end;
$$;

create or replace function public.save_registration(payload jsonb, submit boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  p public.profiles;
  dob date;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = uid for update;
  if p.status not in ('DRAFT','REJECTED') then raise exception 'Registration already submitted'; end if;
  if length(coalesce(payload->>'full_name','')) > 150 or length(coalesce(payload->>'area_zone','')) > 150 then
    raise exception 'Details too long';
  end if;
  dob := nullif(payload->>'date_of_birth','')::date;
  if dob > current_date or dob < date '1900-01-01' then raise exception 'Invalid date of birth'; end if;

  if submit then
    if length(trim(coalesce(payload->>'full_name',''))) < 2
      or payload->>'sex' not in ('Male','Female')
      or nullif(payload->>'chapter_id','') is null
      or coalesce(payload->>'photo_path','') = ''
    then
      raise exception 'Complete required details';
    end if;
    if coalesce(payload->>'terms','false') <> 'true'
      or coalesce(payload->>'privacy','false') <> 'true'
      or lower(trim(coalesce(payload->>'typed_name',''))) <> lower(trim(payload->>'full_name'))
    then
      raise exception 'Consent and matching signature are required';
    end if;
    if dob is not null and dob > (current_date - interval '18 years')::date
      and (length(trim(coalesce(payload->>'guardian_name',''))) < 2
        or coalesce(payload->>'guardian_phone','') !~ '^\+[1-9][0-9]{7,14}$'
        or coalesce(payload->>'guardian_consent','false') <> 'true')
    then
      raise exception 'Guardian consent is required';
    end if;
  end if;

  if coalesce(payload->>'photo_path','') <> ''
    and (split_part(payload->>'photo_path','/',1) <> uid::text
      or not exists (select 1 from storage.objects where bucket_id='member-photos' and name=payload->>'photo_path'))
  then
    raise exception 'Invalid photo';
  end if;

  update public.profiles set
    full_name = trim(coalesce(payload->>'full_name','')),
    sex = nullif(payload->>'sex',''),
    category = coalesce(payload->>'category','Ordinary'),
    chapter_id = nullif(payload->>'chapter_id','')::uuid,
    area_zone = nullif(trim(coalesce(payload->>'area_zone','')),''),
    date_of_birth = dob,
    photo_path = nullif(payload->>'photo_path',''),
    status = case when submit then 'PENDING' else 'DRAFT' end,
    rejection_reason = null,
    updated_at = now()
  where id = uid;

  if submit then
    insert into public.consent_records(
      member_id, version, typed_name, accepted_terms, accepted_privacy, declaration,
      guardian_name, guardian_phone, guardian_consent
    ) values (
      uid, '2026-12-v1', payload->>'typed_name', true, true,
      'I declare that the information above is true and correct. I agree to abide by the constitution, rules and regulations of Duah Jaabi, to promote unity, culture and progress, and to pay my dues as required.',
      nullif(payload->>'guardian_name',''), nullif(payload->>'guardian_phone',''),
      coalesce((payload->>'guardian_consent')::boolean, false)
    );
  end if;
  return uid;
end;
$$;
