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
} from "lucide-react";

export type LedgerIconComponent = React.ComponentType<{ className?: string }>;

function RoadBikeIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Rear & front racing wheels */}
      <circle cx="5.5" cy="16.5" r="3.5" />
      <circle cx="18.5" cy="16.5" r="3.5" />
      {/* Diamond road-bike frame (chainstay, seatstay, seat tube, down tube, top tube, fork) */}
      <path d="M5.5 16.5h6l4.5-7H9.5l-4 7" />
      <path d="M11.5 16.5 9.5 9.5" />
      <path d="M18.5 16.5 16 9.5" />
      {/* Seatpost & slim racing saddle */}
      <path d="M9.5 9.5 8.8 7.5" />
      <path d="M7 7.5h3.8" />
      {/* Stem & curved drop handlebars */}
      <path d="M16 9.5 15.5 7.5H18c1.5 0 2.2 1 2.2 2.1 0 1.1-.8 1.9-1.9 1.9h-.8" />
    </svg>
  );
}

export interface LedgerIconOption {
  id: string;
  labelZh: string;
  labelEn: string;
  Icon: LedgerIconComponent;
}

export const LEDGER_ICONS: LedgerIconOption[] = [
  { id: "book", labelZh: "日常", labelEn: "General", Icon: BookOpen },
  { id: "wallet", labelZh: "薪資", labelEn: "Salary", Icon: Wallet },
  { id: "home", labelZh: "居家", labelEn: "Home", Icon: Home },
  { id: "hammer", labelZh: "裝潢", labelEn: "Renovation", Icon: Hammer },
  { id: "plane", labelZh: "旅遊", labelEn: "Travel", Icon: Plane },
  { id: "car", labelZh: "車輛", labelEn: "Car", Icon: Car },
  { id: "road_bike", labelZh: "公路車", labelEn: "Road Bike", Icon: RoadBikeIcon },
  { id: "baby", labelZh: "育兒", labelEn: "Kids", Icon: Baby },
  { id: "shopping", labelZh: "採買", labelEn: "Shopping", Icon: ShoppingBag },
  { id: "briefcase", labelZh: "專案", labelEn: "Project", Icon: Briefcase },
  { id: "heart", labelZh: "生活", labelEn: "Life", Icon: Heart },
  { id: "sparkles", labelZh: "其他", labelEn: "Other", Icon: Sparkles },
];

const ICON_MAP = new Map<string, LedgerIconComponent>(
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
