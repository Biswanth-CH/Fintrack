import {
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Car,
  Circle,
  CircleEllipsis,
  CirclePlus,
  Clapperboard,
  Coffee,
  CreditCard,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  Music,
  PawPrint,
  PiggyBank,
  Plane,
  Receipt,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { AccountKind } from '../../types/finance';

/**
 * Icons a category can use. Stored by lucide name (kebab-case, checked by the database) and
 * imported one by one so the bundle carries only these.
 */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart,
  receipt: Receipt,
  'heart-pulse': HeartPulse,
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  fuel: Fuel,
  plane: Plane,
  clapperboard: Clapperboard,
  music: Music,
  house: House,
  zap: Zap,
  wifi: Wifi,
  smartphone: Smartphone,
  shirt: Shirt,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  dumbbell: Dumbbell,
  'paw-print': PawPrint,
  baby: Baby,
  gift: Gift,
  briefcase: Briefcase,
  store: Store,
  laptop: Laptop,
  'trending-up': TrendingUp,
  'piggy-bank': PiggyBank,
  'hand-coins': HandCoins,
  banknote: Banknote,
  'circle-plus': CirclePlus,
  'circle-ellipsis': CircleEllipsis,
};

export const ICON_CHOICES = Object.keys(CATEGORY_ICONS);

export function CategoryIcon({ name, size = 18 }: { name: string | null; size?: number }) {
  const Icon = (name && CATEGORY_ICONS[name]) || Circle;
  return <Icon size={size} aria-hidden="true" />;
}

const ACCOUNT_ICONS: Record<AccountKind, LucideIcon> = { cash: Banknote, bank: Landmark, wallet: Wallet, credit_card: CreditCard };

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = { cash: 'Cash', bank: 'Bank account', wallet: 'Wallet', credit_card: 'Credit card' };

export function AccountIcon({ kind, size = 18 }: { kind: AccountKind; size?: number }) {
  const Icon = ACCOUNT_ICONS[kind];
  return <Icon size={size} aria-hidden="true" />;
}
