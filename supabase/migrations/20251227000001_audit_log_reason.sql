-- Several admin RPCs record a reason in public.audit_logs; add the column
-- so those functions succeed at runtime. Append-only trigger stays intact.
alter table public.audit_logs
  add column if not exists reason text;

alter table public.audit_logs
  drop constraint if exists audit_logs_reason_len;
alter table public.audit_logs
  add constraint audit_logs_reason_len check (reason is null or length(reason) <= 500);
