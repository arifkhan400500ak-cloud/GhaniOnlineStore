import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, logAuditEvent, OperationType } from '../lib/firebase';
import {
  type AccessoryItem,
  type AccountEntry,
  type AccountEntryType,
  type CreditPayment,
  type CreditSale,
  type CustomerContact,
  type DamageRecord,
  type MobileDevice,
  type MobileType,
  type PaymentMethod,
  type PurchaseRecord,
  type SaleRecord,
  STORE_ID,
  type StoreSettings,
  type WarrantyClaim,
} from '../types/erp';
import {
  calculateCreditPaymentShare,
  cleanPhone,
  generateDocId,
  generateIdempotencyKey,
  normalizeName,
  nowFormatted,
} from '../utils/calculations';

export interface PosReceiptItem {
  item: string;
  imei?: string;
  q: number;
  actualPrice: number;
  amount: number;
}

export interface PosReceiptData {
  id: string;
  date: string;
  customer: string;
  payment: PaymentMethod;
  subtotal: number;
  discount: number;
  total: number;
  items: PosReceiptItem[];
}

export interface PosCartItem {
  kind: 'Mobile' | 'Accessory';
  id: string;
  name: string;
  imei: string;
  barcode: string;
  cost: number;
  origPrice: number;
  price: number;
  stock: number;
  qty: number;
}

const DEFAULT_SETTINGS: StoreSettings = {
  storeId: STORE_ID,
  storeName: 'Ghani Online Store',
  currency: 'PKR',
  openingCash: 0,
  openingBank: 0,
  lowStock: 2,
  remindDays: 15,
  printerPaper: '58',
  autoPrint: false,
  updatedBy: 'system',
};

interface ErpDataContextValue {
  settings: StoreSettings;
  mobiles: MobileDevice[];
  accessories: AccessoryItem[];
  sales: SaleRecord[];
  normalSales: SaleRecord[];
  purchases: PurchaseRecord[];
  damages: DamageRecord[];
  accounts: AccountEntry[];
  creditSales: CreditSale[];
  creditPayments: CreditPayment[];
  claims: WarrantyClaim[];
  customers: CustomerContact[];
  phoneLookup: Record<string, string>;
  syncLabel: string;
  lastReceipt: PosReceiptData | null;
  receiptModal: { receipt: PosReceiptData; mode: 'preview' | 'done' | 'old'; autoPrint: boolean; hasPhone: boolean } | null;
  waOffer: SaleRecord[] | null;
  toastMsg: { text: string; ok: boolean } | null;
  showToast: (text: string, ok?: boolean) => void;
  clearWaOffer: () => void;
  openReceiptModal: (
    receipt: PosReceiptData,
    opts?: { mode?: 'preview' | 'done' | 'old'; autoPrint?: boolean; hasPhone?: boolean }
  ) => void;
  closeReceiptModal: () => void;
  setLastReceipt: (r: PosReceiptData | null) => void;
  sendWhatsAppForSales: (list: SaleRecord[]) => void;

  // Settings & Contacts
  saveStoreSettings: (patch: Partial<StoreSettings>) => Promise<void>;
  saveCustomerPhone: (name: string, phone: string) => Promise<void>;

  // Inventory
  saveMobile: (input: {
    id?: string;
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
  }) => Promise<void>;
  deleteMobile: (m: MobileDevice) => Promise<void>;
  saveAccessory: (input: {
    id?: string;
    name: string;
    cat: string;
    brand: string;
    barcode: string;
    cost: number;
    price: number;
    good: number;
  }) => Promise<void>;
  deleteAccessory: (item: AccessoryItem) => Promise<void>;

  // POS & Sales
  checkoutPOS: (params: {
    cart: PosCartItem[];
    payment: PaymentMethod;
    customer: string;
    phone: string;
    wDays: number;
    autoPrint: boolean;
    idempotencyKey: string;
  }) => Promise<PosReceiptData>;
  addDirectSale: (params: {
    type: 'Mobile' | 'Accessory';
    targetId: string;
    q: number;
    actualPrice: number;
    payment: PaymentMethod;
    customer: string;
    phone: string;
    wDays: number;
    idempotencyKey: string;
  }) => Promise<{ receipt: PosReceiptData; salesCreated: SaleRecord[] }>;
  editSale: (sale: SaleRecord, newAmount: number) => Promise<void>;
  deleteSale: (sale: SaleRecord) => Promise<void>;

  // Credit / Shop Khata
  addCreditSale: (params: {
    type: 'Mobile' | 'Accessory';
    targetId: string;
    q: number;
    price: number;
    customer: string;
    note: string;
  }) => Promise<void>;
  applyCreditPayments: (params: {
    targets: CreditSale[];
    amount: number;
    method: 'Cash' | 'Bank';
    note: string;
    idempotencyKey: string;
  }) => Promise<{ totalProfitRecognized: number }>;
  deleteCreditSale: (sale: CreditSale) => Promise<void>;
  deleteCreditPayment: (payment: CreditPayment) => Promise<void>;

  // Purchases & Damage
  addPurchase: (params: {
    type: 'Mobile' | 'Accessory';
    targetId: string;
    q: number;
    unitCost: number;
    payment: PaymentMethod;
    supplier?: string;
  }) => Promise<void>;
  editPurchase: (purchase: PurchaseRecord, newUnitCost: number) => Promise<void>;
  deletePurchase: (purchase: PurchaseRecord) => Promise<void>;
  addDamage: (params: {
    type: 'Mobile' | 'Accessory';
    targetId: string;
    q: number;
    reason: string;
  }) => Promise<void>;
  deleteDamage: (damage: DamageRecord) => Promise<void>;

  // Accounts & Receivables
  addAccountEntry: (params: {
    type: AccountEntryType;
    person: string;
    desc: string;
    amount: number;
    method: 'Cash' | 'Bank' | 'None';
  }) => Promise<void>;
  editAccountEntry: (
    entry: AccountEntry,
    patch: { amount: number; desc: string; person: string; method: 'Cash' | 'Bank' | 'None' }
  ) => Promise<void>;
  deleteAccountEntry: (entry: AccountEntry) => Promise<void>;
  deleteReceivableParty: (person: string) => Promise<void>;

  // Warranty Claims
  addWarrantyClaim: (saleId: string, issue: string) => Promise<void>;
  toggleClaimStatus: (claim: WarrantyClaim) => Promise<void>;
}

