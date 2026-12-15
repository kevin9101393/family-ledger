-- 0007: Add recurring expense schedule metadata to expenses
-- Stores JSON like:
-- {
--   "frequency": "monthly",
--   "billingDay": 10,
--   "billingMonth": 3,
--   "endDate": null
-- }

alter table public.expenses
  add column if not exists recurring jsonb;
