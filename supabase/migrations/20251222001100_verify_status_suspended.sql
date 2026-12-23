-- Verify should report suspended status (not just active/revoked).
CREATE OR REPLACE FUNCTION public.verify_membership(hash text)
RETURNS TABLE(full_name text, photo_path text, chapter text, category text, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.full_name,
    p.photo_path,
    c.name,
    p.category,
    CASE
      WHEN m.revoked_at IS NOT NULL THEN 'REVOKED'
      WHEN p.status = 'SUSPENDED' THEN 'SUSPENDED'
      ELSE 'ACTIVE'
    END
  FROM public.membership_cards m
  JOIN public.profiles p ON p.id = m.member_id
  JOIN public.chapters c ON c.id = p.chapter_id
  WHERE m.token_hash = hash
$$;

REVOKE ALL ON FUNCTION public.verify_membership(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_membership(text) TO anon, authenticated, service_role;
