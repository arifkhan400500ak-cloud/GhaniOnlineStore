import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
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
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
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

  const previewStats = useMemo(() => {
    if (!activeSource) return null;
    const legacyCreditSalesCount = activeSource.sales.filter(
      (s) => String(s.payment || '').toLowerCase() === 'credit'
    ).length;
    const normalSalesCount = activeSource.sales.length - legacyCreditSalesCount;
    return {
      mobiles: activeSource.mobiles.length,
      items: activeSource.items.length,
      normalSales: normalSalesCount,
      legacyCreditToConvert: legacyCreditSalesCount,
      creditSales: activeSource.creditSales.length,
      creditPayments: activeSource.creditPayments.length,
      purchases: activeSource.purchases.length,
      damages: activeSource.damages.length,
      accounts: activeSource.accounts.length,
      claims: activeSource.claims.length,
      phones: Object.keys(activeSource.phones).length,
    };
  }, [activeSource]);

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
        isUpdate?: boolean;
      }
      const ops: WriteOp[] = [];

      // Map mobiles
      setProgressMsg('Preparing Mobiles & Accessories...');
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
        ops.push({ col: 'mobiles', id: newId, data });
      });

      // Map accessories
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
        ops.push({ col: 'accessories', id: newId, data });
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

          ops.push({ col: 'sales', id: newId, data });
        });

      // Convert legacy Credit sales into `creditSales`
      legacyCreditSales.forEach((s) => {
        const oldId = String(s.id ?? '');
        if (oldId && existingCreditSourceSaleIds.has(oldId)) return;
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
        ops.push({ col: 'creditSales', id: newId, data });
      });

      // Map existing creditSales
      const creditSaleLookup = new Map<string, { total: number; totalProfit: number; item: string; customer: string }>();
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
        ops.push({ col: 'creditSales', id: newId, data });
      });

      // Map creditPayments (only those with valid amount > 0 & remapped saleId)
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
        ops.push({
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
        ops.push({ col: 'purchases', id: newId, data });
      });

      // Map damages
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
        ops.push({ col: 'damages', id: generateDocId('dmg'), data });
      });

      // Map accounts (skip suppressed duplicate credit-sale receivables and <= 0 rows)
      activeSource.accounts.forEach((a) => {
        const oldId = String(a.id ?? '');
        if (a.type === 'receivable' && oldId && suppressedAccountIds.has(oldId)) return;
        const amount = Number(a.amount) || 0;
        if (amount <= 0) return;
        const typeStr = String(a.type || 'expense') as AccountEntryType;
        if (!VALID_ACCOUNT_TYPES.has(typeStr)) return;
        const methodRaw = String(a.method || '');
        const method =
          methodRaw === 'Bank' ? 'Bank' : methodRaw === 'None' ? 'None' : 'Cash';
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
        ops.push({ col: 'accounts', id: newId, data });
      });

      // Map warranty claims
      activeSource.claims.forEach((c) => {
        const mappedSale = saleIdMap.get(String(c.saleId ?? '')) || String(c.saleId || '');
        const issue = String(c.issue || '').trim().slice(0, 300);
        if (!mappedSale || !issue) return;
        const dateStr = String(c.date || nowFormatted()).slice(0, 60);
        const tsVal = Math.max(0, saleTs({ ts: Number(c.ts), date: dateStr }) || Date.now());
        ops.push({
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
        if (!norm || norm === 'walk-in customer' || existingNormPhones.has(norm)) return;
        const cleaned = cleanPhone(ph);
        if (cleaned.length < 6) return;
        existingNormPhones.add(norm);
        ops.push({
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

      // Optionally update settings (Admin only)
      if (isAdmin && importSettingsFlag && activeSource.settings) {
        const st = activeSource.settings;
        const paper =
          st.printerPaper === '80' || st.printerPaper === 'A4' ? st.printerPaper : '58';
        ops.push({
          col: 'settings',
          id: 'store',
          isUpdate: true,
          data: {
            storeName: (st.storeName || settings.storeName || 'Ghani Online Store').slice(0, 100),
            currency: 'PKR',
            openingCash: Math.max(0, Number(st.openingCash) || 0),
            openingBank: Math.max(0, Number(st.openingBank) || 0),
            lowStock: Math.max(0, Number(st.lowStock ?? settings.lowStock) || 2),
            remindDays: Math.max(1, Number(st.remindDays ?? settings.remindDays) || 15),
            printerPaper: paper,
            autoPrint: Boolean(st.autoPrint ?? settings.autoPrint),
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          },
        });
      }

      // Commit in batches of 350
      const CHUNK = 350;
      for (let i = 0; i < ops.length; i += CHUNK) {
        const chunk = ops.slice(i, i + CHUNK);
        setProgressMsg(
          `Uploading batch ${Math.floor(i / CHUNK) + 1} of ${Math.max(1, Math.ceil(ops.length / CHUNK))} (${Math.min(i + chunk.length, ops.length)}/${ops.length} records)...`
        );
        const batch = writeBatch(db);
        chunk.forEach((op) => {
          const ref = doc(db, op.col, op.id);
          if (op.isUpdate) batch.update(ref, op.data);
          else batch.set(ref, op.data);
        });
        await batch.commit();
      }

      await logAuditEvent({
        action: 'CLOUD_MIGRATION_COMPLETED',
        module: 'Migration',
        targetId: STORE_ID,
        summary: `Migrated ${ops.length} records from ${activeSource.sourceLabel}`,
      });

      const summaryText = `Successfully migrated ${ops.length} records from ${activeSource.sourceLabel} into Cloud Firestore.`;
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
            <small>Purchases</small>
            <strong>{purchases.length}</strong>
          </div>
          <div className="report-card">
            <small>Accounts Ledger</small>
            <strong>{accounts.length}</strong>
          </div>
          <div className="report-card">
            <small>Damages</small>
            <strong>{damages.length}</strong>
          </div>
          <div className="report-card">
            <small>Warranty Claims</small>
            <strong>{claims.length}</strong>
          </div>
        </div>
      </div>

      {/* Source Selection */}
      <div className="panel">
        <h3>1. Select Legacy Source (localStorage or JSON Backup)</h3>
        <div className="form-note" style={{ marginBottom: 12 }}>
          Import your existing <b>GHANISTOREPK.html</b> browser storage (`GhaniStorePK_v4`) or any
          `.json` backup exported from the original app. All IDs, stock links, supplier payables, and
          legacy Credit sales are preserved and converted safely into Cloud Firestore.
        </div>

        <div className="actions">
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
              ✕ Clear Uploaded File
            </button>
          )}
        </div>

        {!activeSource ? (
          <div className="muted" style={{ marginTop: 14 }}>
            No legacy `GhaniStorePK` records detected in this browser&apos;s localStorage. Upload a
            `.json` backup file above to migrate your store records.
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
              <b>Active Migration Source:</b> {activeSource.sourceLabel}
              {activeSource.settings?.storeName ? (
                <span className="muted" style={{ marginLeft: 10 }}>
                  Store: {activeSource.settings.storeName} • Opening Cash{' '}
                  {formatPKR(activeSource.settings.openingCash || 0)} • Opening Bank{' '}
                  {formatPKR(activeSource.settings.openingBank || 0)}
                </span>
              ) : null}
            </div>

            {previewStats && (
              <div className="report-grid" style={{ marginTop: 12 }}>
                <div className="report-card">
                  <small>Mobiles</small>
                  <strong>{previewStats.mobiles}</strong>
                </div>
                <div className="report-card">
                  <small>Accessories</small>
                  <strong>{previewStats.items}</strong>
                </div>
                <div className="report-card">
                  <small>Normal Sales</small>
                  <strong>{previewStats.normalSales}</strong>
                </div>
                <div className="report-card">
                  <small>Credit Sales (+{previewStats.legacyCreditToConvert} legacy)</small>
                  <strong>{previewStats.creditSales + previewStats.legacyCreditToConvert}</strong>
                </div>
                <div className="report-card">
                  <small>Credit Payments</small>
                  <strong>{previewStats.creditPayments}</strong>
                </div>
                <div className="report-card">
                  <small>Purchases</small>
                  <strong>{previewStats.purchases}</strong>
                </div>
                <div className="report-card">
                  <small>Damages</small>
                  <strong>{previewStats.damages}</strong>
                </div>
                <div className="report-card">
                  <small>Accounts / Contacts</small>
                  <strong>
                    {previewStats.accounts} / {previewStats.phones}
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
          <h3>2. Execute Cloud Migration</h3>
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
              Import Store Settings (Store Name, Opening Cash/Bank, Low Stock, Reminder Days, Thermal Paper)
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
                ⚠️ Cloud database already contains {cloudRecordCount} records.
              </b>
              <div className="muted" style={{ marginTop: 4 }}>
                Running migration again will append records as new Cloud Firestore documents alongside
                existing data. A safety backup JSON will automatically download first.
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
                I confirm importing these records into Cloud Firestore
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
              {migrating ? 'Migrating...' : '🚀 Download Safety Backup & Migrate to Cloud'}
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
        </div>
      )}
    </section>
  );
};
