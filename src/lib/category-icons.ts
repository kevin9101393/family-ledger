export interface CategoryIconGroup {
  id: string;
  labelZh: string;
  labelEn: string;
  badge: string;
  icons: string[];
}

export const CATEGORY_ICON_GROUPS: CategoryIconGroup[] = [
  {
    id: "food",
    labelZh: "餐飲",
    labelEn: "Food",
    badge: "🍔",
    icons: ["🍔", "🍕", "🍣", "🍱", "🍜", "🍝", "🥗", "🍳", "🥖", "🍰", "🧋", "🍺"],
  },
  {
    id: "home",
    labelZh: "居家",
    labelEn: "Home",
    badge: "🪴",
    icons: ["🪴", "🛋️", "🛏️", "💡", "🔌", "🧹", "🧺", "🔧", "🎨", "🧱", "🪵", "🔑"],
  },
  {
    id: "auto",
    labelZh: "交通旅遊",
    labelEn: "Auto & Trip",
    badge: "🚗",
    icons: ["🚗", "⛽", "🅿️", "🛵", "🚲", "✈️", "🚆", "🚕", "🧳", "🗺️", "⛺", "🏖️"],
  },
  {
    id: "family",
    labelZh: "親子寵物",
    labelEn: "Kids & Pets",
    badge: "🐾",
    icons: ["🐾", "🐱", "🐶", "🐟", "👶", "🍼", "🧸", "🎒", "🎓", "📚", "🖍️", "🎡"],
  },
  {
    id: "fitness",
    labelZh: "運動娛樂",
    labelEn: "Sports & Fun",
    badge: "🏋️",
    icons: ["🏋️", "🏃", "🏊", "🚴", "🎾", "⛳", "🎮", "🎬", "🎵", "📷", "🎸", "🎲"],
  },
  {
    id: "style",
    labelZh: "穿搭美妝",
    labelEn: "Style & Care",
    badge: "💄",
    icons: ["💄", "💇", "🧴", "👗", "👔", "👟", "👜", "👓", "⌚", "💍", "🦷", "🩺"],
  },
  {
    id: "work",
    labelZh: "數位財務",
    labelEn: "Tech & Life",
    badge: "💻",
    icons: ["💻", "🎧", "🖱️", "📱", "📦", "💼", "💰", "📈", "💳", "🧾", "🎁", "✨"],
  },
];

export const CATEGORY_PRESET_COLORS: string[] = [
  "#f97316",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#6366f1",
  "#2563eb",
  "#0284c7",
  "#0d9488",
  "#10b981",
  "#84cc16",
  "#d97706",
  "#64748b",
];
