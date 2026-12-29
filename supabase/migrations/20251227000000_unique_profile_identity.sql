-- Enforce one account per email and phone across member profiles.
-- Partial indexes allow multiple blank/NULL values (draft and deleted profiles).
create unique index if not exists profiles_unique_phone
  on public.profiles (phone)
  where coalesce(phone, '') <> '';

create unique index if not exists profiles_unique_email
  on public.profiles (lower(email))
  where coalesce(email, '') <> '';
