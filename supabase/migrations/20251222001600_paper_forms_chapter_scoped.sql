-- Paper form uploads must be scoped to the member's chapter (or super admin).
-- Server-side walk-in uses the service-role client, so it is unaffected.
DROP POLICY IF EXISTS paper_forms_admin_insert ON storage.objects;
CREATE POLICY paper_forms_admin_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'paper-forms'
  AND split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
  AND (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (select auth.uid()) AND ur.role = 'super_admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id::text = split_part(name, '/', 1)
        AND public.can_admin(p.chapter_id)
    )
  )
);
