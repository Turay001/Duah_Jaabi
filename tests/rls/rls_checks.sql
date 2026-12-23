-- Basic RLS / policy checks for Duah Jaabi.
-- Run against a local Supabase/Postgres database after migrations + seed.
-- These are lightweight checks (not pgTAP). They should be executed by a privileged role.

begin;

-- consent_records must be append-only
do $$
declare
  rec_id uuid;
  profile_id uuid;
begin
  select id into profile_id from public.profiles limit 1;
  if profile_id is null then
    raise notice 'SKIP consent append-only test: no profile row available';
    return;
  end if;
  insert into public.consent_records(member_id, version, typed_name, accepted_terms, accepted_privacy, declaration)
  values (profile_id, 'test', 'Test User', true, true, 'test')
  returning id into rec_id;
  begin
    update public.consent_records set typed_name = 'Changed' where id = rec_id;
    raise exception 'FAIL: consent_records update should have been blocked';
  exception when others then
    if sqlerrm not like '%append-only%' then
      raise;
    end if;
  end;
end $$;

-- audit_logs must be append-only (existing trigger)
do $$
declare
  rec_id uuid;
begin
  insert into public.audit_logs(action) values ('test:audit') returning id into rec_id;
  begin
    delete from public.audit_logs where id = rec_id;
    raise exception 'FAIL: audit_logs delete should have been blocked';
  exception when others then
    if sqlerrm not like '%append-only%' then
      raise;
    end if;
  end;
end $$;

-- admin_growth requires AAL2 admin context (cannot be called as anon)
do $$
begin
  -- as postgres/superuser this will execute; RLS behavior is validated in app/integration tests.
  raise notice 'INFO: admin_growth/authz behavior should be verified via role-based integration tests.';
end $$;

rollback;
