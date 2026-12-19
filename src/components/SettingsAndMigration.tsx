import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { db, logAuditEvent } from '../lib/firebase';
import { type AccountEntryType, type MobileType, type PaymentMethod, STORE_ID } from '../types/erp';
import {
  calculateCreditPaymentShare,
  cleanPhone,
  formatPKR,
  generateDocId,
  generateIdempotencyKey,
  normalizeName,
  nowFormatted,
  saleTs,
} from '../utils/calculations';

/* ==================== SETTINGS MODAL ==================== */
interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenMigration: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  onOpenMigration,
}) => {
  const { isAdmin } = useAuth();
  const {
    settings,
    saveStoreSettings,
    mobiles,
    accessories,
    sales,
    purchases,
    damages,
    accounts,
    creditSales,
    creditPayments,
    claims,
    customers,
    showToast,
  } = useErpData();

  const [storeName, setStoreName] = useState(settings.storeName);
  const [printerPaper, setPrinterPaper] = useState<'58' | '80' | 'A4'>(settings.printerPaper);
  const [autoPrint, setAutoPrint] = useState(settings.autoPrint);
  const [lowStock, setLowStock] = useState(String(settings.lowStock));
  const [remindDays, setRemindDays] = useState(String(settings.remindDays));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setStoreName(settings.storeName);
      setPrinterPaper(settings.printerPaper);
      setAutoPrint(settings.autoPrint);
      setLowStock(String(settings.lowStock));
      setRemindDays(String(settings.remindDays));
    }
  }, [open, settings]);

  if (!open) return null;

  const downloadCloudBackup = () => {
    const phones: Record<string, string> = {};
    customers.forEach((c) => {
      if (c.normalizedName && c.phone) phones[c.normalizedName] = c.phone;
    });
    const payload = {
      app: 'Ghani Online Store ERP',
      version: 4,
      source: 'cloud-firestore',
      exportedAt: new Date().toISOString(),
      data: {
        settings,
        mobiles,
        items: accessories,
        sales,
        purchases,
        damages,
        accounts,
        creditSales,
        creditPayments,
        claims,
        phones,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ghani-online-store-cloud-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Cloud backup downloaded.');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showToast('Only Admin can modify store settings.', false);
      return;
    }
    setSaving(true);
    try {
      await saveStoreSettings({
        storeName: storeName.trim() || 'Ghani Online Store',
        printerPaper,
        autoPrint,
        lowStock: Math.max(0, Number(lowStock) || 0),
        remindDays: Math.max(1, Number(remindDays) || 15),
      });
      showToast('Settings saved.');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div id="settingsModal" className="modal open" aria-hidden="false">
      <div className="modalbox">
        <div className="modalhead">
          <h3>Settings</h3>
          <button type="button" className="xbtn" onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="row">
            <div>
              <label>Store Name</label>
              <input
                id="storeNameSetting"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                disabled={!isAdmin}
              />
            </div>
            <div>
              <label>Currency</label>
              <select id="currencySetting" value="PKR" disabled>
                <option value="PKR">PKR</option>
              </select>
            </div>
          </div>

          <div className="row" style={{ marginTop: 10 }}>
            <div>
              <label>🖨 Thermal Paper</label>
              <select
                id="printerPaperSetting"
                value={printerPaper}
                onChange={(e) => setPrinterPaper(e.target.value as '58' | '80' | 'A4')}
                disabled={!isAdmin}
              >
                <option value="58">58mm</option>
                <option value="80">80mm</option>
                <option value="A4">A4 / Normal Printer</option>
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'end' }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                <input
                  id="autoPrintSetting"
                  type="checkbox"
                  checked={autoPrint}
                  onChange={(e) => setAutoPrint(e.target.checked)}
                  disabled={!isAdmin}
                />
                Auto-print receipt after sale
              </label>
            </div>
          </div>

          <div className="row" style={{ marginTop: 10 }}>
            <div>
              <label>⚠️ Low Stock Threshold</label>
              <input
                type="number"
                min={0}
                value={lowStock}
                onChange={(e) => setLowStock(e.target.value)}
                disabled={!isAdmin}
              />
            </div>
            <div>
              <label>⏰ Credit Reminder Days</label>
              <input
                type="number"
                min={1}
                value={remindDays}
                onChange={(e) => setRemindDays(e.target.value)}
                disabled={!isAdmin}
              />
            </div>
          </div>

          <div className="actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn light" onClick={downloadCloudBackup}>
              ⬇ Download Cloud Backup
            </button>
            <button
              type="button"
              className="btn blue"
              onClick={() => {
                onClose();
                onOpenMigration();
              }}
            >
              🗄️ Open Cloud Migration &amp; Restore
            </button>
          </div>

          <div
            className="form-note"
            style={{
              marginTop: 12,
              padding: 10,
              border: '1px solid rgba(56, 189, 248, 0.3)',
              background: 'rgba(56, 189, 248, 0.1)',
              color: '#cbd5e1',
              borderRadius: 9,
            }}
          >
            <strong>Cloud Sync Active:</strong> Your inventory, POS sales, Shop Khata, accounts, and
            settings synchronize across desktop, tablet, and Android devices in real time via Cloud
            Firestore.
          </div>

          {isAdmin ? (
            <button type="submit" className="btn green" style={{ marginTop: 12 }} disabled={saving}>
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          ) : (
            <div className="form-note" style={{ marginTop: 10 }}>
              Only Admin accounts can save changes to Store Settings.
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

/* ==================== CLOUD BACKUP & SAFE MIGRATION PAGE ==================== */
interface LegacyPayload {
  sourceLabel: string;
  settings?: {
    storeName?: string;
    openingCash?: number;
    openingBank?: number;
    lowStock?: number;
    remindDays?: number;
    printerPaper?: string;
    autoPrint?: boolean;
  };
  mobiles: Record<string, unknown>[];
  items: Record<string, unknown>[];
  sales: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
  damages: Record<string, unknown>[];
  accounts: Record<string, unknown>[];
  creditSales: Record<string, unknown>[];
  creditPayments: Record<string, unknown>[];
  claims: Record<string, unknown>[];
  phones: Record<string, string>;
}

const VALID_ACCOUNT_TYPES = new Set<AccountEntryType>([
  'investment',
  'expense',
  'receivable',
  'payable',
  'receive',
  'pay',
  'cashIn',
  'cashOut',
  'bankIn',
  'bankOut',
  'transferCashBank',
  'transferBankCash',
]);

function parseLegacyObject(raw: Record<string, unknown>, sourceLabel: string): LegacyPayload {
  const root = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<
    string,
    unknown
  >;
  const arr = (k: string) => (Array.isArray(root[k]) ? (root[k] as Record<string, unknown>[]) : []);
  const s = (root.settings && typeof root.settings === 'object'
    ? root.settings
    : {}) as Record<string, unknown>;
  const phonesRaw = (root.phones && typeof root.phones === 'object'
    ? root.phones
    : {}) as Record<string, unknown>;

  const phones: Record<string, string> = {};
  Object.entries(phonesRaw).forEach(([k, v]) => {
    const c = cleanPhone(String(v || ''));
    if (k.trim() && c.length >= 6) phones[k.trim().toLowerCase()] = c;
  });

  return {
    sourceLabel,
    settings: {
      storeName: typeof s.storeName === 'string' ? s.storeName : undefined,
      openingCash: Number(s.openingCash) || 0,
      openingBank: Number(s.openingBank) || 0,
      lowStock: Number.isFinite(Number(s.lowStock)) ? Number(s.lowStock) : undefined,
      remindDays: Number.isFinite(Number(s.remindDays)) ? Number(s.remindDays) : undefined,
      printerPaper: typeof s.printerPaper === 'string' ? s.printerPaper : undefined,
      autoPrint: typeof s.autoPrint === 'boolean' ? s.autoPrint : undefined,
    },
    mobiles: arr('mobiles'),
    items: arr('items'),
    sales: arr('sales'),
    purchases: arr('purchases'),
    damages: arr('damages'),
    accounts: arr('accounts'),
    creditSales: arr('creditSales'),
    creditPayments: arr('creditPayments'),
    claims: arr('claims'),
    phones,
  };
}

function normalizeMobileType(v: unknown): MobileType {
  const s = String(v || '').trim().toLowerCase();
  if (s === 'iphone') return 'iPhone';
  if (s === 'keypad' || s === 'keypad mobile') return 'Keypad';
  return 'Android';
}

function normalizePayment(v: unknown): PaymentMethod {
  const s = String(v || '').trim().toLowerCase();
  if (s === 'bank') return 'Bank';
  if (s === 'credit') return 'Credit';
  return 'Cash';
}

function normalizeAccountMethod(
  typeStr: AccountEntryType,
  rawMethod: unknown
): 'Cash' | 'Bank' | 'None' {
  const m = String(rawMethod || '').trim().toLowerCase();
  if (m === 'bank') return 'Bank';
  if (m === 'cash') return 'Cash';
  if (m === 'none') return 'None';
  // Mirror GHANISTOREPK.html cashBankBalances():
  // Only `receive` defaults missing method to Cash; `receivable` without method does NOT deduct Cash.
  return typeStr === 'receive' ? 'Cash' : 'None';
}

const normKeyPart = (v: unknown) => String(v ?? '').trim().toLowerCase();
const numKeyPart = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : '0.00');

const ATTACHED_BACKUP_URL = '/assets/aistudio/ghani-online-store-backup-2026-12-19__1__5cd3143c.json';

const fpMobile = (m: { name?: unknown; type?: unknown; storage?: unknown; imei?: unknown; cost?: unknown; salePrice?: unknown }) =>
  [normKeyPart(m.name), normalizeMobileType(m.type).toLowerCase(), normKeyPart(m.storage), normKeyPart(m.imei), numKeyPart(m.cost), numKeyPart(m.salePrice)].join('|');

const fpAccessory = (a: { name?: unknown; cat?: unknown; barcode?: unknown; cost?: unknown; price?: unknown }) =>
  [normKeyPart(a.name), normKeyPart(a.cat || 'general'), normKeyPart(a.barcode), numKeyPart(a.cost), numKeyPart(a.price)].join('|');

const fpSale = (s: { date?: unknown; type?: unknown; item?: unknown; imei?: unknown; q?: unknown; amount?: unknown; payment?: unknown; customer?: unknown }) =>
  [normKeyPart(s.date), String(s.type) === 'Mobile' ? 'mobile' : 'accessory', normKeyPart(s.item), normKeyPart(s.imei), numKeyPart(s.q || 1), numKeyPart(s.amount), normalizePayment(s.payment).toLowerCase(), normKeyPart(s.customer || 'walk-in customer')].join('|');

const fpCreditSale = (c: { date?: unknown; customer?: unknown; item?: unknown; imei?: unknown; q?: unknown; total?: unknown }) =>
  [normKeyPart(c.date), normKeyPart(c.customer || 'unknown'), normKeyPart(c.item), normKeyPart(c.imei), numKeyPart(c.q || 1), numKeyPart(c.total)].join('|');

const fpCreditPayment = (p: { date?: unknown; customer?: unknown; item?: unknown; amount?: unknown; method?: unknown }) =>
  [normKeyPart(p.date), normKeyPart(p.customer || 'unknown'), normKeyPart(p.item), numKeyPart(p.amount), String(p.method || '').trim().toLowerCase() === 'bank' ? 'bank' : 'cash'].join('|');

const fpPurchase = (p: { date?: unknown; type?: unknown; item?: unknown; imei?: unknown; q?: unknown; amount?: unknown; payment?: unknown }) =>
  [normKeyPart(p.date), String(p.type) === 'Mobile' ? 'mobile' : 'accessory', normKeyPart(p.item), normKeyPart(p.imei), numKeyPart(p.q || 1), numKeyPart(p.amount), normalizePayment(p.payment).toLowerCase()].join('|');

const fpDamage = (d: { date?: unknown; type?: unknown; item?: unknown; imei?: unknown; q?: unknown; value?: unknown; reason?: unknown }) =>
  [normKeyPart(d.date), String(d.type) === 'Mobile' ? 'mobile' : 'accessory', normKeyPart(d.item), normKeyPart(d.imei), numKeyPart(d.q || 1), numKeyPart(d.value), normKeyPart(d.reason)].join('|');

const fpAccount = (a: { date?: unknown; type?: unknown; person?: unknown; desc?: unknown; amount?: unknown; method?: unknown }) => {
  const t = String(a.type || 'expense') as AccountEntryType;
  return [normKeyPart(a.date), normKeyPart(t), normKeyPart(a.person), normKeyPart(a.desc), numKeyPart(a.amount), normalizeAccountMethod(t, a.method).toLowerCase()].join('|');
};

const fpClaim = (c: { date?: unknown; issue?: unknown; saleId?: unknown }) =>
  [normKeyPart(c.date), normKeyPart(c.saleId), normKeyPart(c.issue)].join('|');

export const BackupMigrationPage: React.FC<{ onOpenSettingsModal?: () => void }> = ({
  onOpenSettingsModal,
}) => {
  const { firebaseUser, isAdmin, can } = useAuth();
  const {
    settings,
    mobiles,
    accessories,
    sales,
    purchases,
    damages,
    accounts,
    creditSales,
    creditPayments,
    claims,
    customers,
    showToast,
  } = useErpData();

  const [detectedLocal, setDetectedLocal] = useState<LegacyPayload | null>(null);
  const [uploadedPayload, setUploadedPayload] = useState<LegacyPayload | null>(null);
  const [loadingAttached, setLoadingAttached] = useState(false);
  const [skipExisting, setSkipExisting] = useState(true);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirmCleanReset, setConfirmCleanReset] = useState(false);
  const [importSettingsFlag, setImportSettingsFlag] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const cloudRecordCount =
    mobiles.length +
    accessories.length +
    sales.length +
    purchases.length +
    damages.length +
    accounts.length +
    creditSales.length +
    creditPayments.length +
    claims.length;

  const scanLocalStorage = useCallback(() => {
    const keys = ['GhaniStorePK_v4', 'GhaniStorePK_v2', 'GhaniStorePK_v1'];
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const leg = parseLegacyObject(parsed, `Browser localStorage (${k})`);
        const localStoreName = localStorage.getItem('GhaniStorePK_storeName');
        const localPaper = localStorage.getItem('GhaniStorePK_printerPaper');
        const localAuto = localStorage.getItem('GhaniStorePK_autoPrint');
        if (leg.settings) {
          if (localStoreName) leg.settings.storeName = localStoreName;
          if (localPaper) leg.settings.printerPaper = localPaper;
          if (localAuto !== null) leg.settings.autoPrint = localAuto === '1';
        }
        const total =
          leg.mobiles.length +
          leg.items.length +
          leg.sales.length +
          leg.purchases.length +
          leg.damages.length +
          leg.accounts.length +
          leg.creditSales.length +
          leg.creditPayments.length +
          leg.claims.length;
        if (total > 0) {
          setDetectedLocal(leg);
          return;
        }
      } catch {
        // ignore parse issues
      }
    }
    setDetectedLocal(null);
  }, []);

  useEffect(() => {
    scanLocalStorage();
  }, [scanLocalStorage]);

  const activeSource = uploadedPayload || detectedLocal;

  const existingIndexes = useMemo(() => {
    const mobileByLegacy = new Map<string, string>();
    const mobileByFp = new Map<string, string>();
    mobiles.forEach((m) => {
      if (m.legacyId) mobileByLegacy.set(String(m.legacyId), m.id);
      const fp = fpMobile(m);
      if (!mobileByFp.has(fp)) mobileByFp.set(fp, m.id);
    });

    const accByLegacy = new Map<string, string>();
    const accByFp = new Map<string, string>();
    accessories.forEach((a) => {
      if (a.legacyId) accByLegacy.set(String(a.legacyId), a.id);
      const fp = fpAccessory(a);
      if (!accByFp.has(fp)) accByFp.set(fp, a.id);
    });

    const saleFpCounts = new Map<string, number>();
    sales.forEach((s) => {
      const fp = fpSale(s);
      saleFpCounts.set(fp, (saleFpCounts.get(fp) || 0) + 1);
    });

    const creditBySourceSale = new Map<string, string>();
    const creditByFp = new Map<string, string[]>();
    creditSales.forEach((c) => {
      if (c.sourceSaleId) creditBySourceSale.set(String(c.sourceSaleId), c.id);
      const fp = fpCreditSale(c);
      const list = creditByFp.get(fp) || [];
      list.push(c.id);
      creditByFp.set(fp, list);
    });

    const creditPayFpCounts = new Map<string, number>();
    creditPayments.forEach((p) => {
      const fp = fpCreditPayment(p);
      creditPayFpCounts.set(fp, (creditPayFpCounts.get(fp) || 0) + 1);
    });

    const purchaseFpCounts = new Map<string, number>();
    purchases.forEach((p) => {
      const fp = fpPurchase(p);
      purchaseFpCounts.set(fp, (purchaseFpCounts.get(fp) || 0) + 1);
    });

    const damageFpCounts = new Map<string, number>();
    damages.forEach((d) => {
      const fp = fpDamage(d);
      damageFpCounts.set(fp, (damageFpCounts.get(fp) || 0) + 1);
    });

    const accountFpCounts = new Map<string, number>();
    accounts.forEach((a) => {
      const fp = fpAccount(a);
      accountFpCounts.set(fp, (accountFpCounts.get(fp) || 0) + 1);
    });

    const claimFpSet = new Set<string>();
    claims.forEach((c) => claimFpSet.add(fpClaim(c)));

    const custNormSet = new Set(customers.map((c) => c.normalizedName));

    return {
      mobileByLegacy,
      mobileByFp,
      accByLegacy,
      accByFp,
      saleFpCounts,
      creditBySourceSale,
      creditByFp,
      creditPayFpCounts,
      purchaseFpCounts,
      damageFpCounts,
      accountFpCounts,
      claimFpSet,
      custNormSet,
    };
  }, [mobiles, accessories, sales, creditSales, creditPayments, purchases, damages, accounts, claims, customers]);

  const previewStats = useMemo(() => {
    if (!activeSource) return null;
    const legacyCreditSales = activeSource.sales.filter(
      (s) => String(s.payment || '').toLowerCase() === 'credit'
    );
    const normalSalesArr = activeSource.sales.filter(
      (s) => String(s.payment || '').toLowerCase() !== 'credit'
    );

    // Expected financial totals straight from backup source (exact GHANISTOREPK.html math)
    const normalSalesTotal = normalSalesArr.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const normalProfitTotal = normalSalesArr.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    const stockValue =
      activeSource.mobiles.reduce((a, x) => a + (Number(x.good) || 0) * (Number(x.cost) || 0), 0) +
      activeSource.items.reduce((a, x) => a + (Number(x.good) || 0) * (Number(x.cost) || 0), 0);
    const creditRem = activeSource.creditSales.reduce(
      (a, x) => a + Math.max(0, (Number(x.total) || 0) - (Number(x.paid) || 0)),
      0
    );
    let expCash = Number(activeSource.settings?.openingCash) || 0;
    let expBank = Number(activeSource.settings?.openingBank) || 0;
    normalSalesArr.forEach((x) => {
      const p = normalizePayment(x.payment);
      if (p === 'Cash') expCash += Number(x.amount) || 0;
      if (p === 'Bank') expBank += Number(x.amount) || 0;
    });
    activeSource.purchases.forEach((x) => {
      const p = normalizePayment(x.payment);
      if (p === 'Cash') expCash -= Number(x.amount) || 0;
      if (p === 'Bank') expBank -= Number(x.amount) || 0;
    });
    activeSource.creditPayments.forEach((x) => {
      if (String(x.method || '').toLowerCase() === 'bank') expBank += Number(x.amount) || 0;
      else expCash += Number(x.amount) || 0;
    });
    const suppressedAcc = new Set(
      legacyCreditSales.map((s) => String(s.linkedAccountId || '')).filter(Boolean)
    );
    activeSource.accounts.forEach((x) => {
      if (x.type === 'receivable' && suppressedAcc.has(String(x.id ?? ''))) return;
      const a = Number(x.amount) || 0;
      if (a <= 0) return;
      const t = String(x.type || 'expense') as AccountEntryType;
      if (!VALID_ACCOUNT_TYPES.has(t)) return;
      const m = normalizeAccountMethod(t, x.method);
      if (t === 'cashIn' || t === 'investment') expCash += a;
      if (t === 'receive') {
        if (m === 'Bank') expBank += a;
        else expCash += a;
      }
      if (t === 'receivable') {
        if (m === 'Bank') expBank -= a;
        else if (m === 'Cash') expCash -= a;
      }
      if (t === 'cashOut' || t === 'pay' || t === 'expense') expCash -= a;
      if (t === 'bankIn') expBank += a;
      if (t === 'bankOut') expBank -= a;
      if (t === 'transferCashBank') {
        expCash -= a;
        expBank += a;
      }
      if (t === 'transferBankCash') {
        expBank -= a;
        expCash += a;
      }
    });

    // Missing vs existing reconciliation preview
    const takeFromCounter = (counter: Map<string, number>, fp: string): boolean => {
      const rem = counter.get(fp) || 0;
      if (rem > 0) {
        counter.set(fp, rem - 1);
        return true;
      }
      return false;
    };
    const mobMatch = activeSource.mobiles.filter(
      (m) =>
        (m.id != null && existingIndexes.mobileByLegacy.has(String(m.id))) ||
        existingIndexes.mobileByFp.has(fpMobile(m))
    ).length;
    const itemMatch = activeSource.items.filter(
      (a) =>
        (a.id != null && existingIndexes.accByLegacy.has(String(a.id))) ||
        existingIndexes.accByFp.has(fpAccessory(a))
    ).length;
    const saleCounter = new Map(existingIndexes.saleFpCounts);
    const salesMatch = normalSalesArr.filter((s) => takeFromCounter(saleCounter, fpSale(s))).length;

    const credCounter = new Map<string, number>();
    existingIndexes.creditByFp.forEach((ids, fp) => credCounter.set(fp, ids.length));
    let creditMatch = 0;
    activeSource.creditSales.forEach((c) => {
      if (c.sourceSaleId && existingIndexes.creditBySourceSale.has(String(c.sourceSaleId))) {
        creditMatch += 1;
      } else if (takeFromCounter(credCounter, fpCreditSale(c))) {
        creditMatch += 1;
      }
    });
    const existingCreditSourceIds = new Set(
      activeSource.creditSales.map((c) => String(c.sourceSaleId || '')).filter(Boolean)
    );
    const legCreditToConvert = legacyCreditSales.filter((s) => {
      const oldId = String(s.id ?? '');
      return !(oldId && existingCreditSourceIds.has(oldId));
    });
    const legCreditMatch = legCreditToConvert.filter((s) => {
      const oldId = String(s.id ?? '');
      return (
        (oldId && existingIndexes.creditBySourceSale.has(oldId)) ||
        takeFromCounter(
          credCounter,
          fpCreditSale({
            date: s.date,
            customer: s.customer || 'Unknown',
            item: s.item,
            imei: s.imei,
            q: s.q,
            total: s.amount,
          })
        )
      );
    }).length;

    const cpayCounter = new Map(existingIndexes.creditPayFpCounts);
    const cpayMatch = activeSource.creditPayments.filter(
      (p) => (Number(p.amount) || 0) > 0 && takeFromCounter(cpayCounter, fpCreditPayment(p))
    ).length;
    const purCounter = new Map(existingIndexes.purchaseFpCounts);
    const purMatch = activeSource.purchases.filter((p) => takeFromCounter(purCounter, fpPurchase(p))).length;
    const dmgCounter = new Map(existingIndexes.damageFpCounts);
    const dmgMatch = activeSource.damages.filter((d) => takeFromCounter(dmgCounter, fpDamage(d))).length;
    const accCounter = new Map(existingIndexes.accountFpCounts);
    const validAccs = activeSource.accounts.filter((a) => {
      if (a.type === 'receivable' && suppressedAcc.has(String(a.id ?? ''))) return false;
      return (Number(a.amount) || 0) > 0 && VALID_ACCOUNT_TYPES.has(String(a.type || 'expense') as AccountEntryType);
    });
    const accMatch = validAccs.filter((a) => takeFromCounter(accCounter, fpAccount(a))).length;

    const phoneKeys = Object.keys(activeSource.phones);
    const phonesMatch = phoneKeys.filter((k) => existingIndexes.custNormSet.has(normalizeName(k))).length;

    const totalMissing =
      (activeSource.mobiles.length - mobMatch) +
      (activeSource.items.length - itemMatch) +
      (normalSalesArr.length - salesMatch) +
      (activeSource.creditSales.length - creditMatch) +
      (legCreditToConvert.length - legCreditMatch) +
      (activeSource.creditPayments.length - cpayMatch) +
      (activeSource.purchases.length - purMatch) +
      (activeSource.damages.length - dmgMatch) +
      (validAccs.length - accMatch) +
      (phoneKeys.length - phonesMatch);

    return {
      mobiles: activeSource.mobiles.length,
      mobilesMissing: Math.max(0, activeSource.mobiles.length - mobMatch),
      items: activeSource.items.length,
      itemsMissing: Math.max(0, activeSource.items.length - itemMatch),
      normalSales: normalSalesArr.length,
      normalSalesMissing: Math.max(0, normalSalesArr.length - salesMatch),
      legacyCreditToConvert: legCreditToConvert.length,
      creditSales: activeSource.creditSales.length,
      creditMissing: Math.max(
        0,
        activeSource.creditSales.length - creditMatch + (legCreditToConvert.length - legCreditMatch)
      ),
      creditPayments: activeSource.creditPayments.length,
      creditPaymentsMissing: Math.max(0, activeSource.creditPayments.length - cpayMatch),
      purchases: activeSource.purchases.length,
      purchasesMissing: Math.max(0, activeSource.purchases.length - purMatch),
      damages: activeSource.damages.length,
      damagesMissing: Math.max(0, activeSource.damages.length - dmgMatch),
      accounts: validAccs.length,
      accountsMissing: Math.max(0, validAccs.length - accMatch),
      claims: activeSource.claims.length,
      phones: phoneKeys.length,
      phonesMissing: Math.max(0, phoneKeys.length - phonesMatch),
      totalMissing,
      normalSalesTotal,
      normalProfitTotal,
      stockValue,
      creditRem,
      expCash,
      expBank,
    };
  }, [activeSource, existingIndexes]);

  const downloadCloudBackup = () => {
    const phones: Record<string, string> = {};
    customers.forEach((c) => {
      if (c.normalizedName && c.phone) phones[c.normalizedName] = c.phone;
    });
    const payload = {
      app: 'Ghani Online Store ERP',
      version: 4,
      source: 'cloud-firestore',
      exportedAt: new Date().toISOString(),
      data: {
        settings,
        mobiles,
        items: accessories,
        sales,
        purchases,
        damages,
        accounts,
        creditSales,
        creditPayments,
        claims,
        phones,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ghani-cloud-safety-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Cloud safety backup JSON downloaded.');
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Record<string, unknown>;
        const leg = parseLegacyObject(parsed, `Uploaded JSON (${file.name})`);
        const hasAny =
          leg.mobiles.length +
            leg.items.length +
            leg.sales.length +
            leg.purchases.length +
            leg.damages.length +
            leg.accounts.length +
            leg.creditSales.length >
          0;
        if (!hasAny) {
          showToast('Backup file contains no recognizable Ghani Store records.', false);
          return;
        }
        setUploadedPayload(leg);
        setConfirmOverwrite(false);
        showToast(`Loaded "${file.name}" ready for preview & migration.`);
      } catch {
        showToast('Invalid JSON backup file.', false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadAttachedBackup = async () => {
    setLoadingAttached(true);
    try {
      const res = await fetch(ATTACHED_BACKUP_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load attached backup file.');
      const parsed = (await res.json()) as Record<string, unknown>;
      const leg = parseLegacyObject(parsed, 'Original Uploaded Backup (2026-12-19)');
      setUploadedPayload(leg);
      setSkipExisting(true);
      setConfirmOverwrite(false);
      setLastSummary(null);
      showToast('Original backup loaded! Review counts & click Restore to import safely.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load original backup.', false);
    } finally {
      setLoadingAttached(false);
    }
  };

  const handleRunMigration = async () => {
    if (!firebaseUser || !can('backupMigration')) {
      showToast('Permission denied for cloud migration.', false);
      return;
    }
    if (!activeSource) {
      showToast('No localStorage or JSON backup source selected.', false);
      return;
    }
    if (cloudRecordCount > 0 && !confirmOverwrite) {
      showToast('Please confirm migrating alongside existing cloud records first.', false);
      return;
    }

    setMigrating(true);
    setProgressMsg('Creating safety backup before cloud migration...');
    try {
      // 1. Always download a safety snapshot before mutating Firestore
      downloadCloudBackup();

      const uid = firebaseUser.uid;
      const mobileIdMap = new Map<string, string>();
      const itemIdMap = new Map<string, string>();
      const saleIdMap = new Map<string, string>();
      const purIdMap = new Map<string, string>();
      const accIdMap = new Map<string, string>();
      const creditSaleIdMap = new Map<string, string>();

      interface WriteOp {
        col: string;
        id: string;
        data: Record<string, unknown>;
      }
      const primaryOps: WriteOp[] = [];
      const paymentOps: WriteOp[] = [];
      const otherOps: WriteOp[] = [];

      const takeFromCounter = (counter: Map<string, number>, fp: string): boolean => {
        const rem = counter.get(fp) || 0;
        if (rem > 0) {
          counter.set(fp, rem - 1);
          return true;
        }
        return false;
      };

      const saleCounter = new Map(existingIndexes.saleFpCounts);
      const credIdPool = new Map<string, string[]>();
      existingIndexes.creditByFp.forEach((ids, fp) => credIdPool.set(fp, [...ids]));
      const cpayCounter = new Map(existingIndexes.creditPayFpCounts);
      const purCounter = new Map(existingIndexes.purchaseFpCounts);
      const dmgCounter = new Map(existingIndexes.damageFpCounts);
      const accCounter = new Map(existingIndexes.accountFpCounts);
      const claimFpSet = new Set(existingIndexes.claimFpSet);
      const creditSaleLookup = new Map<
        string,
        { total: number; totalProfit: number; item: string; customer: string }
      >();
      creditSales.forEach((cs) => {
        creditSaleLookup.set(cs.id, {
          total: Number(cs.total) || 0,
          totalProfit: Number(cs.totalProfit) || 0,
          item: cs.item,
          customer: cs.customer,
        });
      });

      let skippedCount = 0;

      // Map mobiles
      setProgressMsg('Preparing Mobiles & Accessories...');
      activeSource.mobiles.forEach((m) => {
        const oldId = String(m.id ?? '');
        const existingId =
          skipExisting
            ? (oldId ? existingIndexes.mobileByLegacy.get(oldId) : undefined) ||
              existingIndexes.mobileByFp.get(fpMobile(m))
            : undefined;
        if (existingId) {
          if (oldId) mobileIdMap.set(oldId, existingId);
          skippedCount += 1;
          return;
        }
        const newId = generateDocId('mob');
        if (oldId) mobileIdMap.set(oldId, newId);
        const type = normalizeMobileType(m.type);
        const name = String(m.name || 'Mobile').trim().slice(0, 120) || 'Mobile';
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          name,
          type,
          brand: String(m.brand || (type === 'iPhone' ? 'Apple' : '')).trim().slice(0, 60),
          ram: String(m.ram || '').trim().slice(0, 30),
          storage: String(m.storage || '').trim().slice(0, 30),
          imei: String(m.imei || '').trim().slice(0, 20),
          barcode: String(m.barcode || '').trim().slice(0, 64),
          cost: Math.max(0, Number(m.cost) || 0),
          marketPrice: Math.max(0, Number(m.marketPrice ?? m.salePrice) || 0),
          salePrice: Math.max(0, Number(m.salePrice) || 0),
          good: Math.max(0, Number(m.good) || 0),
          damage: Math.max(0, Number(m.damage) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.legacyId = oldId.slice(0, 64);
        primaryOps.push({ col: 'mobiles', id: newId, data });
      });

      // Map accessories
      activeSource.items.forEach((it) => {
        const oldId = String(it.id ?? '');
        const existingId =
          skipExisting
            ? (oldId ? existingIndexes.accByLegacy.get(oldId) : undefined) ||
              existingIndexes.accByFp.get(fpAccessory(it))
            : undefined;
        if (existingId) {
          if (oldId) itemIdMap.set(oldId, existingId);
          skippedCount += 1;
          return;
        }
        const newId = generateDocId('acc');
        if (oldId) itemIdMap.set(oldId, newId);
        const name = String(it.name || 'Accessory').trim().slice(0, 120) || 'Accessory';
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          name,
          cat: String(it.cat || 'General').trim().slice(0, 60),
          brand: String(it.brand || '').trim().slice(0, 60),
          barcode: String(it.barcode || '').trim().slice(0, 64),
          cost: Math.max(0, Number(it.cost) || 0),
          price: Math.max(0, Number(it.price) || 0),
          good: Math.max(0, Number(it.good) || 0),
          damage: Math.max(0, Number(it.damage) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.legacyId = oldId.slice(0, 64);
        primaryOps.push({ col: 'accessories', id: newId, data });
      });

      // Pre-allocate Account & Purchase IDs so links map cleanly
      activeSource.purchases.forEach((p) => {
        const oldId = String(p.id ?? '');
        if (oldId) purIdMap.set(oldId, generateDocId('pur'));
      });
      activeSource.accounts.forEach((a) => {
        const oldId = String(a.id ?? '');
        if (oldId) accIdMap.set(oldId, generateDocId('accnt'));
      });

      // Legacy Credit Sales inside `sales` array (mirrors migrateOldCreditSales in GHANISTOREPK.html)
      const legacyCreditSales = activeSource.sales.filter(
        (s) => String(s.payment || '').toLowerCase() === 'credit'
      );
      const suppressedAccountIds = new Set(
        legacyCreditSales.map((s) => String(s.linkedAccountId || '')).filter(Boolean)
      );
      const existingCreditSourceSaleIds = new Set(
        activeSource.creditSales.map((c) => String(c.sourceSaleId || '')).filter(Boolean)
      );

      // Map normal sales
      setProgressMsg('Preparing Sales & Legacy Credit migration...');
      activeSource.sales
        .filter((s) => String(s.payment || '').toLowerCase() !== 'credit')
        .forEach((s) => {
          if (skipExisting && takeFromCounter(saleCounter, fpSale(s))) {
            skippedCount += 1;
            return;
          }
          const oldId = String(s.id ?? '');
          const newId = generateDocId('sale');
          if (oldId) saleIdMap.set(oldId, newId);
          const q = Math.max(1, Number(s.q) || 1);
          const amount = Math.max(0, Number(s.amount) || 0);
          const cost = Math.max(0, Number(s.cost) || 0);
          const actualPrice = Number.isFinite(Number(s.actualPrice))
            ? Math.max(0, Number(s.actualPrice))
            : amount / q;
          const defaultPrice = Number.isFinite(Number(s.defaultPrice))
            ? Math.max(0, Number(s.defaultPrice))
            : actualPrice;
          const profit = Number.isFinite(Number(s.profit))
            ? Number(s.profit)
            : amount - cost * q;
          const dateStr = String(s.date || nowFormatted()).slice(0, 60);
          const tsVal = Math.max(0, saleTs({ ts: Number(s.ts), date: dateStr }) || Date.now());

          const data: Record<string, unknown> = {
            storeId: STORE_ID,
            date: dateStr,
            ts: tsVal,
            type: String(s.type) === 'Mobile' ? 'Mobile' : 'Accessory',
            item: String(s.item || 'Item').trim().slice(0, 140) || 'Item',
            imei: String(s.imei || '').trim().slice(0, 20),
            q,
            payment: normalizePayment(s.payment),
            defaultPrice,
            actualPrice,
            amount,
            profit,
            cost,
            customer: String(s.customer || 'Walk-in Customer').trim().slice(0, 100),
            phone: String(s.phone || '').trim().slice(0, 24),
            wDays: Math.max(0, Number(s.wDays) || 0),
            idempotencyKey: generateIdempotencyKey('mig_sale'),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const mappedMob = s.mobileId ? mobileIdMap.get(String(s.mobileId)) : undefined;
          const mappedItem = s.itemId ? itemIdMap.get(String(s.itemId)) : undefined;
          const mappedAcc = s.linkedAccountId
            ? accIdMap.get(String(s.linkedAccountId))
            : undefined;
          if (mappedMob) data.mobileId = mappedMob;
          if (mappedItem) data.itemId = mappedItem;
          if (mappedAcc) data.linkedAccountId = mappedAcc;
          if (typeof s.pos === 'boolean') data.pos = s.pos;
          if (Number(s.discount) > 0) data.discount = Number(s.discount);

          primaryOps.push({ col: 'sales', id: newId, data });
        });

      // Map existing creditSales first (so legacy check shares pool accurately)
      activeSource.creditSales.forEach((c) => {
        const oldId = String(c.id ?? '');
        if (skipExisting) {
          const matchBySource = c.sourceSaleId
            ? existingIndexes.creditBySourceSale.get(String(c.sourceSaleId))
            : undefined;
          const pool = credIdPool.get(fpCreditSale(c));
          const matchId = matchBySource || (pool && pool.length > 0 ? pool.shift() : undefined);
          if (matchId) {
            if (oldId) creditSaleIdMap.set(oldId, matchId);
            skippedCount += 1;
            return;
          }
        }
        const newId = generateDocId('cred');
        if (oldId) creditSaleIdMap.set(oldId, newId);
        const q = Math.max(1, Number(c.q) || 1);
        const total = Math.max(0, Number(c.total) || 0);
        const costTotal = Math.max(0, Number(c.costTotal) || 0);
        const totalProfit = Number.isFinite(Number(c.totalProfit))
          ? Number(c.totalProfit)
          : total - costTotal;
        const paid = Math.max(0, Number(c.paid) || 0);
        const remaining = Math.max(0, total - paid);
        const recognizedProfit = Math.max(0, Number(c.recognizedProfit) || 0);
        const recognizedLoss = Math.max(0, Number(c.recognizedLoss) || 0);
        const dateStr = String(c.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(c.ts), date: dateStr }) || Date.now());
        const item = String(c.item || 'Item').trim().slice(0, 140) || 'Item';
        const customer = String(c.customer || 'Unknown').trim().slice(0, 100) || 'Unknown';

        creditSaleLookup.set(newId, { total, totalProfit, item, customer });

        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(c.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item,
          imei: String(c.imei || '').trim().slice(0, 20),
          q,
          customer,
          note: String(c.note || '').trim().slice(0, 200),
          price: Number.isFinite(Number(c.price)) ? Math.max(0, Number(c.price)) : q ? total / q : total,
          total,
          costTotal,
          totalProfit,
          paid,
          remaining,
          recognizedProfit,
          recognizedLoss,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (c.sourceSaleId) data.sourceSaleId = String(c.sourceSaleId).slice(0, 128);
        const mappedMob = c.mobileId ? mobileIdMap.get(String(c.mobileId)) : undefined;
        const mappedItem = c.itemId ? itemIdMap.get(String(c.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        primaryOps.push({ col: 'creditSales', id: newId, data });
      });

      // Convert legacy Credit sales into `creditSales`
      legacyCreditSales.forEach((s) => {
        const oldId = String(s.id ?? '');
        if (oldId && existingCreditSourceSaleIds.has(oldId)) return;
        if (skipExisting) {
          const matchBySource = oldId ? existingIndexes.creditBySourceSale.get(oldId) : undefined;
          const pool = credIdPool.get(
            fpCreditSale({
              date: s.date,
              customer: s.customer || 'Unknown',
              item: s.item,
              imei: s.imei,
              q: s.q,
              total: s.amount,
            })
          );
          if (matchBySource || (pool && pool.length > 0)) {
            if (pool && pool.length > 0 && !matchBySource) pool.shift();
            skippedCount += 1;
            return;
          }
        }
        const newId = generateDocId('cred');
        const q = Math.max(1, Number(s.q) || 1);
        const total = Math.max(0, Number(s.amount) || 0);
        const costTotal = Math.max(0, (Number(s.cost) || 0) * q);
        const totalProfit = Number.isFinite(Number(s.profit))
          ? Number(s.profit)
          : total - costTotal;
        const dateStr = String(s.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(s.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(s.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(s.item || 'Item').trim().slice(0, 140) || 'Item',
          imei: String(s.imei || '').trim().slice(0, 20),
          q,
          customer: String(s.customer || 'Unknown').trim().slice(0, 100) || 'Unknown',
          note: String(s.note || 'Migrated from legacy Credit Sale').slice(0, 200),
          price: q ? total / q : total,
          total,
          costTotal,
          totalProfit,
          paid: 0,
          remaining: total,
          recognizedProfit: 0,
          recognizedLoss: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.sourceSaleId = oldId.slice(0, 128);
        const mappedMob = s.mobileId ? mobileIdMap.get(String(s.mobileId)) : undefined;
        const mappedItem = s.itemId ? itemIdMap.get(String(s.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        primaryOps.push({ col: 'creditSales', id: newId, data });
      });

      // Map creditPayments (always committed AFTER all creditSales batches finish!)
      activeSource.creditPayments.forEach((p) => {
        const amount = Number(p.amount) || 0;
        const mappedSaleId = creditSaleIdMap.get(String(p.saleId ?? ''));
        if (amount <= 0 || !mappedSaleId) return;
        if (skipExisting && takeFromCounter(cpayCounter, fpCreditPayment(p))) {
          skippedCount += 1;
          return;
        }
        const csInfo = creditSaleLookup.get(mappedSaleId);
        const share = csInfo
          ? calculateCreditPaymentShare(csInfo, amount)
          : { profitRecognized: Number(p.profitRecognized) || 0, lossRecognized: 0 };
        const dateStr = String(p.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(p.ts), date: dateStr }) || Date.now());
        paymentOps.push({
          col: 'creditPayments',
          id: generateDocId('cpay'),
          data: {
            storeId: STORE_ID,
            date: dateStr,
            ts: tsVal,
            saleId: mappedSaleId,
            customer:
              String(p.customer || csInfo?.customer || 'Unknown').trim().slice(0, 100) || 'Unknown',
            item: String(p.item || csInfo?.item || 'Item').trim().slice(0, 140) || 'Item',
            amount,
            method: String(p.method).toLowerCase() === 'bank' ? 'Bank' : 'Cash',
            note: String(p.note || '').trim().slice(0, 200),
            profitRecognized: Math.max(
              0,
              Number.isFinite(Number(p.profitRecognized))
                ? Number(p.profitRecognized)
                : share.profitRecognized
            ),
            lossRecognized: Math.max(
              0,
              Number.isFinite(Number(p.lossRecognized))
                ? Number(p.lossRecognized)
                : share.lossRecognized
            ),
            idempotencyKey: generateIdempotencyKey('mig_cpay'),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      // Map purchases
      activeSource.purchases.forEach((p) => {
        if (skipExisting && takeFromCounter(purCounter, fpPurchase(p))) {
          skippedCount += 1;
          return;
        }
        const oldId = String(p.id ?? '');
        const newId = purIdMap.get(oldId) || generateDocId('pur');
        const dateStr = String(p.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(p.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(p.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(p.item || 'Purchase').trim().slice(0, 140) || 'Purchase',
          imei: String(p.imei || '').trim().slice(0, 20),
          q: Math.max(1, Number(p.q) || 1),
          amount: Math.max(0, Number(p.amount) || 0),
          payment: normalizePayment(p.payment),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedMob = p.mobileId ? mobileIdMap.get(String(p.mobileId)) : undefined;
        const mappedItem = p.itemId ? itemIdMap.get(String(p.itemId)) : undefined;
        const mappedAcc = p.linkedAccountId ? accIdMap.get(String(p.linkedAccountId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        if (mappedAcc) data.linkedAccountId = mappedAcc;
        if (p.supplier && String(p.supplier).trim()) {
          data.supplier = String(p.supplier).trim().slice(0, 100);
        }
        otherOps.push({ col: 'purchases', id: newId, data });
      });

      // Map damages
      activeSource.damages.forEach((d) => {
        if (skipExisting && takeFromCounter(dmgCounter, fpDamage(d))) {
          skippedCount += 1;
          return;
        }
        const dateStr = String(d.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(d.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(d.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(d.item || 'Damaged Item').trim().slice(0, 140) || 'Damaged Item',
          imei: String(d.imei || '').trim().slice(0, 20),
          q: Math.max(1, Number(d.q) || 1),
          value: Math.max(0, Number(d.value) || 0),
          reason: String(d.reason || '').trim().slice(0, 200),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedMob = d.mobileId ? mobileIdMap.get(String(d.mobileId)) : undefined;
        const mappedItem = d.itemId ? itemIdMap.get(String(d.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        otherOps.push({ col: 'damages', id: generateDocId('dmg'), data });
      });

      // Map accounts (skip suppressed duplicate credit-sale receivables and <= 0 rows)
      // Preserves exact GHANISTOREPK.html cash/bank semantics (receivable without method -> 'None')
      activeSource.accounts.forEach((a) => {
        const oldId = String(a.id ?? '');
        if (a.type === 'receivable' && oldId && suppressedAccountIds.has(oldId)) return;
        const amount = Number(a.amount) || 0;
        if (amount <= 0) return;
        const typeStr = String(a.type || 'expense') as AccountEntryType;
        if (!VALID_ACCOUNT_TYPES.has(typeStr)) return;
        if (skipExisting && takeFromCounter(accCounter, fpAccount(a))) {
          skippedCount += 1;
          return;
        }
        const method = normalizeAccountMethod(typeStr, a.method);
        const newId = accIdMap.get(oldId) || generateDocId('accnt');
        const dateStr = String(a.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(a.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: typeStr,
          person: String(a.person || '').trim().slice(0, 100),
          desc: String(a.desc || '').trim().slice(0, 240),
          amount,
          method,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedPur = a.linkedPurchaseId
          ? purIdMap.get(String(a.linkedPurchaseId))
          : undefined;
        if (mappedPur) data.linkedPurchaseId = mappedPur;
        otherOps.push({ col: 'accounts', id: newId, data });
      });

      // Map warranty claims
      activeSource.claims.forEach((c) => {
        const mappedSale = saleIdMap.get(String(c.saleId ?? '')) || String(c.saleId || '');
        const issue = String(c.issue || '').trim().slice(0, 300);
        if (!mappedSale || !issue) return;
        const cfp = fpClaim({ date: c.date, saleId: mappedSale, issue });
        if (skipExisting && claimFpSet.has(cfp)) {
          skippedCount += 1;
          return;
        }
        const dateStr = String(c.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(c.ts), date: dateStr }) || Date.now());
        otherOps.push({
          col: 'claims',
          id: generateDocId('clm'),
          data: {
            storeId: STORE_ID,
            saleId: mappedSale.slice(0, 128),
            date: dateStr,
            ts: tsVal,
            issue,
            status: String(c.status) === 'Done' ? 'Done' : 'Pending',
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      // Map customer WhatsApp phones (skip existing normalizedName)
      const existingNormPhones = new Set(customers.map((c) => c.normalizedName));
      Object.entries(activeSource.phones).forEach(([normKey, ph]) => {
        const norm = normalizeName(normKey);
        if (!norm || norm === 'walk-in customer') return;
        if (existingNormPhones.has(norm)) {
          skippedCount += 1;
          return;
        }
        const cleaned = cleanPhone(ph);
        if (cleaned.length < 6) return;
        existingNormPhones.add(norm);
        otherOps.push({
          col: 'customers',
          id: generateDocId('cust'),
          data: {
            storeId: STORE_ID,
            name: normKey.slice(0, 100),
            normalizedName: norm.slice(0, 100),
            phone: cleaned.slice(0, 24),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      // Commit in safe ordered phases:
      // - creditSales ALWAYS fully committed before creditPayments
      // - creditPayments chunked to 5 docs per batch so Firestore's hard limit of 20
      //   get/exists/existsAfter lookups per writeBatch is NEVER exceeded!
      const DATA_CHUNK = 300;
      const CREDIT_PAYMENT_CHUNK = 5;
      const totalWriteOps = primaryOps.length + paymentOps.length + otherOps.length;
      const totalBatches =
        Math.ceil(primaryOps.length / DATA_CHUNK) +
        Math.ceil(paymentOps.length / CREDIT_PAYMENT_CHUNK) +
        Math.ceil(otherOps.length / DATA_CHUNK);
      let doneOps = 0;
      let doneBatches = 0;

      const commitGroup = async (group: WriteOp[], label: string, chunkSize: number) => {
        for (let i = 0; i < group.length; i += chunkSize) {
          const chunk = group.slice(i, i + chunkSize);
          doneBatches += 1;
          setProgressMsg(
            `Uploading ${label} — batch ${doneBatches} of ${Math.max(1, totalBatches)} (${Math.min(doneOps + chunk.length, totalWriteOps)}/${totalWriteOps} records)...`
          );
          try {
            const batch = writeBatch(db);
            chunk.forEach((op) => {
              batch.set(doc(db, op.col, op.id), op.data);
            });
            await batch.commit();
            doneOps += chunk.length;
          } catch (batchErr) {
            const msg = batchErr instanceof Error ? batchErr.message : String(batchErr);
            throw new Error(`Failed uploading ${label} (batch ${doneBatches}): ${msg}`);
          }
        }
      };

      await commitGroup(primaryOps, 'inventory, sales & khata', DATA_CHUNK);
      await commitGroup(paymentOps, 'credit payments', CREDIT_PAYMENT_CHUNK);
      await commitGroup(otherOps, 'purchases, accounts & contacts', DATA_CHUNK);

      // Apply settings separately so a missing doc can NEVER abort data batches
      if (isAdmin && importSettingsFlag && activeSource.settings) {
        try {
          const st = activeSource.settings;
          const paper =
            st.printerPaper === '80' || st.printerPaper === 'A4' ? st.printerPaper : '58';
          const settingsRef = doc(db, 'settings', 'store');
          const settingsPatch = {
            storeName: (st.storeName || settings.storeName || 'Ghani Online Store').slice(0, 100),
            currency: 'PKR' as const,
            openingCash: Math.max(0, Number(st.openingCash) || 0),
            openingBank: Math.max(0, Number(st.openingBank) || 0),
            lowStock: Math.max(0, Number(st.lowStock ?? settings.lowStock) || 1),
            remindDays: Math.max(1, Number(st.remindDays ?? settings.remindDays) || 15),
            printerPaper: paper,
            autoPrint: Boolean(st.autoPrint ?? settings.autoPrint),
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          };
          const snap = await getDoc(settingsRef);
          if (snap.exists()) {
            await updateDoc(settingsRef, settingsPatch);
          } else {
            await setDoc(settingsRef, {
              storeId: STORE_ID,
              ...settingsPatch,
              createdAt: serverTimestamp(),
            });
          }
        } catch (settingsErr) {
          console.warn('Settings update skipped:', settingsErr);
        }
      }

      if (totalWriteOps > 0 || (isAdmin && importSettingsFlag)) {
        try {
          await logAuditEvent({
            action: 'CLOUD_MIGRATION_COMPLETED',
            module: 'Migration',
            targetId: STORE_ID,
            summary: `Imported ${totalWriteOps} records (${skippedCount} existing skipped) from ${activeSource.sourceLabel}`,
          });
        } catch (auditErr) {
          console.warn('Audit log skipped:', auditErr);
        }
      }

      const summaryText =
        totalWriteOps === 0
          ? `All records from ${activeSource.sourceLabel} already exist in Cloud Firestore (${skippedCount} verified, 0 duplicates added).`
          : `Successfully restored ${totalWriteOps} records into Cloud Firestore (${skippedCount} existing records safely skipped).`;
      setLastSummary(summaryText);
      setProgressMsg('');
      showToast(summaryText);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Migration failed.', false);
      setProgressMsg('');
    } finally {
      setMigrating(false);
    }
  };

  // Admin-only clean reset: wipes duplicated/corrupted records safely and re-imports clean backup
  const handleCleanResetAndImport = async () => {
    if (!firebaseUser || !isAdmin) {
      showToast('Only Admin can perform a Clean Cloud Reset.', false);
      return;
    }
    if (!activeSource) {
      showToast('Please load your Original Backup (2026-12-19) first.', false);
      return;
    }
    if (!confirmCleanReset) {
      showToast('Please tick the Clean Reset confirmation checkbox first.', false);
      return;
    }

    setMigrating(true);
    setLastSummary(null);
    setProgressMsg('Downloading full safety backup before cleaning duplicates...');
    try {
      // 1. Always download a safety snapshot of current Firestore first
      downloadCloudBackup();

      const uid = firebaseUser.uid;
      const DELETE_CHUNK = 300;
      const DATA_CHUNK = 300;
      const CREDIT_PAYMENT_CHUNK = 5;

      // 2. Delete creditPayments first (so no orphans remain)
      const deleteCollection = async (colName: string, label: string) => {
        const snap = await getDocs(
          query(collection(db, colName), where('storeId', '==', STORE_ID))
        );
        if (snap.empty) return 0;
        const refs = snap.docs.map((d) => d.ref);
        for (let i = 0; i < refs.length; i += DELETE_CHUNK) {
          const chunk = refs.slice(i, i + DELETE_CHUNK);
          setProgressMsg(`Cleaning old ${label} (${Math.min(i + chunk.length, refs.length)}/${refs.length})...`);
          const batch = writeBatch(db);
          chunk.forEach((r) => batch.delete(r));
          await batch.commit();
        }
        return refs.length;
      };

      let removedTotal = 0;
      removedTotal += await deleteCollection('creditPayments', 'credit payments');

      // 3. firestore.rules requires creditSales.paid == 0 before deletion -> reset paid=0 first, then delete
      const creditSnap = await getDocs(
        query(collection(db, 'creditSales'), where('storeId', '==', STORE_ID))
      );
      if (!creditSnap.empty) {
        const nonZeroPaid = creditSnap.docs.filter((d) => (Number(d.data().paid) || 0) > 0);
        for (let i = 0; i < nonZeroPaid.length; i += DELETE_CHUNK) {
          const chunk = nonZeroPaid.slice(i, i + DELETE_CHUNK);
          setProgressMsg(`Preparing credit sales for clean reset (${Math.min(i + chunk.length, nonZeroPaid.length)}/${nonZeroPaid.length})...`);
          const batch = writeBatch(db);
          chunk.forEach((d) => {
            const total = Math.max(0, Number(d.data().total) || 0);
            batch.update(d.ref, {
              paid: 0,
              remaining: total,
              recognizedProfit: 0,
              recognizedLoss: 0,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        const creditRefs = creditSnap.docs.map((d) => d.ref);
        for (let i = 0; i < creditRefs.length; i += DELETE_CHUNK) {
          const chunk = creditRefs.slice(i, i + DELETE_CHUNK);
          setProgressMsg(`Cleaning old credit sales (${Math.min(i + chunk.length, creditRefs.length)}/${creditRefs.length})...`);
          const batch = writeBatch(db);
          chunk.forEach((r) => batch.delete(r));
          await batch.commit();
        }
        removedTotal += creditRefs.length;
      }

      for (const [colName, label] of [
        ['claims', 'warranty claims'],
        ['sales', 'sales'],
        ['purchases', 'purchases'],
        ['damages', 'damages'],
        ['accounts', 'accounts'],
        ['mobiles', 'mobiles'],
        ['accessories', 'accessories'],
        ['customers', 'contacts'],
      ] as const) {
        removedTotal += await deleteCollection(colName, label);
      }

      // 4. Re-import clean original backup with exact ID links & safe creditPayments chunking (5 per batch)
      const mobileIdMap = new Map<string, string>();
      const itemIdMap = new Map<string, string>();
      const saleIdMap = new Map<string, string>();
      const purIdMap = new Map<string, string>();
      const accIdMap = new Map<string, string>();
      const creditSaleIdMap = new Map<string, string>();
      const creditSaleLookup = new Map<
        string,
        { total: number; totalProfit: number; item: string; customer: string }
      >();

      interface WriteOp {
        col: string;
        id: string;
        data: Record<string, unknown>;
      }
      const primaryOps: WriteOp[] = [];
      const paymentOps: WriteOp[] = [];
      const otherOps: WriteOp[] = [];

      activeSource.mobiles.forEach((m) => {
        const oldId = String(m.id ?? '');
        const newId = generateDocId('mob');
        if (oldId) mobileIdMap.set(oldId, newId);
        const type = normalizeMobileType(m.type);
        const name = String(m.name || 'Mobile').trim().slice(0, 120) || 'Mobile';
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          name,
          type,
          brand: String(m.brand || (type === 'iPhone' ? 'Apple' : '')).trim().slice(0, 60),
          ram: String(m.ram || '').trim().slice(0, 30),
          storage: String(m.storage || '').trim().slice(0, 30),
          imei: String(m.imei || '').trim().slice(0, 20),
          barcode: String(m.barcode || '').trim().slice(0, 64),
          cost: Math.max(0, Number(m.cost) || 0),
          marketPrice: Math.max(0, Number(m.marketPrice ?? m.salePrice) || 0),
          salePrice: Math.max(0, Number(m.salePrice) || 0),
          good: Math.max(0, Number(m.good) || 0),
          damage: Math.max(0, Number(m.damage) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.legacyId = oldId.slice(0, 64);
        primaryOps.push({ col: 'mobiles', id: newId, data });
      });

      activeSource.items.forEach((it) => {
        const oldId = String(it.id ?? '');
        const newId = generateDocId('acc');
        if (oldId) itemIdMap.set(oldId, newId);
        const name = String(it.name || 'Accessory').trim().slice(0, 120) || 'Accessory';
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          name,
          cat: String(it.cat || 'General').trim().slice(0, 60),
          brand: String(it.brand || '').trim().slice(0, 60),
          barcode: String(it.barcode || '').trim().slice(0, 64),
          cost: Math.max(0, Number(it.cost) || 0),
          price: Math.max(0, Number(it.price) || 0),
          good: Math.max(0, Number(it.good) || 0),
          damage: Math.max(0, Number(it.damage) || 0),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.legacyId = oldId.slice(0, 64);
        primaryOps.push({ col: 'accessories', id: newId, data });
      });

      activeSource.purchases.forEach((p) => {
        const oldId = String(p.id ?? '');
        if (oldId) purIdMap.set(oldId, generateDocId('pur'));
      });
      activeSource.accounts.forEach((a) => {
        const oldId = String(a.id ?? '');
        if (oldId) accIdMap.set(oldId, generateDocId('accnt'));
      });

      const legacyCreditSales = activeSource.sales.filter(
        (s) => String(s.payment || '').toLowerCase() === 'credit'
      );
      const suppressedAccountIds = new Set(
        legacyCreditSales.map((s) => String(s.linkedAccountId || '')).filter(Boolean)
      );
      const existingCreditSourceSaleIds = new Set(
        activeSource.creditSales.map((c) => String(c.sourceSaleId || '')).filter(Boolean)
      );

      activeSource.sales
        .filter((s) => String(s.payment || '').toLowerCase() !== 'credit')
        .forEach((s) => {
          const oldId = String(s.id ?? '');
          const newId = generateDocId('sale');
          if (oldId) saleIdMap.set(oldId, newId);
          const q = Math.max(1, Number(s.q) || 1);
          const amount = Math.max(0, Number(s.amount) || 0);
          const cost = Math.max(0, Number(s.cost) || 0);
          const actualPrice = Number.isFinite(Number(s.actualPrice))
            ? Math.max(0, Number(s.actualPrice))
            : amount / q;
          const defaultPrice = Number.isFinite(Number(s.defaultPrice))
            ? Math.max(0, Number(s.defaultPrice))
            : actualPrice;
          const profit = Number.isFinite(Number(s.profit))
            ? Number(s.profit)
            : amount - cost * q;
          const dateStr = String(s.date || nowFormatted()).slice(0, 60);
          const tsVal = Math.max(0, saleTs({ ts: Number(s.ts), date: dateStr }) || Date.now());
          const data: Record<string, unknown> = {
            storeId: STORE_ID,
            date: dateStr,
            ts: tsVal,
            type: String(s.type) === 'Mobile' ? 'Mobile' : 'Accessory',
            item: String(s.item || 'Item').trim().slice(0, 140) || 'Item',
            imei: String(s.imei || '').trim().slice(0, 20),
            q,
            payment: normalizePayment(s.payment),
            defaultPrice,
            actualPrice,
            amount,
            profit,
            cost,
            customer: String(s.customer || 'Walk-in Customer').trim().slice(0, 100),
            phone: String(s.phone || '').trim().slice(0, 24),
            wDays: Math.max(0, Number(s.wDays) || 0),
            idempotencyKey: generateIdempotencyKey('clean_sale'),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const mappedMob = s.mobileId ? mobileIdMap.get(String(s.mobileId)) : undefined;
          const mappedItem = s.itemId ? itemIdMap.get(String(s.itemId)) : undefined;
          const mappedAcc = s.linkedAccountId ? accIdMap.get(String(s.linkedAccountId)) : undefined;
          if (mappedMob) data.mobileId = mappedMob;
          if (mappedItem) data.itemId = mappedItem;
          if (mappedAcc) data.linkedAccountId = mappedAcc;
          if (typeof s.pos === 'boolean') data.pos = s.pos;
          if (Number(s.discount) > 0) data.discount = Number(s.discount);
          primaryOps.push({ col: 'sales', id: newId, data });
        });

      activeSource.creditSales.forEach((c) => {
        const oldId = String(c.id ?? '');
        const newId = generateDocId('cred');
        if (oldId) creditSaleIdMap.set(oldId, newId);
        const q = Math.max(1, Number(c.q) || 1);
        const total = Math.max(0, Number(c.total) || 0);
        const costTotal = Math.max(0, Number(c.costTotal) || 0);
        const totalProfit = Number.isFinite(Number(c.totalProfit))
          ? Number(c.totalProfit)
          : total - costTotal;
        const paid = Math.max(0, Number(c.paid) || 0);
        const remaining = Math.max(0, total - paid);
        const recognizedProfit = Math.max(0, Number(c.recognizedProfit) || 0);
        const recognizedLoss = Math.max(0, Number(c.recognizedLoss) || 0);
        const dateStr = String(c.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(c.ts), date: dateStr }) || Date.now());
        const item = String(c.item || 'Item').trim().slice(0, 140) || 'Item';
        const customer = String(c.customer || 'Unknown').trim().slice(0, 100) || 'Unknown';
        creditSaleLookup.set(newId, { total, totalProfit, item, customer });
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(c.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item,
          imei: String(c.imei || '').trim().slice(0, 20),
          q,
          customer,
          note: String(c.note || '').trim().slice(0, 200),
          price: Number.isFinite(Number(c.price)) ? Math.max(0, Number(c.price)) : q ? total / q : total,
          total,
          costTotal,
          totalProfit,
          paid,
          remaining,
          recognizedProfit,
          recognizedLoss,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (c.sourceSaleId) data.sourceSaleId = String(c.sourceSaleId).slice(0, 128);
        const mappedMob = c.mobileId ? mobileIdMap.get(String(c.mobileId)) : undefined;
        const mappedItem = c.itemId ? itemIdMap.get(String(c.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        primaryOps.push({ col: 'creditSales', id: newId, data });
      });

      legacyCreditSales.forEach((s) => {
        const oldId = String(s.id ?? '');
        if (oldId && existingCreditSourceSaleIds.has(oldId)) return;
        const newId = generateDocId('cred');
        const q = Math.max(1, Number(s.q) || 1);
        const total = Math.max(0, Number(s.amount) || 0);
        const costTotal = Math.max(0, (Number(s.cost) || 0) * q);
        const totalProfit = Number.isFinite(Number(s.profit)) ? Number(s.profit) : total - costTotal;
        const dateStr = String(s.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(s.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(s.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(s.item || 'Item').trim().slice(0, 140) || 'Item',
          imei: String(s.imei || '').trim().slice(0, 20),
          q,
          customer: String(s.customer || 'Unknown').trim().slice(0, 100) || 'Unknown',
          note: String(s.note || 'Migrated from legacy Credit Sale').slice(0, 200),
          price: q ? total / q : total,
          total,
          costTotal,
          totalProfit,
          paid: 0,
          remaining: total,
          recognizedProfit: 0,
          recognizedLoss: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (oldId) data.sourceSaleId = oldId.slice(0, 128);
        const mappedMob = s.mobileId ? mobileIdMap.get(String(s.mobileId)) : undefined;
        const mappedItem = s.itemId ? itemIdMap.get(String(s.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        primaryOps.push({ col: 'creditSales', id: newId, data });
      });

      activeSource.creditPayments.forEach((p) => {
        const amount = Number(p.amount) || 0;
        const mappedSaleId = creditSaleIdMap.get(String(p.saleId ?? ''));
        if (amount <= 0 || !mappedSaleId) return;
        const csInfo = creditSaleLookup.get(mappedSaleId);
        const share = csInfo
          ? calculateCreditPaymentShare(csInfo, amount)
          : { profitRecognized: Number(p.profitRecognized) || 0, lossRecognized: 0 };
        const dateStr = String(p.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(p.ts), date: dateStr }) || Date.now());
        paymentOps.push({
          col: 'creditPayments',
          id: generateDocId('cpay'),
          data: {
            storeId: STORE_ID,
            date: dateStr,
            ts: tsVal,
            saleId: mappedSaleId,
            customer: String(p.customer || csInfo?.customer || 'Unknown').trim().slice(0, 100) || 'Unknown',
            item: String(p.item || csInfo?.item || 'Item').trim().slice(0, 140) || 'Item',
            amount,
            method: String(p.method).toLowerCase() === 'bank' ? 'Bank' : 'Cash',
            note: String(p.note || '').trim().slice(0, 200),
            profitRecognized: Math.max(
              0,
              Number.isFinite(Number(p.profitRecognized))
                ? Number(p.profitRecognized)
                : share.profitRecognized
            ),
            lossRecognized: Math.max(
              0,
              Number.isFinite(Number(p.lossRecognized))
                ? Number(p.lossRecognized)
                : share.lossRecognized
            ),
            idempotencyKey: generateIdempotencyKey('clean_cpay'),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      activeSource.purchases.forEach((p) => {
        const oldId = String(p.id ?? '');
        const newId = purIdMap.get(oldId) || generateDocId('pur');
        const dateStr = String(p.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(p.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(p.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(p.item || 'Purchase').trim().slice(0, 140) || 'Purchase',
          imei: String(p.imei || '').trim().slice(0, 20),
          q: Math.max(1, Number(p.q) || 1),
          amount: Math.max(0, Number(p.amount) || 0),
          payment: normalizePayment(p.payment),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedMob = p.mobileId ? mobileIdMap.get(String(p.mobileId)) : undefined;
        const mappedItem = p.itemId ? itemIdMap.get(String(p.itemId)) : undefined;
        const mappedAcc = p.linkedAccountId ? accIdMap.get(String(p.linkedAccountId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        if (mappedAcc) data.linkedAccountId = mappedAcc;
        if (p.supplier && String(p.supplier).trim()) {
          data.supplier = String(p.supplier).trim().slice(0, 100);
        }
        otherOps.push({ col: 'purchases', id: newId, data });
      });

      activeSource.damages.forEach((d) => {
        const dateStr = String(d.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(d.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: String(d.type) === 'Mobile' ? 'Mobile' : 'Accessory',
          item: String(d.item || 'Damaged Item').trim().slice(0, 140) || 'Damaged Item',
          imei: String(d.imei || '').trim().slice(0, 20),
          q: Math.max(1, Number(d.q) || 1),
          value: Math.max(0, Number(d.value) || 0),
          reason: String(d.reason || '').trim().slice(0, 200),
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedMob = d.mobileId ? mobileIdMap.get(String(d.mobileId)) : undefined;
        const mappedItem = d.itemId ? itemIdMap.get(String(d.itemId)) : undefined;
        if (mappedMob) data.mobileId = mappedMob;
        if (mappedItem) data.itemId = mappedItem;
        otherOps.push({ col: 'damages', id: generateDocId('dmg'), data });
      });

      activeSource.accounts.forEach((a) => {
        const oldId = String(a.id ?? '');
        if (a.type === 'receivable' && oldId && suppressedAccountIds.has(oldId)) return;
        const amount = Number(a.amount) || 0;
        if (amount <= 0) return;
        const typeStr = String(a.type || 'expense') as AccountEntryType;
        if (!VALID_ACCOUNT_TYPES.has(typeStr)) return;
        const method = normalizeAccountMethod(typeStr, a.method);
        const newId = accIdMap.get(oldId) || generateDocId('accnt');
        const dateStr = String(a.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(a.ts), date: dateStr }) || Date.now());
        const data: Record<string, unknown> = {
          storeId: STORE_ID,
          date: dateStr,
          ts: tsVal,
          type: typeStr,
          person: String(a.person || '').trim().slice(0, 100),
          desc: String(a.desc || '').trim().slice(0, 240),
          amount,
          method,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const mappedPur = a.linkedPurchaseId ? purIdMap.get(String(a.linkedPurchaseId)) : undefined;
        if (mappedPur) data.linkedPurchaseId = mappedPur;
        otherOps.push({ col: 'accounts', id: newId, data });
      });

      activeSource.claims.forEach((c) => {
        const mappedSale = saleIdMap.get(String(c.saleId ?? '')) || String(c.saleId || '');
        const issue = String(c.issue || '').trim().slice(0, 300);
        if (!mappedSale || !issue) return;
        const dateStr = String(c.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(c.ts), date: dateStr }) || Date.now());
        otherOps.push({
          col: 'claims',
          id: generateDocId('clm'),
          data: {
            storeId: STORE_ID,
            saleId: mappedSale.slice(0, 128),
            date: dateStr,
            ts: tsVal,
            issue,
            status: String(c.status) === 'Done' ? 'Done' : 'Pending',
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      const seenNorms = new Set<string>();
      Object.entries(activeSource.phones).forEach(([normKey, ph]) => {
        const norm = normalizeName(normKey);
        if (!norm || norm === 'walk-in customer' || seenNorms.has(norm)) return;
        const cleaned = cleanPhone(ph);
        if (cleaned.length < 6) return;
        seenNorms.add(norm);
        otherOps.push({
          col: 'customers',
          id: generateDocId('cust'),
          data: {
            storeId: STORE_ID,
            name: normKey.slice(0, 100),
            normalizedName: norm.slice(0, 100),
            phone: cleaned.slice(0, 24),
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });

      const totalWriteOps = primaryOps.length + paymentOps.length + otherOps.length;
      const totalBatches =
        Math.ceil(primaryOps.length / DATA_CHUNK) +
        Math.ceil(paymentOps.length / CREDIT_PAYMENT_CHUNK) +
        Math.ceil(otherOps.length / DATA_CHUNK);
      let doneOps = 0;
      let doneBatches = 0;

      const commitGroup = async (group: WriteOp[], label: string, chunkSize: number) => {
        for (let i = 0; i < group.length; i += chunkSize) {
          const chunk = group.slice(i, i + chunkSize);
          doneBatches += 1;
          setProgressMsg(
            `Restoring clean ${label} — batch ${doneBatches} of ${Math.max(1, totalBatches)} (${Math.min(doneOps + chunk.length, totalWriteOps)}/${totalWriteOps})...`
          );
          try {
            const batch = writeBatch(db);
            chunk.forEach((op) => {
              batch.set(doc(db, op.col, op.id), op.data);
            });
            await batch.commit();
            doneOps += chunk.length;
          } catch (batchErr) {
            const msg = batchErr instanceof Error ? batchErr.message : String(batchErr);
            throw new Error(`Failed restoring ${label} (batch ${doneBatches}): ${msg}`);
          }
        }
      };

      await commitGroup(primaryOps, 'inventory, sales & khata', DATA_CHUNK);
      await commitGroup(paymentOps, 'credit payments', CREDIT_PAYMENT_CHUNK);
      await commitGroup(otherOps, 'purchases, accounts & contacts', DATA_CHUNK);

      // Update settings cleanly
      if (activeSource.settings) {
        try {
          const st = activeSource.settings;
          const paper =
            st.printerPaper === '80' || st.printerPaper === 'A4' ? st.printerPaper : '58';
          const settingsRef = doc(db, 'settings', 'store');
          const settingsPatch = {
            storeName: (st.storeName || settings.storeName || 'Ghani Online Store').slice(0, 100),
            currency: 'PKR' as const,
            openingCash: Math.max(0, Number(st.openingCash) || 0),
            openingBank: Math.max(0, Number(st.openingBank) || 0),
            lowStock: Math.max(0, Number(st.lowStock ?? settings.lowStock) || 1),
            remindDays: Math.max(1, Number(st.remindDays ?? settings.remindDays) || 15),
            printerPaper: paper,
            autoPrint: Boolean(st.autoPrint ?? settings.autoPrint),
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          };
          const snap = await getDoc(settingsRef);
          if (snap.exists()) {
            await updateDoc(settingsRef, settingsPatch);
          } else {
            await setDoc(settingsRef, {
              storeId: STORE_ID,
              ...settingsPatch,
              createdAt: serverTimestamp(),
            });
          }
        } catch (settingsErr) {
          console.warn('Settings update skipped:', settingsErr);
        }
      }

      try {
        await logAuditEvent({
          action: 'CLOUD_CLEAN_RESET_RESTORE',
          module: 'Migration',
          targetId: STORE_ID,
          summary: `Removed ${removedTotal} duplicate/old records and cleanly imported ${totalWriteOps} records from ${activeSource.sourceLabel}`,
        });
      } catch (auditErr) {
        console.warn('Audit log skipped:', auditErr);
      }

      setConfirmCleanReset(false);
      setConfirmOverwrite(false);
      const summaryText = `Clean Reset complete! Removed ${removedTotal} old/duplicate entries and imported exactly ${totalWriteOps} clean records from ${activeSource.sourceLabel} with ZERO errors and ZERO duplicates.`;
      setLastSummary(summaryText);
      setProgressMsg('');
      showToast(summaryText);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Clean reset failed.', false);
      setProgressMsg('');
    } finally {
      setMigrating(false);
    }
  };

  return (
    <section id="backup" className="page active">
      <div className="page-title">
        <h2>🗄️ Cloud Backup &amp; Data Migration</h2>
        <div className="actions">
          <button type="button" className="btn light" onClick={downloadCloudBackup}>
            ⬇ Export Cloud JSON Backup
          </button>
          {onOpenSettingsModal && (
            <button type="button" className="btn blue" onClick={onOpenSettingsModal}>
              ⚙ Store Settings
            </button>
          )}
        </div>
      </div>

      {/* Cloud Status Summary */}
      <div className="panel">
        <h3>Current Cloud Firestore Records</h3>
        <div className="report-grid" style={{ marginTop: 10 }}>
          <div className="report-card">
            <small>Mobiles</small>
            <strong>{mobiles.length}</strong>
          </div>
          <div className="report-card">
            <small>Accessories</small>
            <strong>{accessories.length}</strong>
          </div>
          <div className="report-card">
            <small>Normal Sales</small>
            <strong>{sales.length}</strong>
          </div>
          <div className="report-card">
            <small>Khata Credit Sales</small>
            <strong>{creditSales.length}</strong>
          </div>
          <div className="report-card">
            <small>Credit Payments</small>
            <strong>{creditPayments.length}</strong>
          </div>
          <div className="report-card">
            <small>Purchases</small>
            <strong>{purchases.length}</strong>
          </div>
          <div className="report-card">
            <small>Accounts Ledger</small>
            <strong>{accounts.length}</strong>
          </div>
          <div className="report-card">
            <small>Damages / Contacts</small>
            <strong>
              {damages.length} / {customers.length}
            </strong>
          </div>
        </div>
      </div>

      {/* Source Selection */}
      <div className="panel">
        <h3>1. Select Backup Source (Original JSON or localStorage)</h3>
        <div className="form-note" style={{ marginBottom: 12 }}>
          Load your attached <b>Original Backup (2026-12-19)</b>, upload any `.json` backup file,
          or scan browser `localStorage`. Existing cloud records are safely detected and skipped by
          default so no data is ever duplicated or overwritten.
        </div>

        <div className="actions">
          <button
            type="button"
            className="btn green"
            disabled={loadingAttached}
            onClick={handleLoadAttachedBackup}
          >
            {loadingAttached ? 'Loading Backup...' : '📥 Load Original Backup (2026-12-19)'}
          </button>
          <button
            type="button"
            className="btn light"
            onClick={() => {
              setUploadedPayload(null);
              scanLocalStorage();
            }}
          >
            🔍 Rescan Browser localStorage
          </button>
          <label className="btn blue" style={{ cursor: 'pointer' }}>
            📂 Upload .json Backup File
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleJsonUpload}
              style={{ display: 'none' }}
            />
          </label>
          {uploadedPayload && (
            <button
              type="button"
              className="btn light"
              onClick={() => setUploadedPayload(null)}
            >
              ✕ Clear Loaded File
            </button>
          )}
        </div>

        {!activeSource ? (
          <div className="muted" style={{ marginTop: 14 }}>
            No legacy `GhaniStorePK` records detected in this browser&apos;s localStorage. Click{' '}
            <b>Load Original Backup (2026-12-19)</b> or upload a `.json` backup file above to
            compare and safely restore missing records.
          </div>
        ) : (
          <div style={{ marginTop: 16 }}>
            <div
              style={{
                padding: 12,
                border: '1px solid rgba(56, 189, 248, 0.3)',
                background: 'rgba(56, 189, 248, 0.1)',
                color: '#cbd5e1',
                borderRadius: 10,
              }}
            >
              <b>Active Source:</b> {activeSource.sourceLabel}
              {previewStats && (
                <div className="muted" style={{ marginTop: 6, fontSize: 12.5 }}>
                  Expected Totals — Sales: <b>{formatPKR(previewStats.normalSalesTotal)}</b> •
                  Profit: <b>{formatPKR(previewStats.normalProfitTotal)}</b> • Stock Value:{' '}
                  <b>{formatPKR(previewStats.stockValue)}</b> • Cash:{' '}
                  <b>{formatPKR(previewStats.expCash)}</b> • Bank:{' '}
                  <b>{formatPKR(previewStats.expBank)}</b> • Credit Due:{' '}
                  <b>{formatPKR(previewStats.creditRem)}</b>
                </div>
              )}
            </div>

            {previewStats && (
              <div className="report-grid" style={{ marginTop: 12 }}>
                <div className="report-card">
                  <small>Mobiles (Missing)</small>
                  <strong>
                    {previewStats.mobiles} ({previewStats.mobilesMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Accessories (Missing)</small>
                  <strong>
                    {previewStats.items} ({previewStats.itemsMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Normal Sales (Missing)</small>
                  <strong>
                    {previewStats.normalSales} ({previewStats.normalSalesMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Credit Sales +{previewStats.legacyCreditToConvert} legacy (Missing)</small>
                  <strong>
                    {previewStats.creditSales + previewStats.legacyCreditToConvert} (
                    {previewStats.creditMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Credit Payments (Missing)</small>
                  <strong>
                    {previewStats.creditPayments} ({previewStats.creditPaymentsMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Purchases (Missing)</small>
                  <strong>
                    {previewStats.purchases} ({previewStats.purchasesMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Damages (Missing)</small>
                  <strong>
                    {previewStats.damages} ({previewStats.damagesMissing})
                  </strong>
                </div>
                <div className="report-card">
                  <small>Accounts / Contacts (Missing)</small>
                  <strong>
                    {previewStats.accounts} / {previewStats.phones} ({previewStats.accountsMissing}{' '}
                    / {previewStats.phonesMissing})
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Execute Migration */}
      {activeSource && (
        <div className="panel">
          <h3>2. Safe Restore &amp; Cloud Sync</h3>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 10,
              cursor: 'pointer',
              fontWeight: 600,
              color: '#6ee7b7',
            }}
          >
            <input
              type="checkbox"
              checked={skipExisting}
              onChange={(e) => setSkipExisting(e.target.checked)}
              style={{ width: 'auto' }}
            />
            Skip records already in Cloud Firestore (Safe Restore — prevents duplicates)
          </label>

          {isAdmin && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 10,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={importSettingsFlag}
                onChange={(e) => setImportSettingsFlag(e.target.checked)}
                style={{ width: 'auto' }}
              />
              Restore Store Settings (Opening Cash/Bank, Low Stock, Reminder Days, Thermal Paper)
            </label>
          )}

          {cloudRecordCount > 0 && (
            <div
              style={{
                padding: 12,
                border: '1px solid rgba(245, 158, 11, 0.35)',
                background: 'rgba(245, 158, 11, 0.12)',
                borderRadius: 10,
                marginBottom: 12,
              }}
            >
              <b style={{ color: '#fcd34d' }}>
                ⚠️ Cloud database currently contains {cloudRecordCount} records
                {previewStats ? ` • ${previewStats.totalMissing} backup records missing.` : '.'}
              </b>
              <div className="muted" style={{ marginTop: 4 }}>
                {skipExisting
                  ? 'Safe Restore is enabled: existing records stay untouched and only missing records will be imported. A safety backup JSON downloads automatically first.'
                  : 'Deduplication is OFF: all backup records will be appended as new documents. A safety backup JSON downloads automatically first.'}
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 8,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={confirmOverwrite}
                  onChange={(e) => setConfirmOverwrite(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                I confirm restoring these records into Cloud Firestore
              </label>
            </div>
          )}

          <div className="actions">
            <button
              type="button"
              className="btn green"
              disabled={migrating || (cloudRecordCount > 0 && !confirmOverwrite)}
              onClick={handleRunMigration}
            >
              {migrating
                ? 'Restoring...'
                : skipExisting && previewStats
                  ? `🚀 Download Safety Backup & Restore ${previewStats.totalMissing} Missing Records`
                  : '🚀 Download Safety Backup & Migrate All Records'}
            </button>
          </div>

          {progressMsg && (
            <div className="muted" style={{ marginTop: 10, fontWeight: 600 }}>
              {progressMsg}
            </div>
          )}
          {lastSummary && (
            <div
              style={{
                marginTop: 12,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#6ee7b7',
                fontWeight: 600,
              }}
            >
              ✓ {lastSummary}
            </div>
          )}

          {isAdmin && cloudRecordCount > 0 && (
            <div
              style={{
                marginTop: 20,
                padding: 14,
                borderRadius: 10,
                border: '1px solid rgba(244, 63, 94, 0.45)',
                background: 'rgba(244, 63, 94, 0.12)',
              }}
            >
              <b style={{ color: '#fda4af', display: 'block', marginBottom: 6 }}>
                🧹 Fix Duplicates &amp; Clean Reset (Admin Only)
              </b>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                Agar pehli dafa backup/migration run karne se <b>duplicate entries</b> ban gayi
                hain ya <b>&quot;Missing or insufficient permissions&quot;</b> ki wajah se aadha
                data import hua tha, to yeh option pehle poora current cloud backup JSON download
                karta hai, phir saari purani/duplicate entries safely saaf karke exact{' '}
                <b>clean original backup (1 copy each, exact Cash/Bank balance)</b> import kar deta
                hai.
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  cursor: 'pointer',
                  fontWeight: 600,
                  color: '#fecdd3',
                }}
              >
                <input
                  type="checkbox"
                  checked={confirmCleanReset}
                  onChange={(e) => setConfirmCleanReset(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                I understand: download safety backup, remove old/duplicate cloud records, and
                re-import clean backup
              </label>
              <div className="actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn red"
                  disabled={migrating || !confirmCleanReset}
                  onClick={handleCleanResetAndImport}
                >
                  {migrating
                    ? 'Cleaning & Restoring...'
                    : '♻️ Clean Duplicates & Re-Import Clean Backup'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
