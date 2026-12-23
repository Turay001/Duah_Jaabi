-- Walk-in (paper form) registration by admins/chapter ambassadors.
-- Records paper Form No. and a photo of the signed form. Client supplies UUID for offline-queue safety.
--
-- IMPORTANT BLOCKER (not worked around): profiles.id currently references auth.users(id).
-- A true walk-in record for a person without an auth account cannot be inserted until the
-- schema is changed (separate walk_in table or nullable/auth-independent identity model).
-- This RPC will only work if member_id belongs to an existing auth.users row.

-- Storage bucket for paper form photos (private).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'paper-forms',
  'paper-forms',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Admins can read/insert paper form photos for their chapter members.
DROP POLICY IF EXISTS paper_forms_admin_read ON storage.objects;
CREATE POLICY paper_forms_admin_read ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'paper-forms'
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.paper_form_photo_path = name
      AND public.can_admin(p.chapter_id)
  )
);

DROP POLICY IF EXISTS paper_forms_admin_insert ON storage.objects;
CREATE POLICY paper_forms_admin_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'paper-forms'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = (select auth.uid())
      AND (ur.role = 'super_admin' OR ur.role = 'district_admin')
  )
);

CREATE OR REPLACE FUNCTION public.register_walk_in(payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  member_id uuid;
  chapter uuid;
  dob date;
  full_name text;
  sex text;
  area_zone text;
  photo_path text;
  paper_form_no text;
  paper_form_photo_path text;
  guardian_name text;
  guardian_phone text;
  guardian_consent boolean;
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
  dob := nullif(payload->>'date_of_birth', '')::date;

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
  IF dob > current_date OR dob < date '1900-01-01' THEN RAISE EXCEPTION 'Invalid date of birth'; END IF;
  IF dob IS NOT NULL AND dob > (current_date - interval '18 years')::date THEN
    IF guardian_name IS NULL OR length(guardian_name) < 2 OR guardian_phone IS NULL OR guardian_phone !~ '^\+[1-9][0-9]{7,14}$' OR guardian_consent IS NOT TRUE THEN
      RAISE EXCEPTION 'Guardian consent is required';
    END IF;
  END IF;

  -- Ensure referenced storage objects exist.
  IF split_part(photo_path, '/', 1) <> member_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'member-photos' AND name = photo_path) THEN
    RAISE EXCEPTION 'Invalid photo';
  END IF;
  IF split_part(paper_form_photo_path, '/', 1) <> member_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'paper-forms' AND name = paper_form_photo_path) THEN
    RAISE EXCEPTION 'Invalid paper form photo';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, phone, sex, category, chapter_id, area_zone, date_of_birth, photo_path,
    status, paper_form_no, paper_form_photo_path, registered_by,
    guardian_name, guardian_phone, guardian_consent, created_at, updated_at
  ) VALUES (
    member_id,
    full_name,
    coalesce(nullif(payload->>'phone', ''), ''),
    sex,
    coalesce(nullif(payload->>'category', ''), 'Ordinary'),
    chapter,
    area_zone,
    dob,
    photo_path,
    'PENDING',
    paper_form_no,
    paper_form_photo_path,
    actor,
    guardian_name,
    guardian_phone,
    guardian_consent,
    now(),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This walk-in record already exists';
  END IF;

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (actor, chapter, 'member:walk_in_registered', member_id);

  RETURN member_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_walk_in(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_walk_in(jsonb) TO authenticated;
