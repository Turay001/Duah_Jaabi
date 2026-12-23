-- Guardian details on profile (for under-18 members) and paper-form photo path for walk-in.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS guardian_name text,
  ADD COLUMN IF NOT EXISTS guardian_phone text,
  ADD COLUMN IF NOT EXISTS guardian_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS paper_form_photo_path text;

-- Keep save_registration behavior, but also persist guardian fields on the profile.
CREATE OR REPLACE FUNCTION public.save_registration(payload jsonb, submit boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  p public.profiles;
  dob date;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = uid FOR UPDATE;
  IF p.status NOT IN ('DRAFT', 'REJECTED') THEN RAISE EXCEPTION 'Registration already submitted'; END IF;
  IF length(coalesce(payload->>'full_name', '')) > 150 OR length(coalesce(payload->>'area_zone', '')) > 150 THEN
    RAISE EXCEPTION 'Details too long';
  END IF;
  dob := nullif(payload->>'date_of_birth', '')::date;
  IF dob > current_date OR dob < date '1900-01-01' THEN RAISE EXCEPTION 'Invalid date of birth'; END IF;

  IF submit THEN
    -- Only these block submission (owner decision): full name, sex, district/chapter, phone, declaration, passport photo.
    IF length(trim(coalesce(payload->>'full_name', ''))) < 2
      OR payload->>'sex' NOT IN ('Male', 'Female')
      OR nullif(payload->>'chapter_id', '') IS NULL
      OR coalesce(payload->>'photo_path', '') = '' THEN
      RAISE EXCEPTION 'Complete required details';
    END IF;
    IF coalesce(payload->>'terms', 'false') <> 'true'
      OR coalesce(payload->>'privacy', 'false') <> 'true'
      OR lower(trim(coalesce(payload->>'typed_name', ''))) <> lower(trim(payload->>'full_name')) THEN
      RAISE EXCEPTION 'Consent and matching signature are required';
    END IF;
    IF dob IS NOT NULL
      AND dob > (current_date - interval '18 years')::date
      AND (
        length(trim(coalesce(payload->>'guardian_name', ''))) < 2
        OR coalesce(payload->>'guardian_phone', '') !~ '^\+[1-9][0-9]{7,14}$'
        OR coalesce(payload->>'guardian_consent', 'false') <> 'true'
      ) THEN
      RAISE EXCEPTION 'Guardian consent is required';
    END IF;
  END IF;

  IF coalesce(payload->>'photo_path', '') <> '' AND (
    split_part(payload->>'photo_path', '/', 1) <> uid::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-photos' AND name = payload->>'photo_path')
  ) THEN
    RAISE EXCEPTION 'Invalid photo';
  END IF;

  UPDATE public.profiles SET
    full_name = trim(coalesce(payload->>'full_name', '')),
    sex = nullif(payload->>'sex', ''),
    category = coalesce(nullif(payload->>'category', ''), 'Ordinary'),
    chapter_id = nullif(payload->>'chapter_id', '')::uuid,
    area_zone = trim(coalesce(payload->>'area_zone', '')),
    date_of_birth = dob,
    photo_path = nullif(payload->>'photo_path', ''),
    guardian_name = nullif(trim(coalesce(payload->>'guardian_name', '')), ''),
    guardian_phone = nullif(trim(coalesce(payload->>'guardian_phone', '')), ''),
    guardian_consent = coalesce((payload->>'guardian_consent')::boolean, false),
    status = CASE WHEN submit THEN 'PENDING' ELSE 'DRAFT' END,
    rejection_reason = NULL,
    updated_at = now()
  WHERE id = uid;

  IF submit THEN
    INSERT INTO public.consent_records(
      member_id, version, typed_name, accepted_terms, accepted_privacy, declaration,
      guardian_name, guardian_phone, guardian_consent
    ) VALUES (
      uid,
      '2026-12-v1',
      payload->>'typed_name',
      true,
      true,
      'I declare that the information above is true and correct. I agree to abide by the constitution, rules and regulations of Duah Jaabi, to promote unity, culture and progress, and to pay my dues as required.',
      nullif(trim(coalesce(payload->>'guardian_name', '')), ''),
      nullif(trim(coalesce(payload->>'guardian_phone', '')), ''),
      coalesce((payload->>'guardian_consent')::boolean, false)
    );
  END IF;
  RETURN uid;
END;
$$;

REVOKE ALL ON FUNCTION public.save_registration(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_registration(jsonb, boolean) TO authenticated;
