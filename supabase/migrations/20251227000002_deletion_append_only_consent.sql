-- process_deletion_request must not DELETE append-only consent_records;
-- that always raised 'Consent records are append-only'. Keep consent evidence
-- append-only and scrub all mutable profile fields (including contact-check
-- notes added later) when a super admin processes a deletion request.
CREATE OR REPLACE FUNCTION public.process_deletion_request(target_member uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_is_super boolean;
  p public.profiles;
BEGIN
  IF auth.uid() IS NULL OR coalesce(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Super admin with second factor required';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'super_admin'
  ) INTO actor_is_super;
  IF NOT actor_is_super THEN
    RAISE EXCEPTION 'Super admin with second factor required';
  END IF;

  SELECT * INTO p FROM public.profiles WHERE id = target_member FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  UPDATE public.membership_cards SET revoked_at = now() WHERE member_id = target_member AND revoked_at IS NULL;
  DELETE FROM public.fee_records WHERE member_id = target_member;
  DELETE FROM public.deletion_requests WHERE member_id = target_member;

  UPDATE public.profiles SET
    full_name = 'Deleted member',
    phone = '',
    sex = NULL,
    area_zone = '',
    date_of_birth = NULL,
    photo_path = NULL,
    other_names = NULL,
    occupation = NULL,
    education_level = NULL,
    skills = '{}',
    languages = '{}',
    heard_via = NULL,
    directory_opt_in = false,
    contact_visible = false,
    private_encrypted = NULL,
    guardian_name = NULL,
    guardian_phone = NULL,
    guardian_consent = false,
    paper_form_no = NULL,
    paper_form_photo_path = NULL,
    form_date = NULL,
    nationality = NULL,
    alt_phone = NULL,
    email = NULL,
    workplace = NULL,
    work_address = NULL,
    position_held = NULL,
    prior_fula_org = NULL,
    prior_fula_org_name = NULL,
    serve_areas = '{}',
    reads_fulfulde = NULL,
    rejection_reason = NULL,
    contact_checked_at = NULL,
    contact_checked_by = NULL,
    contact_check_note = NULL,
    password_change_required = false,
    status = 'REJECTED',
    updated_at = now()
  WHERE id = target_member;

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (auth.uid(), p.chapter_id, 'member:deletion_processed', target_member);
END;
$$;

REVOKE ALL ON FUNCTION public.process_deletion_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_deletion_request(uuid) TO authenticated;