const ErpDataContext = createContext<ErpDataContextValue | null>(null);

export const ErpDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, accessStatus, firebaseUser, isAdmin, can } = useAuth();
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [mobiles, setMobiles] = useState<MobileDevice[]>([]);
  const [accessories, setAccessories] = useState<AccessoryItem[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [damages, setDamages] = useState<DamageRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountEntry[]>([]);
  const [creditSales, setCreditSales] = useState<CreditSale[]>([]);
  const [creditPayments, setCreditPayments] = useState<CreditPayment[]>([]);
  const [claims, setClaims] = useState<WarrantyClaim[]>([]);
  const [customers, setCustomers] = useState<CustomerContact[]>([]);
  const [syncLabel, setSyncLabel] = useState('Connecting to cloud...');

  const [lastReceipt, setLastReceiptState] = useState<PosReceiptData | null>(() => {
    try {
      const raw = localStorage.getItem('GhaniStorePK_lastPOSReceipt');
      return raw ? (JSON.parse(raw) as PosReceiptData) : null;
    } catch {
      return null;
    }
  });
  const [receiptModal, setReceiptModal] = useState<ErpDataContextValue['receiptModal']>(null);
  const [waOffer, setWaOffer] = useState<SaleRecord[] | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const showToast = useCallback((text: string, ok = true) => {
    setToastMsg({ text, ok });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const setLastReceipt = useCallback((r: PosReceiptData | null) => {
    setLastReceiptState(r);
    try {
      if (r) localStorage.setItem('GhaniStorePK_lastPOSReceipt', JSON.stringify(r));
    } catch {
      // ignore storage quota
    }
  }, []);

  const openReceiptModal = useCallback(
    (
      receipt: PosReceiptData,
      opts?: { mode?: 'preview' | 'done' | 'old'; autoPrint?: boolean; hasPhone?: boolean }
    ) => {
      setReceiptModal({
        receipt,
        mode: opts?.mode || 'old',
        autoPrint: Boolean(opts?.autoPrint),
        hasPhone: Boolean(opts?.hasPhone),
      });
    },
    []
  );

  const closeReceiptModal = useCallback(() => setReceiptModal(null), []);
  const clearWaOffer = useCallback(() => setWaOffer(null), []);

  const canReadSales =
    can('sales') || can('pos') || can('reports') || can('warranty') || can('dashboard');
  const canReadPurchases =
    can('purchases') || can('reports') || can('dashboard') || can('accounts');
  const canReadDamages = can('damage') || can('reports') || can('dashboard');
  const canReadAccounts =
    can('accounts') || can('receivables') || can('reports') || can('dashboard');
  const canReadCredit = can('credit') || can('reports') || can('dashboard');
  const canReadCreditPayments =
    can('credit') || can('accounts') || can('reports') || can('dashboard');
  const canReadClaims = can('warranty') || can('dashboard');

  const markSynced = useCallback(() => {
    setSyncLabel('✓ Cloud synced ' + new Date().toLocaleTimeString());
  }, []);

  // Subscribe to authorized collections
  useEffect(() => {
    if (!authReady || accessStatus !== 'authorized' || !firebaseUser) return;

    const unsubs: (() => void)[] = [];

    // 1. Settings
    const settingsRef = doc(db, 'settings', 'store');
    unsubs.push(
      onSnapshot(
        settingsRef,
        (snap) => {
          if (snap.exists()) {
            setSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<StoreSettings>) });
            markSynced();
          } else if (isAdmin) {
            setDoc(settingsRef, {
              storeId: STORE_ID,
              storeName: 'Ghani Online Store',
              currency: 'PKR',
              openingCash: 0,
              openingBank: 0,
              lowStock: 2,
              remindDays: 15,
              printerPaper: '58',
              autoPrint: false,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'settings/store'));
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/store')
      )
    );

    // 2. Mobiles
    unsubs.push(
      onSnapshot(
        query(collection(db, 'mobiles'), where('storeId', '==', STORE_ID), limit(3000)),
        (snap) => {
          const rows = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MobileDevice, 'id'>),
          }));
          setMobiles(rows);
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'mobiles')
      )
    );

    // 3. Accessories
    unsubs.push(
      onSnapshot(
        query(collection(db, 'accessories'), where('storeId', '==', STORE_ID), limit(3000)),
        (snap) => {
          const rows = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AccessoryItem, 'id'>),
          }));
          setAccessories(rows);
          markSynced();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'accessories')
      )
    );

    // 4. Customers
    unsubs.push(
      onSnapshot(
        query(collection(db, 'customers'), where('storeId', '==', STORE_ID), limit(2000)),
        (snap) => {
          setCustomers(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CustomerContact, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      )
    );

    if (canReadSales) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'sales'), where('storeId', '==', STORE_ID), limit(5000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<SaleRecord, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setSales(rows);
            markSynced();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
        )
      );
    } else {
      setSales([]);
    }

    if (canReadPurchases) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'purchases'), where('storeId', '==', STORE_ID), limit(5000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseRecord, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setPurchases(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'purchases')
        )
      );
    } else {
      setPurchases([]);
    }

    if (canReadDamages) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'damages'), where('storeId', '==', STORE_ID), limit(3000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<DamageRecord, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setDamages(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'damages')
        )
      );
    } else {
      setDamages([]);
    }

    if (canReadAccounts) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'accounts'), where('storeId', '==', STORE_ID), limit(5000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AccountEntry, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setAccounts(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'accounts')
        )
      );
    } else {
      setAccounts([]);
    }

    if (canReadCredit) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'creditSales'), where('storeId', '==', STORE_ID), limit(5000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<CreditSale, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setCreditSales(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'creditSales')
        )
      );
    } else {
      setCreditSales([]);
    }

    if (canReadCreditPayments) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'creditPayments'), where('storeId', '==', STORE_ID), limit(5000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<CreditPayment, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setCreditPayments(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'creditPayments')
        )
      );
    } else {
      setCreditPayments([]);
    }

    if (canReadClaims) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'claims'), where('storeId', '==', STORE_ID), limit(2000)),
          (snap) => {
            const rows = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<WarrantyClaim, 'id'>) }))
              .sort((a, b) => (a.ts || 0) - (b.ts || 0));
            setClaims(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'claims')
        )
      );
    } else {
      setClaims([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    authReady,
    accessStatus,
    firebaseUser,
    isAdmin,
    canReadSales,
    canReadPurchases,
    canReadDamages,
    canReadAccounts,
    canReadCredit,
    canReadCreditPayments,
    canReadClaims,
    markSynced,
  ]);

  // Normal sales filter (strictly matches GHANISTOREPK.html normalSales)
  const normalSales = useMemo(
    () => sales.filter((x) => x.payment !== 'Credit'),
    [sales]
  );

  const phoneLookup = useMemo(() => {
    const map: Record<string, string> = {};
    customers.forEach((c) => {
      if (c.normalizedName && c.phone) map[c.normalizedName] = c.phone;
    });
    return map;
  }, [customers]);

  const saveCustomerPhone = useCallback(
    async (name: string, phone: string) => {
      if (!firebaseUser) return;
      const cleanName = name.trim();
      const cleaned = cleanPhone(phone);
      const norm = normalizeName(cleanName);
      if (!cleanName || cleanName === 'Walk-in Customer' || cleaned.length < 6) return;

      const existing = customers.find((c) => c.normalizedName === norm);
      try {
        if (existing) {
          if (existing.phone === cleaned && existing.name === cleanName) return;
          await updateDoc(doc(db, 'customers', existing.id), {
            name: cleanName.slice(0, 100),
            phone: cleaned.slice(0, 24),
            updatedAt: serverTimestamp(),
          });
        } else {
          const id = generateDocId('cust');
          await setDoc(doc(db, 'customers', id), {
            storeId: STORE_ID,
            name: cleanName.slice(0, 100),
            normalizedName: norm.slice(0, 100),
            phone: cleaned.slice(0, 24),
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'customers');
      }
    },
    [firebaseUser, customers]
  );

  const saveStoreSettings = useCallback(
    async (patch: Partial<StoreSettings>) => {
      if (!firebaseUser || !isAdmin) return;
      const ref = doc(db, 'settings', 'store');
      const next: StoreSettings = {
        ...settings,
        ...patch,
        storeId: STORE_ID,
        currency: 'PKR',
        updatedBy: firebaseUser.uid,
      };
      try {
        await updateDoc(ref, {
          storeName: (next.storeName || 'Ghani Online Store').trim().slice(0, 100),
          currency: 'PKR',
          openingCash: Math.max(0, Number(next.openingCash) || 0),
          openingBank: Math.max(0, Number(next.openingBank) || 0),
          lowStock: Math.max(0, Number(next.lowStock) || 0),
          remindDays: Math.max(1, Number(next.remindDays) || 15),
          printerPaper: next.printerPaper || '58',
          autoPrint: Boolean(next.autoPrint),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'SETTINGS_UPDATED',
          module: 'Settings',
          targetId: 'store',
          summary: `Updated store settings (${next.storeName}, paper ${next.printerPaper})`,
        });
        markSynced();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'settings/store');
      }
    },
    [firebaseUser, isAdmin, settings, markSynced]
  );

  // ==================== INVENTORY ====================
  const saveMobile: ErpDataContextValue['saveMobile'] = useCallback(
    async (input) => {
      if (!firebaseUser) return;
      const id = input.id || generateDocId('mob');
      const ref = doc(db, 'mobiles', id);
      const payload = {
        storeId: STORE_ID,
        name: input.name.trim().slice(0, 120),
        type: input.type,
        brand: (input.brand.trim() || (input.type === 'iPhone' ? 'Apple' : '')).slice(0, 60),
        ram: input.ram.trim().slice(0, 30),
        storage: input.storage.trim().slice(0, 30),
        imei: input.imei.trim().slice(0, 20),
        barcode: input.barcode.trim().slice(0, 64),
        cost: Math.max(0, Number(input.cost) || 0),
        marketPrice: Math.max(0, Number(input.marketPrice) || 0),
        salePrice: Math.max(0, Number(input.salePrice) || 0),
        good: Math.max(0, Number(input.good) || 0),
      };

      try {
        if (input.id) {
          await updateDoc(ref, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'MOBILE_UPDATED',
            module: 'Inventory',
            targetId: id,
            summary: `Updated mobile ${payload.name} (IMEI: ${payload.imei || '-'}, stock: ${payload.good})`,
          });
        } else {
          await setDoc(ref, {
            ...payload,
            damage: 0,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'MOBILE_ADDED',
            module: 'Inventory',
            targetId: id,
            summary: `Added mobile ${payload.name} (IMEI: ${payload.imei || '-'}, qty: ${payload.good})`,
          });
        }
        markSynced();
      } catch (err) {
        handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `mobiles/${id}`);
      }
    },
    [firebaseUser, markSynced]
  );

  const deleteMobile = useCallback(
    async (m: MobileDevice) => {
      try {
        await deleteDoc(doc(db, 'mobiles', m.id));
        await logAuditEvent({
          action: 'MOBILE_DELETED',
          module: 'Inventory',
          targetId: m.id,
          summary: `Deleted mobile ${m.name} (IMEI: ${m.imei || '-'})`,
        });
        markSynced();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `mobiles/${m.id}`);
      }
    },
    [markSynced]
  );

  const saveAccessory: ErpDataContextValue['saveAccessory'] = useCallback(
    async (input) => {
      if (!firebaseUser) return;
      const id = input.id || generateDocId('acc');
      const ref = doc(db, 'accessories', id);
      const payload = {
        storeId: STORE_ID,
        name: input.name.trim().slice(0, 120),
        cat: input.cat.trim().slice(0, 60),
        brand: input.brand.trim().slice(0, 60),
        barcode: input.barcode.trim().slice(0, 64),
        cost: Math.max(0, Number(input.cost) || 0),
        price: Math.max(0, Number(input.price) || 0),
        good: Math.max(0, Number(input.good) || 0),
      };

      try {
        if (input.id) {
          await updateDoc(ref, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'ACCESSORY_UPDATED',
            module: 'Inventory',
            targetId: id,
            summary: `Updated accessory ${payload.name} (qty: ${payload.good})`,
          });
        } else {
          await setDoc(ref, {
            ...payload,
            damage: 0,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'ACCESSORY_ADDED',
            module: 'Inventory',
            targetId: id,
            summary: `Added accessory ${payload.name} (qty: ${payload.good})`,
          });
        }
        markSynced();
      } catch (err) {
        handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `accessories/${id}`);
      }
    },
    [firebaseUser, markSynced]
  );

  const deleteAccessory = useCallback(
    async (item: AccessoryItem) => {
      try {
        await deleteDoc(doc(db, 'accessories', item.id));
        await logAuditEvent({
          action: 'ACCESSORY_DELETED',
          module: 'Inventory',
          targetId: item.id,
          summary: `Deleted accessory ${item.name}`,
        });
        markSynced();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `accessories/${item.id}`);
      }
    },
    [markSynced]
  );

  // ==================== POS & DIRECT SALES ====================
  const checkoutPOS: ErpDataContextValue['checkoutPOS'] = useCallback(
    async ({ cart, payment, customer, phone, wDays, idempotencyKey }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const ts = Date.now();
      const custName = customer.trim() || 'Walk-in Customer';
      const cleanedPhone = cleanPhone(phone);

      // Duplicate submission guard
      const dupCheck = await getDocs(
        query(
          collection(db, 'sales'),
          where('storeId', '==', STORE_ID),
          where('idempotencyKey', '==', idempotencyKey),
          limit(1)
        )
      );
      if (!dupCheck.empty) {
        throw new Error('Duplicate checkout prevented. This sale was already saved.');
      }

      const createdSales: SaleRecord[] = [];
      let sub = 0;

      await runTransaction(db, async (tx) => {
        // 1. Read & verify all inventory docs first
        const snapshots = await Promise.all(
          cart.map(async (item) => {
            const colName = item.kind === 'Mobile' ? 'mobiles' : 'accessories';
            const ref = doc(db, colName, item.id);
            const snap = await tx.get(ref);
            if (!snap.exists()) {
              throw new Error(`Stock item "${item.name}" no longer exists.`);
            }
            const currentGood = Number(snap.data().good) || 0;
            if (currentGood < item.qty) {
              throw new Error(`Insufficient stock for "${item.name}" (available: ${currentGood}).`);
            }
            return { item, ref, currentGood };
          })
        );

        // 2. Apply stock deductions and create sale/credit records
        snapshots.forEach(({ item, ref, currentGood }, idx) => {
          tx.update(ref, {
            good: currentGood - item.qty,
            updatedAt: serverTimestamp(),
          });

          const lineAmount = item.price * item.qty;
          const costTotal = item.cost * item.qty;
          const lineProfit = lineAmount - costTotal;
          sub += lineAmount;

          if (payment === 'Credit') {
            const creditId = generateDocId('cred');
            const creditRef = doc(db, 'creditSales', creditId);
            tx.set(creditRef, {
              storeId: STORE_ID,
              date: nowDate,
              ts: ts + idx,
              type: item.kind,
              item: item.name.slice(0, 140),
              imei: item.imei.slice(0, 20),
              q: item.qty,
              customer: custName.slice(0, 100),
              note: 'POS Credit Sale',
              ...(item.kind === 'Mobile' ? { mobileId: item.id } : { itemId: item.id }),
              price: item.price,
              total: lineAmount,
              costTotal,
              totalProfit: lineProfit,
              paid: 0,
              remaining: lineAmount,
              recognizedProfit: 0,
              recognizedLoss: 0,
              createdBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdSales.push({
              id: creditId,
              storeId: STORE_ID,
              date: nowDate,
              ts: ts + idx,
              type: item.kind,
              item: item.name,
              imei: item.imei,
              q: item.qty,
              payment: 'Credit',
              defaultPrice: item.origPrice,
              actualPrice: item.price,
              amount: lineAmount,
              profit: lineProfit,
              cost: item.cost,
              customer: custName,
              phone: cleanedPhone,
              wDays,
              idempotencyKey,
              createdBy: firebaseUser.uid,
            });
          } else {
            const saleId = generateDocId('sale');
            const saleRef = doc(db, 'sales', saleId);
            const recordPayload = {
              storeId: STORE_ID,
              date: nowDate,
              ts: ts + idx,
              type: item.kind,
              item: item.name.slice(0, 140),
              imei: item.imei.slice(0, 20),
              q: item.qty,
              payment,
              defaultPrice: item.origPrice,
              actualPrice: item.price,
              amount: lineAmount,
              profit: lineProfit,
              cost: item.cost,
              customer: custName.slice(0, 100),
              phone: cleanedPhone.slice(0, 24),
              wDays: Math.max(0, Number(wDays) || 0),
              ...(item.kind === 'Mobile' ? { mobileId: item.id } : { itemId: item.id }),
              pos: true,
              discount: 0,
              idempotencyKey,
              createdBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            tx.set(saleRef, recordPayload);
            createdSales.push({ id: saleId, ...recordPayload });
          }
        });
      });

      const receipt: PosReceiptData = {
        id: generateDocId('rcpt'),
        date: nowDate,
        customer: custName,
        payment,
        subtotal: sub,
        discount: 0,
        total: sub,
        items: createdSales.map((s) => ({
          item: s.item,
          imei: s.imei,
          q: s.q,
          actualPrice: s.actualPrice,
          amount: s.amount,
        })),
      };

      setLastReceipt(receipt);
      if (cleanedPhone) {
        await saveCustomerPhone(custName, cleanedPhone);
        setWaOffer(createdSales);
      }

      await logAuditEvent({
        action: 'POS_CHECKOUT',
        module: 'POS',
        targetId: receipt.id,
        summary: `POS ${payment} sale to ${custName}: ${cart.length} item(s), Rs. ${sub}`,
      });
      markSynced();
      return receipt;
    },
    [firebaseUser, saveCustomerPhone, setLastReceipt, markSynced]
  );

  const addDirectSale: ErpDataContextValue['addDirectSale'] = useCallback(
    async ({ type, targetId, q, actualPrice, payment, customer, phone, wDays, idempotencyKey }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const ts = Date.now();
      const custName = customer.trim() || (payment === 'Credit' ? '' : '');
      const cleanedPhone = cleanPhone(phone);

      const dupCheck = await getDocs(
        query(
          collection(db, 'sales'),
          where('storeId', '==', STORE_ID),
          where('idempotencyKey', '==', idempotencyKey),
          limit(1)
        )
      );
      if (!dupCheck.empty) {
        throw new Error('Duplicate sale prevented.');
      }

      let createdSale!: SaleRecord;

      await runTransaction(db, async (tx) => {
        const colName = type === 'Mobile' ? 'mobiles' : 'accessories';
        const ref = doc(db, colName, targetId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Selected item not found in inventory.');

        const data = snap.data();
        const good = Number(data.good) || 0;
        if (good < q) throw new Error('Not enough stock available.');

        const defaultPrice = type === 'Mobile' ? Number(data.salePrice) || 0 : Number(data.price) || 0;
        const cost = Number(data.cost) || 0;
        const itemName = String(data.name || '');
        const imei = type === 'Mobile' ? String(data.imei || '') : '';
        const amount = actualPrice * q;
        const profit = (actualPrice - cost) * q;

        tx.update(ref, {
          good: good - q,
          updatedAt: serverTimestamp(),
        });

        if (payment === 'Credit') {
          const creditId = generateDocId('cred');
          tx.set(doc(db, 'creditSales', creditId), {
            storeId: STORE_ID,
            date: nowDate,
            ts,
            type,
            item: itemName.slice(0, 140),
            imei: imei.slice(0, 20),
            q,
            customer: custName.slice(0, 100),
            note: 'Sale Credit',
            ...(type === 'Mobile' ? { mobileId: targetId } : { itemId: targetId }),
            price: actualPrice,
            total: amount,
            costTotal: cost * q,
            totalProfit: profit,
            paid: 0,
            remaining: amount,
            recognizedProfit: 0,
            recognizedLoss: 0,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdSale = {
            id: creditId,
            storeId: STORE_ID,
            date: nowDate,
            ts,
            type,
            item: itemName,
            imei,
            q,
            payment: 'Credit',
            defaultPrice,
            actualPrice,
            amount,
            profit,
            cost,
            customer: custName,
            phone: cleanedPhone,
            wDays,
            idempotencyKey,
            createdBy: firebaseUser.uid,
          };
        } else {
          const saleId = generateDocId('sale');
          const salePayload = {
            storeId: STORE_ID,
            date: nowDate,
            ts,
            type,
            item: itemName.slice(0, 140),
            imei: imei.slice(0, 20),
            q,
            payment,
            defaultPrice,
            actualPrice,
            amount,
            profit,
            cost,
            customer: custName.slice(0, 100),
            phone: cleanedPhone.slice(0, 24),
            wDays: Math.max(0, Number(wDays) || 0),
            ...(type === 'Mobile' ? { mobileId: targetId } : { itemId: targetId }),
            idempotencyKey,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          tx.set(doc(db, 'sales', saleId), salePayload);
          createdSale = { id: saleId, ...salePayload };
        }
      });

      const receipt: PosReceiptData = {
        id: createdSale.id,
        date: nowDate,
        customer: custName || 'Walk-in Customer',
        payment,
        subtotal: createdSale.amount,
        discount: 0,
        total: createdSale.amount,
        items: [
          {
            item: createdSale.item,
            imei: createdSale.imei,
            q: createdSale.q,
            actualPrice: createdSale.actualPrice,
            amount: createdSale.amount,
          },
        ],
      };
      setLastReceipt(receipt);
      if (cleanedPhone) {
        await saveCustomerPhone(custName || 'Walk-in Customer', cleanedPhone);
        setWaOffer([createdSale]);
      }

      await logAuditEvent({
        action: 'SALE_RECORDED',
        module: payment === 'Credit' ? 'Credit' : 'Sales',
        targetId: createdSale.id,
        summary: `${payment} sale: ${createdSale.item} x${createdSale.q} = Rs. ${createdSale.amount}`,
      });
      markSynced();
      return { receipt, salesCreated: [createdSale] };
    },
    [firebaseUser, saveCustomerPhone, setLastReceipt, markSynced]
  );

  const editSale = useCallback(
    async (sale: SaleRecord, newAmount: number) => {
      const q = Number(sale.q) || 1;
      const costTotal = (Number(sale.cost) || 0) * q;
      const actualPrice = q ? newAmount / q : newAmount;
      const profit = newAmount - costTotal;

      try {
        await runTransaction(db, async (tx) => {
          tx.update(doc(db, 'sales', sale.id), {
            actualPrice,
            amount: newAmount,
            profit,
            updatedAt: serverTimestamp(),
          });
          if (sale.linkedAccountId) {
            const accRef = doc(db, 'accounts', sale.linkedAccountId);
            const accSnap = await tx.get(accRef);
            if (accSnap.exists()) {
              tx.update(accRef, {
                amount: newAmount,
                updatedAt: serverTimestamp(),
              });
            }
          }
        });
        await logAuditEvent({
          action: 'SALE_EDITED',
          module: 'Sales',
          targetId: sale.id,
          summary: `Edited sale ${sale.item} to Rs. ${newAmount}`,
        });
        markSynced();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sales/${sale.id}`);
      }
    },
    [markSynced]
  );

  const deleteSale = useCallback(
    async (sale: SaleRecord) => {
      try {
        await runTransaction(db, async (tx) => {
          const targetId = sale.type === 'Mobile' ? sale.mobileId : sale.itemId;
          if (targetId) {
            const colName = sale.type === 'Mobile' ? 'mobiles' : 'accessories';
            const targetRef = doc(db, colName, targetId);
            const snap = await tx.get(targetRef);
            if (snap.exists()) {
              tx.update(targetRef, {
                good: (Number(snap.data().good) || 0) + (Number(sale.q) || 0),
                updatedAt: serverTimestamp(),
              });
            }
          }
          if (sale.linkedAccountId) {
            tx.delete(doc(db, 'accounts', sale.linkedAccountId));
          }
          tx.delete(doc(db, 'sales', sale.id));
        });
        await logAuditEvent({
          action: 'SALE_DELETED',
          module: 'Sales',
          targetId: sale.id,
          summary: `Deleted sale ${sale.item} (Rs. ${sale.amount}) & restored stock`,
        });
        markSynced();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `sales/${sale.id}`);
      }
    },
    [markSynced]
  );

  // ==================== CREDIT / SHOP KHATA ====================
  const addCreditSale: ErpDataContextValue['addCreditSale'] = useCallback(
    async ({ type, targetId, q, price, customer, note }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const ts = Date.now();
      const creditId = generateDocId('cred');

      await runTransaction(db, async (tx) => {
        const colName = type === 'Mobile' ? 'mobiles' : 'accessories';
        const ref = doc(db, colName, targetId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Selected item not found.');
        const data = snap.data();
        const good = Number(data.good) || 0;
        if (good < q) throw new Error('Not enough stock available.');

        const cost = Number(data.cost) || 0;
        const total = price * q;
        const costTotal = cost * q;
        const totalProfit = total - costTotal;

        tx.update(ref, {
          good: good - q,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'creditSales', creditId), {
          storeId: STORE_ID,
          date: nowDate,
          ts,
          type,
          item: String(data.name || '').slice(0, 140),
          imei: (type === 'Mobile' ? String(data.imei || '') : '').slice(0, 20),
          q,
          customer: customer.trim().slice(0, 100),
          note: note.trim().slice(0, 200),
          ...(type === 'Mobile' ? { mobileId: targetId } : { itemId: targetId }),
          price,
          total,
          costTotal,
          totalProfit,
          paid: 0,
          remaining: total,
          recognizedProfit: 0,
          recognizedLoss: 0,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await logAuditEvent({
        action: 'CREDIT_SALE_CREATED',
        module: 'Credit / Shop Khata',
        targetId: creditId,
        summary: `Credit sale to ${customer}: Rs. ${price * q}`,
      });
      markSynced();
    },
    [firebaseUser, markSynced]
  );

  const applyCreditPayments: ErpDataContextValue['applyCreditPayments'] = useCallback(
    async ({ targets, amount, method, note, idempotencyKey }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const baseTs = Date.now();

      const dupCheck = await getDocs(
        query(
          collection(db, 'creditPayments'),
          where('storeId', '==', STORE_ID),
          where('idempotencyKey', '==', idempotencyKey),
          limit(1)
        )
      );
      if (!dupCheck.empty) {
        throw new Error('Duplicate credit payment prevented.');
      }

      let totalProfitRecognized = 0;

      await runTransaction(db, async (tx) => {
        const snaps = await Promise.all(
          targets.map(async (t) => {
            const ref = doc(db, 'creditSales', t.id);
            const snap = await tx.get(ref);
            if (!snap.exists()) throw new Error(`Credit sale for ${t.item} was deleted.`);
            return { ref, data: snap.data() as CreditSale, id: t.id };
          })
        );

        const totalRem = snaps.reduce(
          (a, s) => a + Math.max(0, (Number(s.data.total) || 0) - (Number(s.data.paid) || 0)),
          0
        );
        if (amount > totalRem + 0.000001) {
          throw new Error('Payment amount exceeds live remaining balance.');
        }

        let left = amount;
        snaps.forEach(({ ref, data, id }, idx) => {
          if (left <= 0.000001) return;
          const total = Number(data.total) || 0;
          const currentPaid = Number(data.paid) || 0;
          const rem = Math.max(0, total - currentPaid);
          const applied = Math.min(left, rem);
          if (applied <= 0) return;

          const { profitRecognized, lossRecognized } = calculateCreditPaymentShare(data, applied);
          totalProfitRecognized += profitRecognized;
          const newPaid = currentPaid + applied;

          tx.update(ref, {
            paid: newPaid,
            remaining: Math.max(0, total - newPaid),
            recognizedProfit: (Number(data.recognizedProfit) || 0) + profitRecognized,
            recognizedLoss: (Number(data.recognizedLoss) || 0) + lossRecognized,
            updatedAt: serverTimestamp(),
          });

          const payId = generateDocId('cpay');
          tx.set(doc(db, 'creditPayments', payId), {
            storeId: STORE_ID,
            date: nowDate,
            ts: baseTs + idx,
            saleId: id,
            customer: data.customer,
            item: data.item,
            amount: applied,
            method,
            note: note.trim().slice(0, 200),
            profitRecognized,
            lossRecognized,
            idempotencyKey,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          left -= applied;
        });
      });

      await logAuditEvent({
        action: 'CREDIT_PAYMENT_RECEIVED',
        module: 'Credit / Shop Khata',
        targetId: targets[0]?.customer || 'credit',
        summary: `Received Rs. ${amount} (${method}) from ${targets[0]?.customer || ''}`,
      });
      markSynced();
      return { totalProfitRecognized };
    },
    [firebaseUser, markSynced]
  );

  const deleteCreditSale = useCallback(
    async (sale: CreditSale) => {
      if ((Number(sale.paid) || 0) > 0) {
        throw new Error('Paid credit sale cannot be deleted. Delete its payments first.');
      }
      await runTransaction(db, async (tx) => {
        const targetId = sale.type === 'Mobile' ? sale.mobileId : sale.itemId;
        if (targetId) {
          const colName = sale.type === 'Mobile' ? 'mobiles' : 'accessories';
          const ref = doc(db, colName, targetId);
          const snap = await tx.get(ref);
          if (snap.exists()) {
            tx.update(ref, {
              good: (Number(snap.data().good) || 0) + (Number(sale.q) || 0),
              updatedAt: serverTimestamp(),
            });
          }
        }
        tx.delete(doc(db, 'creditSales', sale.id));
      });
      await logAuditEvent({
        action: 'CREDIT_SALE_DELETED',
        module: 'Credit / Shop Khata',
        targetId: sale.id,
        summary: `Deleted unpaid credit sale ${sale.item} for ${sale.customer}`,
      });
      markSynced();
    },
    [markSynced]
  );

  const deleteCreditPayment = useCallback(
    async (payment: CreditPayment) => {
      await runTransaction(db, async (tx) => {
        const saleRef = doc(db, 'creditSales', payment.saleId);
        const snap = await tx.get(saleRef);
        if (!snap.exists()) {
          throw new Error('Linked credit sale not found.');
        }
        const s = snap.data() as CreditSale;
        const newPaid = Math.max(0, (Number(s.paid) || 0) - (Number(payment.amount) || 0));
        tx.update(saleRef, {
          paid: newPaid,
          remaining: Math.max(0, (Number(s.total) || 0) - newPaid),
          recognizedProfit: Math.max(
            0,
            (Number(s.recognizedProfit) || 0) - (Number(payment.profitRecognized) || 0)
          ),
          recognizedLoss: Math.max(
            0,
            (Number(s.recognizedLoss) || 0) - (Number(payment.lossRecognized) || 0)
          ),
          updatedAt: serverTimestamp(),
        });
        tx.delete(doc(db, 'creditPayments', payment.id));
      });
      await logAuditEvent({
        action: 'CREDIT_PAYMENT_DELETED',
        module: 'Credit / Shop Khata',
        targetId: payment.id,
        summary: `Deleted credit payment Rs. ${payment.amount} for ${payment.customer}`,
      });
      markSynced();
    },
    [markSynced]
  );

  // ==================== PURCHASES & DAMAGES ====================
  const addPurchase: ErpDataContextValue['addPurchase'] = useCallback(
    async ({ type, targetId, q, unitCost, payment, supplier }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const ts = Date.now();
      const purId = generateDocId('pur');
      const amount = q * unitCost;

      await runTransaction(db, async (tx) => {
        const colName = type === 'Mobile' ? 'mobiles' : 'accessories';
        const ref = doc(db, colName, targetId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Selected item not found in inventory.');

        const data = snap.data();
        const itemName = String(data.name || '');
        const imei = type === 'Mobile' ? String(data.imei || '') : '';

        tx.update(ref, {
          good: (Number(data.good) || 0) + q,
          cost: unitCost,
          updatedAt: serverTimestamp(),
        });

        let linkedAccountId: string | undefined;
        if (payment === 'Credit') {
          const cleanSupplier = (supplier || '').trim();
          if (!cleanSupplier) throw new Error('Supplier name is required for Credit purchase.');
          linkedAccountId = generateDocId('acc');
          tx.set(doc(db, 'accounts', linkedAccountId), {
            storeId: STORE_ID,
            date: nowDate,
            ts,
            type: 'payable',
            person: cleanSupplier.slice(0, 100),
            desc: `Credit Purchase — ${itemName}${imei ? ` • IMEI ${imei}` : ''}`.slice(0, 240),
            amount,
            method: 'None',
            linkedPurchaseId: purId,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'purchases', purId), {
          storeId: STORE_ID,
          date: nowDate,
          ts,
          type,
          item: itemName.slice(0, 140),
          imei: imei.slice(0, 20),
          ...(type === 'Mobile' ? { mobileId: targetId } : { itemId: targetId }),
          q,
          amount,
          payment,
          ...(supplier?.trim() ? { supplier: supplier.trim().slice(0, 100) } : {}),
          ...(linkedAccountId ? { linkedAccountId } : {}),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await logAuditEvent({
        action: 'PURCHASE_RECORDED',
        module: 'Purchases',
        targetId: purId,
        summary: `Purchased ${q}x ${type} (${payment}) for Rs. ${amount}`,
      });
      markSynced();
    },
    [firebaseUser, markSynced]
  );

  const editPurchase = useCallback(
    async (purchase: PurchaseRecord, newUnitCost: number) => {
      const q = Number(purchase.q) || 0;
      const newAmount = newUnitCost * q;

      await runTransaction(db, async (tx) => {
        tx.update(doc(db, 'purchases', purchase.id), {
          amount: newAmount,
          updatedAt: serverTimestamp(),
        });
        const targetId = purchase.type === 'Mobile' ? purchase.mobileId : purchase.itemId;
        if (targetId) {
          const colName = purchase.type === 'Mobile' ? 'mobiles' : 'accessories';
          const tRef = doc(db, colName, targetId);
          const tSnap = await tx.get(tRef);
          if (tSnap.exists()) {
            tx.update(tRef, { cost: newUnitCost, updatedAt: serverTimestamp() });
          }
        }
        if (purchase.linkedAccountId) {
          const aRef = doc(db, 'accounts', purchase.linkedAccountId);
          const aSnap = await tx.get(aRef);
          if (aSnap.exists()) {
            tx.update(aRef, { amount: newAmount, updatedAt: serverTimestamp() });
          }
        }
      });

      await logAuditEvent({
        action: 'PURCHASE_EDITED',
        module: 'Purchases',
        targetId: purchase.id,
        summary: `Updated purchase ${purchase.item} to unit cost Rs. ${newUnitCost}`,
      });
      markSynced();
    },
    [markSynced]
  );

  const deletePurchase = useCallback(
    async (purchase: PurchaseRecord) => {
      await runTransaction(db, async (tx) => {
        const targetId = purchase.type === 'Mobile' ? purchase.mobileId : purchase.itemId;
        if (targetId) {
          const colName = purchase.type === 'Mobile' ? 'mobiles' : 'accessories';
          const ref = doc(db, colName, targetId);
          const snap = await tx.get(ref);
          if (snap.exists()) {
            tx.update(ref, {
              good: Math.max(0, (Number(snap.data().good) || 0) - (Number(purchase.q) || 0)),
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (purchase.linkedAccountId) {
          tx.delete(doc(db, 'accounts', purchase.linkedAccountId));
        }
        tx.delete(doc(db, 'purchases', purchase.id));
      });
      await logAuditEvent({
        action: 'PURCHASE_DELETED',
        module: 'Purchases',
        targetId: purchase.id,
        summary: `Deleted purchase ${purchase.item} & reversed stock`,
      });
      markSynced();
    },
    [markSynced]
  );

  const addDamage: ErpDataContextValue['addDamage'] = useCallback(
    async ({ type, targetId, q, reason }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const nowDate = nowFormatted();
      const ts = Date.now();
      const dmgId = generateDocId('dmg');

      await runTransaction(db, async (tx) => {
        const colName = type === 'Mobile' ? 'mobiles' : 'accessories';
        const ref = doc(db, colName, targetId);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Selected item not found.');
        const data = snap.data();
        const good = Number(data.good) || 0;
        if (good < q) throw new Error('Damage quantity is greater than available stock.');

        const value = q * (Number(data.cost) || 0);
        tx.update(ref, {
          good: good - q,
          damage: (Number(data.damage) || 0) + q,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'damages', dmgId), {
          storeId: STORE_ID,
          date: nowDate,
          ts,
          type,
          item: String(data.name || '').slice(0, 140),
          imei: (type === 'Mobile' ? String(data.imei || '') : '').slice(0, 20),
          q,
          value,
          reason: reason.trim().slice(0, 200),
          ...(type === 'Mobile' ? { mobileId: targetId } : { itemId: targetId }),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await logAuditEvent({
        action: 'DAMAGE_RECORDED',
        module: 'Damage',
        targetId: dmgId,
        summary: `Recorded ${q} damaged ${type}`,
      });
      markSynced();
    },
    [firebaseUser, markSynced]
  );

  const deleteDamage = useCallback(
    async (damage: DamageRecord) => {
      await runTransaction(db, async (tx) => {
        const targetId = damage.type === 'Mobile' ? damage.mobileId : damage.itemId;
        if (targetId) {
          const colName = damage.type === 'Mobile' ? 'mobiles' : 'accessories';
          const ref = doc(db, colName, targetId);
          const snap = await tx.get(ref);
          if (snap.exists()) {
            const data = snap.data();
            tx.update(ref, {
              damage: Math.max(0, (Number(data.damage) || 0) - (Number(damage.q) || 0)),
              good: (Number(data.good) || 0) + (Number(damage.q) || 0),
              updatedAt: serverTimestamp(),
            });
          }
        }
        tx.delete(doc(db, 'damages', damage.id));
      });
      await logAuditEvent({
        action: 'DAMAGE_DELETED',
        module: 'Damage',
        targetId: damage.id,
        summary: `Deleted damage record ${damage.item} & restored good stock`,
      });
      markSynced();
    },
    [markSynced]
  );

  // ==================== ACCOUNTS & RECEIVABLES ====================
  const addAccountEntry: ErpDataContextValue['addAccountEntry'] = useCallback(
    async ({ type, person, desc, amount, method }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = generateDocId('acc');
      await setDoc(doc(db, 'accounts', id), {
        storeId: STORE_ID,
        date: nowFormatted(),
        ts: Date.now(),
        type,
        person: person.trim().slice(0, 100),
        desc: desc.trim().slice(0, 240),
        amount,
        method,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'ACCOUNT_ENTRY_CREATED',
        module: type === 'receivable' || type === 'receive' ? 'Receivables' : 'Accounts',
        targetId: id,
        summary: `${type} ${person ? `(${person})` : ''}: Rs. ${amount}`,
      });
      markSynced();
    },
    [firebaseUser, markSynced]
  );

  const editAccountEntry: ErpDataContextValue['editAccountEntry'] = useCallback(
    async (entry, patch) => {
      await updateDoc(doc(db, 'accounts', entry.id), {
        amount: patch.amount,
        desc: patch.desc.trim().slice(0, 240),
        person: patch.person.trim().slice(0, 100),
        method: patch.method,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'ACCOUNT_ENTRY_EDITED',
        module: 'Accounts',
        targetId: entry.id,
        summary: `Edited ${entry.type} (${patch.person || '-'}) to Rs. ${patch.amount}`,
      });
      markSynced();
    },
    [markSynced]
  );

  const deleteAccountEntry = useCallback(
    async (entry: AccountEntry) => {
      await deleteDoc(doc(db, 'accounts', entry.id));
      await logAuditEvent({
        action: 'ACCOUNT_ENTRY_DELETED',
        module: 'Accounts',
        targetId: entry.id,
        summary: `Deleted ${entry.type} entry (Rs. ${entry.amount})`,
      });
      markSynced();
    },
    [markSynced]
  );

  const deleteReceivableParty = useCallback(
    async (person: string) => {
      const targets = accounts.filter(
        (a) => (a.type === 'receivable' || a.type === 'receive') && (a.person || '') === person
      );
      for (let i = 0; i < targets.length; i += 400) {
        const batch = writeBatch(db);
        targets.slice(i, i + 400).forEach((t) => batch.delete(doc(db, 'accounts', t.id)));
        await batch.commit();
      }
      await logAuditEvent({
        action: 'RECEIVABLE_PARTY_DELETED',
        module: 'Receivables',
        targetId: person,
        summary: `Deleted ${targets.length} receivable/receive entries for ${person}`,
      });
      markSynced();
    },
    [accounts, markSynced]
  );

  // ==================== WARRANTY & CLAIMS ====================
  const addWarrantyClaim = useCallback(
    async (saleId: string, issue: string) => {
      if (!firebaseUser) return;
      const id = generateDocId('clm');
      await setDoc(doc(db, 'claims', id), {
        storeId: STORE_ID,
        saleId,
        date: nowFormatted(),
        ts: Date.now(),
        issue: issue.trim().slice(0, 300),
        status: 'Pending',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'WARRANTY_CLAIM_ADDED',
        module: 'Warranty',
        targetId: id,
        summary: `Claim opened for sale ${saleId}: ${issue.trim().slice(0, 80)}`,
      });
      markSynced();
    },
    [firebaseUser, markSynced]
  );

  const toggleClaimStatus = useCallback(
    async (claim: WarrantyClaim) => {
      const nextStatus = claim.status === 'Pending' ? 'Done' : 'Pending';
      await updateDoc(doc(db, 'claims', claim.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'WARRANTY_CLAIM_UPDATED',
        module: 'Warranty',
        targetId: claim.id,
        summary: `Marked claim ${claim.id} as ${nextStatus}`,
      });
      markSynced();
    },
    [markSynced]
  );

  const sendWhatsAppForSales = useCallback(
    async (list: SaleRecord[]) => {
      const { buildWhatsAppPurchaseMessage, openExternalUrl } = await import(
        '../utils/calculations'
      );
      const msg = buildWhatsAppPurchaseMessage(list, settings.storeName);
      const ph = list[0]?.phone || '';
      openExternalUrl(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`);
      setWaOffer(null);
    },
    [settings.storeName]
  );

  const value: ErpDataContextValue = {
    settings,
    mobiles,
    accessories,
    sales,
    normalSales,
    purchases,
    damages,
    accounts,
    creditSales,
    creditPayments,
    claims,
    customers,
    phoneLookup,
    syncLabel,
    lastReceipt,
    receiptModal,
    waOffer,
    toastMsg,
    showToast,
    clearWaOffer,
    openReceiptModal,
    closeReceiptModal,
    setLastReceipt,
    sendWhatsAppForSales,
    saveStoreSettings,
    saveCustomerPhone,
    saveMobile,
    deleteMobile,
    saveAccessory,
    deleteAccessory,
    checkoutPOS,
    addDirectSale,
    editSale,
    deleteSale,
    addCreditSale,
    applyCreditPayments,
    deleteCreditSale,
    deleteCreditPayment,
    addPurchase,
    editPurchase,
    deletePurchase,
    addDamage,
    deleteDamage,
    addAccountEntry,
    editAccountEntry,
    deleteAccountEntry,
    deleteReceivableParty,
    addWarrantyClaim,
    toggleClaimStatus,
  };

  return <ErpDataContext.Provider value={value}>{children}</ErpDataContext.Provider>;
};

export function useErpData(): ErpDataContextValue {
  const ctx = useContext(ErpDataContext);
  if (!ctx) throw new Error('useErpData must be used inside ErpDataProvider');
  return ctx;
}
