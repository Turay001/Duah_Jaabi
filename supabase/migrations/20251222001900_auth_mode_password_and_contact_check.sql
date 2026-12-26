-- Password-mode auth support, contact-check gate for approval, and auth throttling.
-- New migration only (does not edit prior migrations).

alter table public.profiles
  add column if not exists contact_checked_at timestamptz,
  add column if not exists contact_checked_by uuid references auth.users(id),
  add column if not exists contact_check_note text,
  add column if not exists password_change_required boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_contact_check_note_len;
alter table public.profiles
  add constraint profiles_contact_check_note_len check (contact_check_note is null or length(contact_check_note) <= 500);

create table if not exists public.auth_throttle (
  key text primary key,
  window_started_at timestamptz not null default now(),
  fail_count integer not null default 0,
  blocked_until timestamptz
);

alter table public.auth_throttle enable row level security;
revoke all on table public.auth_throttle from anon, authenticated;

-- Service-role / SQL functions manage throttle rows; no client policies.

create or replace function public.mark_contact_checked(mid uuid, note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles;
  n text := left(trim(coalesce(note, '')), 500);
begin
  select * into p from public.profiles where id = mid for update;
  if not found or not public.can_admin(p.chapter_id) then
    raise exception 'Chapter administrator with second factor required';
  end if;
  if length(n) < 3 then
    raise exception 'A contact-check note is required';
  end if;
  update public.profiles
    set contact_checked_at = now(),
        contact_checked_by = auth.uid(),
        contact_check_note = n,
        updated_at = now()
    where id = mid;
  insert into public.audit_logs(actor_id, chapter_id, action, record_id, reason)
  values (auth.uid(), p.chapter_id, 'member:contact_checked', mid, n);
end;
$$;

revoke all on function public.mark_contact_checked(uuid, text) from public, anon;
grant execute on function public.mark_contact_checked(uuid, text) to authenticated;

-- Approval now requires contact check OR an explicit override reason (audit-logged).
create or replace function public.approve_member(mid uuid, cid uuid, hash text, override_reason text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles;
  c public.chapters;
  n integer;
  y integer := extract(year from now());
  m text;
  o text := left(trim(coalesce(override_reason, '')), 500);
begin
  select * into p from public.profiles where id = mid for update;
  if not found or not public.can_admin(p.chapter_id) then
    raise exception 'Chapter administrator with second factor required';
  end if;
  if p.status <> 'PENDING' then
    raise exception 'Member is not pending';
  end if;
  if hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid card token';
  end if;
  if p.contact_checked_at is null then
    if length(o) < 3 then
      raise exception 'Contact check required before approval (or provide an override reason)';
    end if;
    insert into public.audit_logs(actor_id, chapter_id, action, record_id, reason)
    values (auth.uid(), p.chapter_id, 'member:approval_contact_override', mid, o);
  end if;
  select * into c from public.chapters where id = p.chapter_id;
  insert into public.card_sequences(chapter_id, year, next_number)
    values (c.id, y, 1)
    on conflict (chapter_id, year) do update set next_number = public.card_sequences.next_number + 1
    returning next_number into n;
  m := 'DJ-' || c.branch_code || '-' || right(y::text, 2) || '-' || lpad(n::text, 4, '0');
  insert into public.membership_cards(id, member_id, membership_id, token_hash)
    values (cid, mid, m, hash);
  update public.profiles set status = 'APPROVED', updated_at = now() where id = mid;
  insert into public.audit_logs(actor_id, chapter_id, action, record_id, reason)
  values (auth.uid(), p.chapter_id, 'member:approved', mid, case when p.contact_checked_at is null then o else null end);
  return m;
end;
$$;

revoke all on function public.approve_member(uuid, uuid, text, text) from public, anon;
grant execute on function public.approve_member(uuid, uuid, text, text) to authenticated;

-- Keep old 3-arg signature callable (no override).
create or replace function public.approve_member(mid uuid, cid uuid, hash text)
returns text
language sql
security definer
set search_path = public
as $$
  select public.approve_member(mid, cid, hash, '');
$$;

revoke all on function public.approve_member(uuid, uuid, text) from public, anon;
grant execute on function public.approve_member(uuid, uuid, text) to authenticated;

-- Audit helper for server-side password resets (service role / definer).
create or replace function public.log_admin_password_reset(target_member uuid, note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles;
  n text := left(trim(coalesce(note, '')), 500);
begin
  select * into p from public.profiles where id = target_member;
  if not found then raise exception 'Member not found'; end if;
  if auth.uid() is null or not public.can_admin(p.chapter_id) then
    raise exception 'Chapter administrator with second factor required';
  end if;
  update public.profiles set password_change_required = true, updated_at = now() where id = target_member;
  insert into public.audit_logs(actor_id, chapter_id, action, record_id, reason)
  values (auth.uid(), p.chapter_id, 'member:password_reset', target_member, nullif(n, ''));
end;
$$;

revoke all on function public.log_admin_password_reset(uuid, text) from public, anon;
grant execute on function public.log_admin_password_reset(uuid, text) to authenticated;

create or replace function public.clear_password_change_required()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set password_change_required = false, updated_at = now() where id = auth.uid();
$$;

revoke all on function public.clear_password_change_required() from public, anon;
grant execute on function public.clear_password_change_required() to authenticated;