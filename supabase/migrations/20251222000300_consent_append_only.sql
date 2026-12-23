-- Consent records are legal records: append-only.
CREATE OR REPLACE FUNCTION public.prevent_consent_changes()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Consent records are append-only';
END;
$$;

DROP TRIGGER IF EXISTS consent_immutable ON public.consent_records;
CREATE TRIGGER consent_immutable
BEFORE UPDATE OR DELETE ON public.consent_records
FOR EACH ROW EXECUTE FUNCTION public.prevent_consent_changes();
