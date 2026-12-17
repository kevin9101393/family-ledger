-- 0012: Add dynamic interest rate changes history (JSONB) to public.loans
-- Stores an array like:
-- [
--   { "id": "rc-1", "effectiveDate": "2029-12-01", "annualRate": 2.435, "note": "央行升息" }
-- ]

alter table public.loans
  add column if not exists rate_changes jsonb not null default '[]'::jsonb;
