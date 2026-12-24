import React from "react";
import {
  BookOpen,
  Home,
  Hammer,
  Plane,
  Car,
  Baby,
  Briefcase,
  ShoppingBag,
  Heart,
  Sparkles,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface LedgerIconOption {
  id: string;
  labelZh: string;
  labelEn: string;
  Icon: LucideIcon;
}

export const LEDGER_ICONS: LedgerIconOption[] = [
  { id: "book", labelZh: "日常", labelEn: "General", Icon: BookOpen },
  { id: "wallet", labelZh: "薪資", labelEn: "Salary", Icon: Wallet },
  { id: "home", labelZh: "居家", labelEn: "Home", Icon: Home },
  { id: "hammer", labelZh: "裝潢", labelEn: "Renovation", Icon: Hammer },
  { id: "plane", labelZh: "旅遊", labelEn: "Travel", Icon: Plane },
  { id: "car", labelZh: "車輛", labelEn: "Car", Icon: Car },
  { id: "baby", labelZh: "育兒", labelEn: "Kids", Icon: Baby },
  { id: "shopping", labelZh: "採買", labelEn: "Shopping", Icon: ShoppingBag },
  { id: "briefcase", labelZh: "專案", labelEn: "Project", Icon: Briefcase },
  { id: "heart", labelZh: "生活", labelEn: "Life", Icon: Heart },
  { id: "sparkles", labelZh: "其他", labelEn: "Other", Icon: Sparkles },
];

const ICON_MAP = new Map<string, LucideIcon>(
  LEDGER_ICONS.map((opt) => [opt.id, opt.Icon])
);

export function LedgerIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string;
  className?: string;
}) {
  const Icon = (name && ICON_MAP.get(name)) || BookOpen;
  return <Icon className={className} />;
}
