-- 0021: Split Food & Dining into Dining Out (外食) and Ingredients (食材)
-- Renames existing system category `food` in-place (preserving its UUID and all past expense links),
-- adds built-in `ingredients` right beside it, and normalizes sort_order (1..24) idempotently.

insert into public.categories (slug, name_zh, name_en, icon, color, sort_order, is_system)
values
  ('food',         '外食',       'Dining Out',      '🍜', '#f97316',  1, true),
  ('ingredients',  '食材',       'Ingredients',     '🥬', '#84cc16',  2, true),
  ('coffee',       '咖啡飲品',   'Coffee & Drinks', '☕', '#a16207',  3, true),
  ('groceries',    '日用品',     'Groceries',       '🛒', '#10b981',  4, true),
  ('transport',    '交通',       'Transport',       '🚇', '#3b82f6',  5, true),
  ('shopping',     '購物',       'Shopping',        '🛍️', '#ec4899',  6, true),
  ('subscription', '訂閱服務',   'Subscriptions',   '📺', '#7c3aed',  7, true),
  ('fees',         '規費手續費', 'Fees & Taxes',    '🧾', '#d97706',  8, true),
  ('telecom',      '通訊網路',   'Telecom',         '📱', '#0284c7',  9, true),
  ('bills',        '帳單水電',   'Bills & Home',    '🏠', '#6366f1', 10, true),
  ('insurance',    '保險',       'Insurance',       '🛡️', '#0d9488', 11, true),
  ('home',         '居家裝潢',   'Home & Reno',     '🛠️', '#b45309', 12, true),
  ('health',       '醫療保健',   'Health',          '💊', '#ef4444', 13, true),
  ('tickets',      '門票娛樂',   'Activities',      '🎟️', '#06b6d4', 14, true),
  ('hotel',        '住宿',       'Lodging',         '🏨', '#8b5cf6', 15, true),
  ('gifts',        '交際禮金',   'Gifts & Social',  '🎁', '#e11d48', 16, true),
  ('loan',         '貸款',       'Loan',            '🏦', '#4f46e5', 17, true),
  ('auto',         '汽車保養',   'Auto & Car',      '🚗', '#0ea5e9', 18, true),
  ('pets',         '寵物',       'Pets',            '🐾', '#f59e0b', 19, true),
  ('kids',         '親子育兒',   'Kids',            '👶', '#fb7185', 20, true),
  ('fitness',      '運動健身',   'Fitness',         '🏋️', '#22c55e', 21, true),
  ('education',    '學習進修',   'Education',       '📚', '#6366f1', 22, true),
  ('beauty',       '美妝保養',   'Beauty',          '💄', '#ec4899', 23, true),
  ('other',        '其他',       'Other',           '✨', '#64748b', 24, true)
on conflict (slug) do update set
  name_zh = excluded.name_zh,
  name_en = excluded.name_en,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;
