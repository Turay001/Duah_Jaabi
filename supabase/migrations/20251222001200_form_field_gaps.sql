-- Paper-form gap fields (from docs/form-field-map.md). Keep existing columns.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS nationality text,
  ADD COLUMN IF NOT EXISTS alt_phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS workplace text,
  ADD COLUMN IF NOT EXISTS work_address text,
  ADD COLUMN IF NOT EXISTS position_held text,
  ADD COLUMN IF NOT EXISTS prior_fula_org boolean,
  ADD COLUMN IF NOT EXISTS prior_fula_org_name text,
  ADD COLUMN IF NOT EXISTS serve_areas text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reads_fulfulde boolean,
  ADD COLUMN IF NOT EXISTS form_date date;

-- area_zone should be optional (form does not mark required; owner spec blocking list excludes it)
ALTER TABLE public.profiles ALTER COLUMN area_zone DROP NOT NULL;
ALTER TABLE public.profiles ALTER COLUMN area_zone SET DEFAULT '';

-- Update profile validation trigger: do not require area_zone for PENDING.
CREATE OR REPLACE FUNCTION public.validate_profile()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'PENDING' AND (
    length(trim(NEW.full_name)) < 2 OR
    NEW.sex IS NULL OR
    NEW.chapter_id IS NULL OR
    NEW.photo_path IS NULL
  ) THEN
    RAISE EXCEPTION 'Required membership details missing';
  END IF;
  RETURN NEW;
END;
$$;

-- Extend optional profile save to include new paper-form fields.
CREATE OR REPLACE FUNCTION public.save_optional_profile(payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(coalesce(payload->>'other_names','')) > 150
    OR length(coalesce(payload->>'occupation','')) > 150
    OR length(coalesce(payload->>'nationality','')) > 100
    OR length(coalesce(payload->>'alt_phone','')) > 30
    OR length(coalesce(payload->>'email','')) > 254
    OR length(coalesce(payload->>'workplace','')) > 150
    OR length(coalesce(payload->>'work_address','')) > 200
    OR length(coalesce(payload->>'position_held','')) > 150
    OR length(coalesce(payload->>'prior_fula_org_name','')) > 150
    OR length(coalesce(payload->>'heard_via','')) > 100
    OR length(coalesce(payload->>'education_level','')) > 100
    OR length(coalesce(payload->>'private_encrypted','')) > 30000
    OR jsonb_array_length(coalesce(payload->'skills','[]'::jsonb)) > 50
    OR jsonb_array_length(coalesce(payload->'languages','[]'::jsonb)) > 25
    OR jsonb_array_length(coalesce(payload->'serve_areas','[]'::jsonb)) > 25
  THEN
    RAISE EXCEPTION 'Details too long';
  END IF;

  UPDATE public.profiles SET
    other_names = nullif(payload->>'other_names', ''),
    occupation = nullif(payload->>'occupation', ''),
    education_level = nullif(payload->>'education_level', ''),
    skills = ARRAY(SELECT jsonb_array_elements_text(coalesce(payload->'skills','[]'::jsonb))),
    languages = ARRAY(SELECT jsonb_array_elements_text(coalesce(payload->'languages','[]'::jsonb))),
    heard_via = nullif(payload->>'heard_via', ''),
    directory_opt_in = coalesce((payload->>'directory_opt_in')::boolean, false),
    contact_visible = coalesce((payload->>'contact_visible')::boolean, false),
    nationality = nullif(payload->>'nationality', ''),
    alt_phone = nullif(payload->>'alt_phone', ''),
    email = nullif(payload->>'email', ''),
    workplace = nullif(payload->>'workplace', ''),
    work_address = nullif(payload->>'work_address', ''),
    position_held = nullif(payload->>'position_held', ''),
    prior_fula_org = (payload->>'prior_fula_org')::boolean,
    prior_fula_org_name = nullif(payload->>'prior_fula_org_name', ''),
    serve_areas = ARRAY(SELECT jsonb_array_elements_text(coalesce(payload->'serve_areas','[]'::jsonb))),
    reads_fulfulde = (payload->>'reads_fulfulde')::boolean,
    private_encrypted = payload->>'private_encrypted',
    updated_at = now()
  WHERE id = (select auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.save_optional_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_optional_profile(jsonb) TO authenticated;
