-- Fix PL/pgSQL variable/column ambiguity in complete_walk_in_registration.
-- Resolves variable/column ambiguity in UPDATE SET assignments.

-- Add paper form date/category handling to walk-in completion.
CREATE OR REPLACE FUNCTION public.complete_walk_in_registration(payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_variable
DECLARE
  actor uuid := auth.uid();
  member_id uuid;
  chapter uuid;
  dob date;
  form_date date;
  full_name text;
  sex text;
  area_zone text;
  photo_path text;
  paper_form_no text;
  paper_form_photo_path text;
  guardian_name text;
  guardian_phone text;
  guardian_consent boolean;
  phone text;
  category text;
BEGIN
  IF actor IS NULL OR coalesce(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Admin access with second factor required';
  END IF;

  member_id := nullif(payload->>'member_id', '')::uuid;
  chapter := nullif(payload->>'chapter_id', '')::uuid;
  full_name := trim(coalesce(payload->>'full_name', ''));
  sex := nullif(payload->>'sex', '');
  area_zone := trim(coalesce(payload->>'area_zone', ''));
  photo_path := nullif(payload->>'photo_path', '');
  paper_form_no := nullif(trim(coalesce(payload->>'paper_form_no', '')), '');
  paper_form_photo_path := nullif(payload->>'paper_form_photo_path', '');
  guardian_name := nullif(trim(coalesce(payload->>'guardian_name', '')), '');
  guardian_phone := nullif(trim(coalesce(payload->>'guardian_phone', '')), '');
  guardian_consent := coalesce((payload->>'guardian_consent')::boolean, false);
  phone := nullif(trim(coalesce(payload->>'phone', '')), '');
  category := coalesce(nullif(payload->>'category', ''), 'Ordinary');
  dob := nullif(payload->>'date_of_birth', '')::date;
  form_date := nullif(payload->>'form_date', '')::date;

  IF member_id IS NULL THEN RAISE EXCEPTION 'member_id is required'; END IF;
  IF chapter IS NULL OR NOT public.can_admin(chapter) THEN
    RAISE EXCEPTION 'Chapter administrator with second factor required';
  END IF;
  IF length(full_name) < 2 OR length(full_name) > 150 THEN RAISE EXCEPTION 'Full name is required'; END IF;
  IF sex NOT IN ('Male', 'Female') THEN RAISE EXCEPTION 'Sex is required'; END IF;
  IF length(area_zone) > 150 THEN RAISE EXCEPTION 'Area/zone is too long'; END IF;
  IF photo_path IS NULL THEN RAISE EXCEPTION 'Photo is required'; END IF;
  IF paper_form_no IS NULL OR length(paper_form_no) > 100 THEN RAISE EXCEPTION 'Paper form number is required'; END IF;
  IF paper_form_photo_path IS NULL THEN RAISE EXCEPTION 'Paper form photo is required'; END IF;
  IF phone IS NULL OR phone !~ '^\+[1-9][0-9]{7,14}$' THEN RAISE EXCEPTION 'A valid phone number is required'; END IF;
  IF dob > current_date OR dob < date '1900-01-01' THEN RAISE EXCEPTION 'Invalid date of birth'; END IF;
  IF form_date > current_date OR form_date < date '1900-01-01' THEN RAISE EXCEPTION 'Invalid form date'; END IF;
  IF dob IS NOT NULL AND dob > (current_date - interval '18 years')::date THEN
    IF guardian_name IS NULL OR length(guardian_name) < 2 OR guardian_phone IS NULL OR guardian_phone !~ '^\+[1-9][0-9]{7,14}$' OR guardian_consent IS NOT TRUE THEN
      RAISE EXCEPTION 'Guardian consent is required';
    END IF;
  END IF;

  IF split_part(photo_path, '/', 1) <> member_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-photos' AND name = photo_path) THEN
    RAISE EXCEPTION 'Invalid photo';
  END IF;
  IF split_part(paper_form_photo_path, '/', 1) <> member_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'paper-forms' AND name = paper_form_photo_path) THEN
    RAISE EXCEPTION 'Invalid paper form photo';
  END IF;

  UPDATE public.profiles SET
    full_name = full_name,
    phone = phone,
    sex = sex,
    category = category,
    chapter_id = chapter,
    area_zone = area_zone,
    date_of_birth = dob,
    photo_path = photo_path,
    status = 'PENDING',
    paper_form_no = paper_form_no,
    paper_form_photo_path = paper_form_photo_path,
    form_date = form_date,
    registered_by = actor,
    guardian_name = guardian_name,
    guardian_phone = guardian_phone,
    guardian_consent = guardian_consent,
    rejection_reason = NULL,
    updated_at = now()
  WHERE id = member_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member profile was not found for the created account';
  END IF;

  INSERT INTO public.consent_records(
    member_id, version, typed_name, accepted_terms, accepted_privacy, declaration,
    guardian_name, guardian_phone, guardian_consent, source, witnessed_by
  ) VALUES (
    member_id,
    '2026-12-v1-paper',
    full_name,
    true,
    true,
    'I declare that the information above is true and correct. I agree to abide by the constitution, rules and regulations of Duah Jaabi, to promote unity, culture and progress, and to pay my dues as required.',
    guardian_name,
    guardian_phone,
    guardian_consent,
    'paper',
    actor
  );

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (actor, chapter, 'member:walk_in_registered', member_id);

  RETURN member_id;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_walk_in_registration(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_walk_in_registration(jsonb) TO authenticated;

