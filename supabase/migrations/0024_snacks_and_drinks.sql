-- 0024: Rename built-in `coffee` category in-place from 咖啡飲品 to 點心飲料 (Snacks & Drinks)
-- Preserves the existing category UUID so all past expenses remain linked automatically.

update public.categories
set
  name_zh = '點心飲料',
  name_en = 'Snacks & Drinks',
  icon = '🧋'
where slug = 'coffee' and is_system = true;
