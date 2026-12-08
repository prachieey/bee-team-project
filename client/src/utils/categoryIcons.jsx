// src/utils/categoryIcons.jsx
// Maps finance categories to sleek Lucide React icons
import {
  UtensilsCrossed,
  ShoppingCart,
  Plane,
  Car,
  ShoppingBag,
  Zap,
  Film,
  Heart,
  GraduationCap,
  Briefcase,
  Coins,
  TrendingUp,
  Gift,
  Folder,
  ArrowDownLeft,
  ArrowUpRight,
  Users2,
  Scale,
  Wallet,
} from 'lucide-react';

export const EXPENSE_CATEGORY_OPTIONS = [
  'Food',
  'Groceries',
  'Shopping',
  'Travel',
  'Transportation',
  'Entertainment',
  'Bills',
  'Healthcare',
  'Education',
  'Other',
];

export const getCategoryIcon = (category = '', size = 16) => {
  const normalized = category.toLowerCase().trim();

  switch (normalized) {
    case 'food':
      return <UtensilsCrossed size={size} />;
    case 'groceries':
      return <ShoppingCart size={size} />;
    case 'travel':
      return <Plane size={size} />;
    case 'transportation':
    case 'transport':
      return <Car size={size} />;
    case 'shopping':
      return <ShoppingBag size={size} />;
    case 'bills':
    case 'utilities':
      return <Zap size={size} />;
    case 'entertainment':
      return <Film size={size} />;
    case 'healthcare':
    case 'health':
      return <Heart size={size} />;
    case 'education':
      return <GraduationCap size={size} />;
    case 'salary':
      return <Briefcase size={size} />;
    case 'freelance':
      return <Coins size={size} />;
    case 'investment':
    case 'investments':
      return <TrendingUp size={size} />;
    case 'gift':
    case 'gifts':
      return <Gift size={size} />;
    case 'opening balance':
      return <Wallet size={size} />;
    case 'reimbursement':
      return <ArrowDownLeft size={size} />;
    case 'group expenses':
      return <Users2 size={size} />;
    case 'settlements':
      return <Scale size={size} />;
    default:
      return <Folder size={size} />;
  }
};

export const getTypeIcon = (type = 'expense', size = 16) => {
  return type === 'income' ? <ArrowDownLeft size={size} /> : <ArrowUpRight size={size} />;
};
