-- Add suspended status, admin status RPC, and card reissue RPC.

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_status_check
  CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'));

-- Status changes go through RPCs only (no direct client updates).
CREATE OR REPLACE FUNCTION public.set_member_status(mid uuid, new_status text, reason text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.profiles;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = mid FOR UPDATE;
  IF NOT FOUND OR NOT public.can_admin(p.chapter_id) THEN
    RAISE EXCEPTION 'Chapter administrator with second factor required';
  END IF;
  IF length(trim(reason)) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'A reason is required (3-500 characters)';
  END IF;

  IF new_status = 'SUSPENDED' THEN
    IF p.status <> 'APPROVED' THEN
      RAISE EXCEPTION 'Only approved members can be suspended';
    END IF;
    UPDATE public.profiles SET status = 'SUSPENDED', rejection_reason = reason, updated_at = now() WHERE id = mid;
  ELSIF new_status = 'APPROVED' THEN
    IF p.status <> 'SUSPENDED' THEN
      RAISE EXCEPTION 'Only suspended members can be reinstated by this action';
    END IF;
    UPDATE public.profiles SET status = 'APPROVED', rejection_reason = NULL, updated_at = now() WHERE id = mid;
  ELSE
    RAISE EXCEPTION 'Invalid status change';
  END IF;

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (auth.uid(), p.chapter_id, 'member:status_' || lower(new_status), mid);
END;
$$;

REVOKE ALL ON FUNCTION public.set_member_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_status(uuid, text, text) TO authenticated;

-- Reissue card: revoke old card token and issue a new one.
CREATE OR REPLACE FUNCTION public.reissue_card(mid uuid, cid uuid, hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.profiles;
  c public.chapters;
  n integer;
  y integer := extract(year from now());
  m text;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = mid FOR UPDATE;
  IF NOT FOUND OR NOT public.can_admin(p.chapter_id) THEN
    RAISE EXCEPTION 'Chapter administrator with second factor required';
  END IF;
  IF p.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Only approved members can receive a card';
  END IF;
  IF hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid card token';
  END IF;

  SELECT * INTO c FROM public.chapters WHERE id = p.chapter_id;
  INSERT INTO public.card_sequences(chapter_id, year, next_number)
  VALUES (c.id, y, 1)
  ON CONFLICT (chapter_id, year) DO UPDATE
    SET next_number = public.card_sequences.next_number + 1
  RETURNING next_number INTO n;
  m := 'DJ-' || c.branch_code || '-' || right(y::text, 2) || '-' || lpad(n::text, 4, '0');

  UPDATE public.membership_cards SET revoked_at = now() WHERE member_id = mid AND revoked_at IS NULL;
  INSERT INTO public.membership_cards(id, member_id, membership_id, token_hash)
  VALUES (cid, mid, m, hash);

  INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
  VALUES (auth.uid(), p.chapter_id, 'member:card_reissued', mid);
  RETURN m;
END;
$$;

REVOKE ALL ON FUNCTION public.reissue_card(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reissue_card(uuid, uuid, text) TO authenticated;

-- Keep admin_member_action for existing reject/revoke flows, but make it explicit.
CREATE OR REPLACE FUNCTION public.admin_member_action(mid uuid, action text, reason text DEFAULT '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p public.profiles;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = mid FOR UPDATE;
  IF NOT FOUND OR NOT public.can_admin(p.chapter_id) THEN
    RAISE EXCEPTION 'Chapter administrator with second factor required';
  END IF;
  IF action = 'reject' THEN
    IF p.status <> 'PENDING' OR length(trim(reason)) NOT BETWEEN 3 AND 500 THEN
      RAISE EXCEPTION 'Pending member and rejection reason required';
    END IF;
    UPDATE public.profiles SET status = 'REJECTED', rejection_reason = reason, updated_at = now() WHERE id = mid;
  ELSIF action = 'revoke' THEN
    UPDATE public.membership_cards SET revoked_at = now() WHERE member_id = mid AND revoked_at IS NULL;
    INSERT INTO public.audit_logs(actor_id, chapter_id, action, record_id)
    VALUES (auth.uid(), p.chapter_id, 'member:card_revoked', mid);
  ELSIF action = 'suspend' THEN
    PERFORM public.set_member_status(mid, 'SUSPENDED', reason);
  ELSIF action = 'reinstate' THEN
    PERFORM public.set_member_status(mid, 'APPROVED', reason);
  ELSE
    RAISE EXCEPTION 'Invalid action';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_member_action(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_member_action(uuid, text, text) TO authenticated;
