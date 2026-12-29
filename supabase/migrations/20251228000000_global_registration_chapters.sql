-- Global registration: International (Diaspora) chapter, country of residence,
-- server-side chapter assignment, and audited super-admin chapter creation.

insert into public.chapters (name, region, branch_code)
values ('International (Diaspora)', 'International', 'INT')
on conflict (branch_code) do nothing;

alter table public.chapters
  add column if not exists international boolean not null default false;

update public.chapters set international = true where branch_code = 'INT';

-- Chapter rows are managed only through the audited RPC below.
revoke insert, update, delete on public.chapters from anon, authenticated;

alter table public.profiles
  add column if not exists country_of_residence text check (length(country_of_residence) <= 100),
  add column if not exists residence_district text check (length(residence_district) <= 150),
  add column if not exists residence_region text check (length(residence_region) <= 150);

create or replace function public.member_chapter_for_country(p_country text, p_chapter_id uuid)
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  c public.chapters;
begin
  if p_country is null or length(trim(p_country)) < 2 then
    raise exception 'Choose your country of residence';
  end if;
  if lower(trim(p_country)) = 'sierra leone' then
    select * into c from public.chapters
      where id = p_chapter_id and international = false;
    if not found then
      raise exception 'Sierra Leone members must choose one of the 16 district chapters';
    end if;
    return c.id;
  end if;
  select * into c from public.chapters where international = true order by branch_code limit 1;
  if not found then
    raise exception 'International chapter is not available';
  end if;
  return c.id;
end;
$$;

revoke all on function public.member_chapter_for_country(text, uuid) from public, anon;
grant execute on function public.member_chapter_for_country(text, uuid) to authenticated, service_role;

-- Audited chapter creation for future country/city chapters without code changes.
create or replace function public.create_chapter(
  p_name text,
  p_region text,
  p_branch_code text,
  p_reason text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  if coalesce(auth.jwt()->>'aal','') <> 'aal2'
    or not exists (
      select 1 from public.user_roles
      where user_id = uid and role = 'super_admin'
    )
  then
    raise exception 'Super administrator with second factor required';
  end if;
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(p_name)) > 100
    or length(trim(coalesce(p_region,''))) < 2 or length(trim(p_region)) > 100
    or coalesce(p_branch_code,'') !~ '^[A-Z0-9]{2,8}$'
  then
    raise exception 'Chapter name, region or country, and branch code are invalid';
  end if;
  insert into public.chapters (name, region, branch_code)
  values (trim(p_name), trim(p_region), upper(trim(p_branch_code)))
  returning id into new_id;
  insert into public.audit_logs (actor_id, chapter_id, action, record_id, reason)
  values (uid, new_id, 'chapter:INSERT', new_id, left(coalesce(p_reason,''), 500));
  return new_id;
end;
$$;

revoke all on function public.create_chapter(text, text, text, text) from public, anon;
grant execute on function public.create_chapter(text, text, text, text) to authenticated, service_role;

-- Persist country of residence and free-text District/Region, and keep the
-- chapter assignment authoritative on the server for public registration.
create or replace function public.save_optional_profile(payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  country text := nullif(trim(coalesce(payload->>'country_of_residence','')), '');
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if country is not null then
    -- Validate and compute the chapter before updating anything.
    perform public.member_chapter_for_country(country, nullif(payload->>'chapter_id','')::uuid);
  end if;
  update public.profiles set
    country_of_residence = country,
    residence_district = nullif(trim(coalesce(payload->>'residence_district','')), ''),
    residence_region = nullif(trim(coalesce(payload->>'residence_region','')), ''),
    chapter_id = case when country is not null
      then public.member_chapter_for_country(country, nullif(payload->>'chapter_id','')::uuid)
      else chapter_id end,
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
  country text := nullif(trim(coalesce(payload->>'country_of_residence','')), '');
  chosen_chapter uuid;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = uid for update;
  if p.status not in ('DRAFT','REJECTED') then raise exception 'Registration already submitted'; end if;
  if length(coalesce(payload->>'full_name','')) > 150
    or length(coalesce(payload->>'area_zone','')) > 150
    or length(coalesce(country,'')) > 100
    or length(coalesce(payload->>'residence_district','')) > 150
    or length(coalesce(payload->>'residence_region','')) > 150
  then
    raise exception 'Details too long';
  end if;
  dob := nullif(payload->>'date_of_birth','')::date;
  if dob > current_date or dob < date '1900-01-01' then raise exception 'Invalid date of birth'; end if;

  if submit then
    if length(trim(coalesce(payload->>'full_name',''))) < 2
      or payload->>'sex' not in ('Male','Female')
      or country is null
      or coalesce(payload->>'photo_path','') = ''
    then
      raise exception 'Complete required details';
    end if;
    chosen_chapter := public.member_chapter_for_country(country, nullif(payload->>'chapter_id','')::uuid);
  elsif country is not null then
    chosen_chapter := public.member_chapter_for_country(country, nullif(payload->>'chapter_id','')::uuid);
  else
    chosen_chapter := nullif(payload->>'chapter_id','')::uuid;
  end if;

  if submit then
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
    country_of_residence = country,
    residence_district = nullif(trim(coalesce(payload->>'residence_district','')), ''),
    residence_region = nullif(trim(coalesce(payload->>'residence_region','')), ''),
    chapter_id = chosen_chapter,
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

revoke all on function public.save_registration(jsonb,boolean) from public, anon;
grant execute on function public.save_registration(jsonb,boolean) to authenticated;
