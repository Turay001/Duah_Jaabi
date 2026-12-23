-- Super-admin role management and deletion processing RPCs.

CREATE OR REPLACE FUNCTION public.set_user_role(target_user uuid, new_role public.app_role, cid uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_is_super boolean;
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

  IF new_role = 'district_admin' AND cid IS NULL THEN
    RAISE EXCEPTION 'District admin role requires a chapter';
  END IF;
  IF new_role <> 'district_admin' AND cid IS NOT NULL THEN
    RAISE EXCEPTION 'Only district_admin role may be chapter-scoped';
  END IF;
  IF target_user = auth.uid() AND new_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Super admin cannot remove their own super admin role';
  END IF;

  DELETE FROM public.user_roles
  WHERE user_id = target_user
    AND role IN ('member', 'district_admin', 'super_admin', 'mentor');

  INSERT INTO public.user_roles(user_id, role, chapter_id)
  VALUES (target_user, new_role, cid)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (auth.uid(), cid, 'user_role:set_' || new_role::text, target_user);
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_role(uuid, public.app_role, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role, uuid) TO authenticated;

-- Process a deletion request (super admin). Removes personal data and revokes cards.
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
  DELETE FROM public.consent_records WHERE member_id = target_member;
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
    rejection_reason = NULL,
    status = 'REJECTED',
    updated_at = now()
  WHERE id = target_member;

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (auth.uid(), p.chapter_id, 'member:deletion_processed', target_member);
END;
$$;

REVOKE ALL ON FUNCTION public.process_deletion_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_deletion_request(uuid) TO authenticated;
