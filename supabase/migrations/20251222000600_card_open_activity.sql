-- Track card opens for the "active member" metric.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_card_opened_at timestamptz;

CREATE OR REPLACE FUNCTION public.touch_card_open(hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid card token';
  END IF;
  UPDATE public.profiles p
  SET last_card_opened_at = now()
  FROM public.membership_cards m
  WHERE m.member_id = p.id
    AND m.token_hash = hash
    AND m.revoked_at IS NULL
    AND p.status = 'APPROVED';
END;
$$;

REVOKE ALL ON FUNCTION public.touch_card_open(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_card_open(text) TO anon, authenticated, service_role;

-- Update active counts to include card opens.
CREATE OR REPLACE FUNCTION public.public_member_count()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)
  FROM public.profiles p
  JOIN public.membership_cards c ON c.member_id = p.id
  WHERE p.status = 'APPROVED' AND c.revoked_at IS NULL
$$;

GRANT EXECUTE ON FUNCTION public.public_member_count() TO anon, authenticated;

-- Recreate admin_growth so "active" counts sign-in OR card open within 60 days.
CREATE OR REPLACE FUNCTION public.admin_growth()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  is_super boolean;
  my_chapter uuid;
BEGIN
  IF auth.uid() IS NULL OR coalesce(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Admin access with second factor required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'super_admin'
  ) INTO is_super;

  SELECT chapter_id INTO my_chapter
  FROM public.user_roles
  WHERE user_id = auth.uid() AND role = 'district_admin'
  ORDER BY chapter_id
  LIMIT 1;

  IF NOT is_super AND my_chapter IS NULL THEN
    RAISE EXCEPTION 'Admin access with second factor required';
  END IF;

  RETURN jsonb_build_object(
    'registered', (
      SELECT count(*)
      FROM public.profiles p
      WHERE p.status <> 'DRAFT'
        AND (is_super OR p.chapter_id = my_chapter)
    ),
    'verified', (
      SELECT count(*)
      FROM public.profiles p
      JOIN public.membership_cards c ON c.member_id = p.id
      WHERE p.status = 'APPROVED'
        AND c.revoked_at IS NULL
        AND (is_super OR p.chapter_id = my_chapter)
    ),
    'active', (
      SELECT count(*)
      FROM public.profiles p
      JOIN public.membership_cards c ON c.member_id = p.id
      WHERE p.status = 'APPROVED'
        AND c.revoked_at IS NULL
        AND (
          p.last_seen_at > now() - interval '60 days'
          OR p.last_card_opened_at > now() - interval '60 days'
        )
        AND (is_super OR p.chapter_id = my_chapter)
    ),
    'chapters', (
      SELECT coalesce(jsonb_agg(s), '[]')
      FROM (
        SELECT c.name,
          count(p.id) AS registered,
          count(p.id) FILTER (WHERE p.status = 'APPROVED') AS verified
        FROM public.chapters c
        LEFT JOIN public.profiles p
          ON p.chapter_id = c.id
         AND p.status <> 'DRAFT'
         AND (is_super OR p.chapter_id = my_chapter)
        WHERE (is_super OR c.id = my_chapter)
        GROUP BY c.name
        ORDER BY c.name
      ) s
    ),
    'heard_via', (
      SELECT coalesce(jsonb_agg(s), '[]')
      FROM (
        SELECT coalesce(p.heard_via, 'Not specified') AS source, count(*) AS members
        FROM public.profiles p
        WHERE p.status <> 'DRAFT'
          AND (is_super OR p.chapter_id = my_chapter)
        GROUP BY p.heard_via
        ORDER BY count(*) DESC
      ) s
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_growth() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_growth() TO authenticated;
