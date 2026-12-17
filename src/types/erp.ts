export const STORE_ID = 'ghani_main' as const;
export const BOOTSTRAPPED_ADMIN_EMAIL = 'arifkhan400500.ak@gmail.com' as const;

export type UserRole = 'admin' | 'staff';

export type ModulePermissionKey =
  | 'dashboard'
  | 'inventory'
  | 'pos'
  | 'sales'
  | 'credit'
  | 'purchases'
  | 'damage'
  | 'receivables'
  | 'accounts'
  | 'warranty'
  | 'reports'
  | 'rateList'
  | 'backupMigration'
  | 'settings';

export type PermissionMap = Record<ModulePermissionKey, boolean>;

export const DEFAULT_ADMIN_PERMISSIONS: PermissionMap = {
  dashboard: true,
  inventory: true,
  pos: true,
  sales: true,
  credit: true,
  purchases: true,
  damage: true,
  receivables: true,
  accounts: true,
  warranty: true,
  reports: true,
  rateList: true,
  backupMigration: true,
  settings: true,
};

export const DEFAULT_STAFF_PERMISSIONS: PermissionMap = {
  dashboard: true,
  inventory: true,
  pos: true,
  sales: true,
  credit: true,
  purchases: false,
  damage: false,
  receivables: false,
  accounts: false,
  warranty: true,
  reports: false,
  rateList: true,
  backupMigration: false,
  settings: false,
};

export const PERMISSION_LABELS: Record<ModulePermissionKey, { label: string; description: string }> = {
  dashboard: { label: 'Dashboard', description: 'View sales KPIs, charts, low stock & credit reminders' },
  inventory: { label: 'Inventory Management', description: 'Add/edit iPhone, Android, Keypad & Accessories stock' },
  pos: { label: 'POS & Barcode Scanner', description: 'Process point-of-sale checkouts & print receipts' },
  sales: { label: 'Sales History & Reports', description: 'Record direct sales & view date-wise sales reports' },
  credit: { label: 'Credit / Shop Khata', description: 'Record credit sales & receive customer installments' },
  purchases: { label: 'Purchases', description: 'Record stock purchases & supplier payables' },
  damage: { label: 'Damage Management', description: 'Record defective or damaged inventory' },
  receivables: { label: 'Receivables', description: 'Manage customer receivables & receive payments' },
  accounts: { label: 'Accounts & Cash/Bank', description: 'View Cash/Bank balances & record expenses/transfers' },
  warranty: { label: 'Warranty & Claims', description: 'Track warranty expiry & manage customer claims' },
  reports: { label: 'Financial Reports', description: 'View transaction ledger, profit/loss & export PDF/Excel' },
  rateList: { label: 'Mobile Rate List', description: 'View & export mobile pricing rate sheet' },
  backupMigration: { label: 'Backup & Migration', description: 'Export backups & migrate localStorage data (Admin recommended)' },
  settings: { label: 'Store Settings', description: 'Manage store profile, thermal printer & thresholds' },
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  permissions: PermissionMap;
  storeId: typeof STORE_ID;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffInvite {
  id: string; // lowercase email
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  permissions: PermissionMap;
  storeId: typeof STORE_ID;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreSettings {
  storeId: typeof STORE_ID;
  storeName: string;
  currency: 'PKR';
  openingCash: number;
  openingBank: number;
  lowStock: number;
  remindDays: number;
  printerPaper: '58' | '80' | 'A4';
  autoPrint: boolean;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MobileType = 'iPhone' | 'Android' | 'Keypad';

export interface MobileDevice {
  id: string;
  storeId: typeof STORE_ID;
  legacyId?: string;
  name: string;
  type: MobileType;
  brand: string;
  ram: string;
  storage: string;
  imei: string;
  barcode: string;
  cost: number;
  marketPrice: number;
  salePrice: number;
  good: number;
  damage: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccessoryItem {
  id: string;
  storeId: typeof STORE_ID;
  legacyId?: string;
  name: string;
  cat: string;
  brand: string;
  barcode: string;
  cost: number;
  price: number;
  good: number;
  damage: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PaymentMethod = 'Cash' | 'Bank' | 'Credit';

export interface SaleRecord {
  id: string;
  storeId: typeof STORE_ID;
  date: string;
  ts: number;
  type: 'Mobile' | 'Accessory';
  item: string;
  imei: string;
  q: number;
  payment: PaymentMethod;
  defaultPrice: number;
  actualPrice: number;
  amount: number;
  profit: number;
  cost: number;
  customer: string;
  phone: string;
  wDays: number;
  mobileId?: string;
  itemId?: string;
  linkedAccountId?: string;
  pos?: boolean;
  discount?: number;
  idempotencyKey: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PurchaseRecord {
  id: string;
  storeId: typeof STORE_ID;
  date: string;
  ts: number;
  type: 'Mobile' | 'Accessory';
  item: string;
  imei: string;
  mobileId?: string;
  itemId?: string;
  q: number;
  amount: number;
  payment: PaymentMethod;
  supplier?: string;
  linkedAccountId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DamageRecord {
  id: string;
  storeId: typeof STORE_ID;
  date: string;
  ts: number;
  type: 'Mobile' | 'Accessory';
  item: string;
  imei: string;
  q: number;
  value: number;
  reason: string;
  mobileId?: string;
  itemId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AccountEntryType =
  | 'investment'
  | 'expense'
  | 'receivable'
  | 'payable'
  | 'receive'
  | 'pay'
  | 'cashIn'
  | 'cashOut'
  | 'bankIn'
  | 'bankOut'
  | 'transferCashBank'
  | 'transferBankCash';

export interface AccountEntry {
  id: string;
  storeId: typeof STORE_ID;
  date: string;
  ts: number;
  type: AccountEntryType;
  person: string;
  desc: string;
  amount: number;
  method: 'Cash' | 'Bank' | 'None';
  linkedPurchaseId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreditSale {
  id: string;
  storeId: typeof STORE_ID;
  sourceSaleId?: string;
  date: string;
  ts: number;
  type: 'Mobile' | 'Accessory';
  item: string;
  imei: string;
  q: number;
  customer: string;
  note: string;
  mobileId?: string;
  itemId?: string;
  price: number;
  total: number;
  costTotal: number;
  totalProfit: number;
  paid: number;
  remaining: number;
  recognizedProfit: number;
  recognizedLoss: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreditPayment {
  id: string;
  storeId: typeof STORE_ID;
  date: string;
  ts: number;
  saleId: string;
  customer: string;
  item: string;
  amount: number;
  method: 'Cash' | 'Bank';
  note: string;
  profitRecognized: number;
  lossRecognized: number;
  idempotencyKey: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WarrantyClaim {
  id: string;
  storeId: typeof STORE_ID;
  saleId: string;
  date: string;
  ts: number;
  issue: string;
  status: 'Pending' | 'Done';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerContact {
  id: string;
  storeId: typeof STORE_ID;
  name: string;
  normalizedName: string;
  phone: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  storeId: typeof STORE_ID;
  ts: number;
  action: string;
  module: string;
  targetId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  createdAt?: unknown;
}

export type NavSectionId =
  | 'dash'
  | 'inventory'
  | 'iphone'
  | 'android'
  | 'keypad'
  | 'accessories'
  | 'pos'
  | 'sales'
  | 'credit'
  | 'purchases'
  | 'damage'
  | 'receivables'
  | 'accounts'
  | 'warranty'
  | 'reports'
  | 'rateList'
  | 'backup'
  | 'settings'
  | 'staff'
  | 'audit';
