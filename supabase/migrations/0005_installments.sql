-- 0005: Add installment payment plan metadata to expenses
-- Stores JSON like:
-- {
--   "count": 6,
--   "frequency": "monthly",
--   "billingDay": 15,
--   "billingMonth": 12,
--   "startOffset": 0
-- }

alter table public.expenses
  add column if not exists installment jsonb;
