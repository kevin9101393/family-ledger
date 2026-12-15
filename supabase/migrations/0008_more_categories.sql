-- 0008: Add 6 practical household categories (Subscriptions, Fees & Taxes, Telecom, Insurance, Home & Renovation, Gifts & Social)
-- Total: 16 system categories (clean 4x4 grid in Add/Edit Expense modal)

insert into public.categories (slug, name_zh, name_en, icon, color, sort_order, is_system)
values
  ('food',         '餐飲',       'Food & Dining',   '🍜', '#f97316',  1, true),
  ('coffee',       '咖啡飲品',   'Coffee & Drinks', '☕', '#a16207',  2, true),
  ('groceries',    '日用品',     'Groceries',       '🛒', '#10b981',  3, true),
  ('transport',    '交通',       'Transport',       '🚇', '#3b82f6',  4, true),
  ('shopping',     '購物',       'Shopping',        '🛍️', '#ec4899',  5, true),
  ('subscription', '訂閱服務',   'Subscriptions',   '📺', '#7c3aed',  6, true),
  ('fees',         '規費手續費', 'Fees & Taxes',    '🧾', '#d97706',  7, true),
  ('telecom',      '通訊網路',   'Telecom',         '📱', '#0284c7',  8, true),
  ('bills',        '帳單水電',   'Bills & Home',    '🏠', '#6366f1',  9, true),
  ('insurance',    '保險',       'Insurance',       '🛡️', '#0d9488', 10, true),
  ('home',         '居家裝潢',   'Home & Reno',     '🛠️', '#b45309', 11, true),
  ('health',       '醫療保健',   'Health',          '💊', '#ef4444', 12, true),
  ('tickets',      '門票娛樂',   'Activities',      '🎟️', '#06b6d4', 13, true),
  ('hotel',        '住宿',       'Lodging',         '🏨', '#8b5cf6', 14, true),
  ('gifts',        '交際禮金',   'Gifts & Social',  '🎁', '#e11d48', 15, true),
  ('other',        '其他',       'Other',           '✨', '#64748b', 16, true)
on conflict (slug) do update set
  name_zh = excluded.name_zh,
  name_en = excluded.name_en,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;
