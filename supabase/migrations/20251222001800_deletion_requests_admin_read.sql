-- Chapter-scoped admin visibility for deletion requests (AAL2 required).
CREATE POLICY deletion_admin_read ON public.deletion_requests
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = deletion_requests.member_id
      AND public.can_admin(p.chapter_id)
  )
);
