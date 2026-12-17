import type {
  AccessoryItem,
  AccountEntry,
  CreditPayment,
  CreditSale,
  MobileDevice,
  PurchaseRecord,
  SaleRecord,
  StoreSettings,
} from '../types/erp';

export const DAY_MS = 86400000;

export function formatPKR(n: number | string | null | undefined): string {
  const num = Number(n || 0);
  return 'Rs. ' + (Number.isFinite(num) ? num : 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
}

export function nowFormatted(): string {
  return new Date().toLocaleString('en-PK');
}

export function normalizeName(s: string | null | undefined): string {
  return String(s || '').trim().toLowerCase();
}

export function cleanPhone(v: string | null | undefined): string {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '92' + d.slice(1);
  return d;
}

export function openExternalUrl(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function isValidImei(imei: string): boolean {
  if (!imei.trim()) return true;
  return /^\d{4,15}$/.test(imei.trim());
}

export function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateIdempotencyKey(prefix = 'tx'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function posClean(v: unknown): string {
  return String(v ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, '')
    .trim();
}

export function posKey(v: unknown): string {
  const t = posClean(v).toLowerCase();
  return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t;
}

export function ledgerDateKey(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const raw = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(.*))?$/);
    if (m) {
      const day = String(m[1]).padStart(2, '0');
      const month = String(m[2]).padStart(2, '0');
      return `${m[3]}-${month}-${day}`;
    }
  }
  const d = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayKey(): string {
  return ledgerDateKey(new Date());
}

export function pDate(v: unknown): Date | null {
  const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}

export function saleTs(x: { ts?: number; date?: string }): number {
  return x.ts || (pDate(x.date) ? pDate(x.date)!.getTime() : 0);
}

export function cashBankBalances(params: {
  settings: Pick<StoreSettings, 'openingCash' | 'openingBank'>;
  sales: SaleRecord[];
  purchases: PurchaseRecord[];
  accounts: AccountEntry[];
  creditPayments: CreditPayment[];
}): { cash: number; bank: number } {
  let cash = Number(params.settings.openingCash) || 0;
  let bank = Number(params.settings.openingBank) || 0;

  for (const x of params.sales) {
    if (x.payment === 'Cash') cash += Number(x.amount) || 0;
    if (x.payment === 'Bank') bank += Number(x.amount) || 0;
  }

  for (const x of params.purchases) {
    if (x.payment === 'Cash') cash -= Number(x.amount) || 0;
    if (x.payment === 'Bank') bank -= Number(x.amount) || 0;
  }

  for (const x of params.accounts) {
    const a = Number(x.amount) || 0;
    if (x.type === 'cashIn' || x.type === 'investment') cash += a;
    if (x.type === 'receive') {
      if (x.method === 'Bank') bank += a;
      else cash += a;
    }
    if (x.type === 'receivable') {
      if (x.method === 'Bank') bank -= a;
      else if (x.method === 'Cash') cash -= a;
    }
    if (x.type === 'cashOut' || x.type === 'pay' || x.type === 'expense') cash -= a;
    if (x.type === 'bankIn') bank += a;
    if (x.type === 'bankOut') bank -= a;
    if (x.type === 'transferCashBank') {
      cash -= a;
      bank += a;
    }
    if (x.type === 'transferBankCash') {
      bank -= a;
      cash += a;
    }
  }

  for (const x of params.creditPayments) {
    if (x.method === 'Cash') cash += Number(x.amount) || 0;
    if (x.method === 'Bank') bank += Number(x.amount) || 0;
  }

  return { cash, bank };
}

export function accountBalances(accounts: AccountEntry[]) {
  const map: Record<
    string,
    { receivable: number; payable: number; received: number; paid: number }
  > = {};

  for (const a of accounts) {
    const p = (a.person || '').trim();
    if (!p) continue;
    if (!map[p]) map[p] = { receivable: 0, payable: 0, received: 0, paid: 0 };
    if (a.type === 'receivable') map[p].receivable += Number(a.amount) || 0;
    if (a.type === 'payable') map[p].payable += Number(a.amount) || 0;
    if (a.type === 'receive') map[p].received += Number(a.amount) || 0;
    if (a.type === 'pay') map[p].paid += Number(a.amount) || 0;
  }

  return Object.entries(map).map(([person, x]) => ({
    person,
    ...x,
    receivableDue: Math.max(0, x.receivable - x.received),
    payableDue: Math.max(0, x.payable - x.paid),
  }));
}

export function outstandingTotals(accounts: AccountEntry[]) {
  return accountBalances(accounts).reduce(
    (acc, x) => {
      acc.receivable += x.receivableDue;
      acc.payable += x.payableDue;
      return acc;
    },
    { receivable: 0, payable: 0 }
  );
}

export function calculateCreditPaymentShare(
  sale: Pick<CreditSale, 'total' | 'totalProfit'>,
  amount: number
) {
  const total = Number(sale.total) || 0;
  const totalProfit = Number(sale.totalProfit) || 0;
  const ratio = total > 0 ? amount / total : 0;
  const profitShare = totalProfit * ratio;
  const profitRecognized = profitShare > 0 ? profitShare : 0;
  const lossRecognized = totalProfit < 0 ? Math.abs(totalProfit) * ratio : 0;
  return { profitRecognized, lossRecognized };
}

export function calculateCreditTotals(sales: CreditSale[]) {
  return {
    total: sales.reduce((a, x) => a + (Number(x.total) || 0), 0),
    paid: sales.reduce((a, x) => a + (Number(x.paid) || 0), 0),
    remaining: sales.reduce(
      (a, x) => a + Math.max(0, (Number(x.total) || 0) - (Number(x.paid) || 0)),
      0
    ),
    profit: sales.reduce((a, x) => a + (Number(x.recognizedProfit) || 0), 0),
    loss: sales.reduce((a, x) => a + (Number(x.recognizedLoss) || 0), 0),
    profitRemaining: sales.reduce(
      (a, x) => a + Math.max(0, (Number(x.totalProfit) || 0) - (Number(x.recognizedProfit) || 0)),
      0
    ),
  };
}

export interface KhataGroup {
  key: string;
  name: string;
  sales: CreditSale[];
  total: number;
  paid: number;
  rem: number;
  last: string;
  st: 'clear' | 'part' | 'none';
}

export function khataStatus(total: number, paid: number): 'clear' | 'part' | 'none' {
  const r = (Number(total) || 0) - (Number(paid) || 0);
  return r <= 0.005 ? 'clear' : (Number(paid) || 0) > 0 ? 'part' : 'none';
}

export function khataGroups(creditSales: CreditSale[]): KhataGroup[] {
  const m = new Map<string, KhataGroup>();
  creditSales.forEach((s) => {
    const k = normalizeName(s.customer) || 'unknown';
    if (!m.has(k)) {
      m.set(k, {
        key: k,
        name: (s.customer || 'Unknown').trim() || 'Unknown',
        sales: [],
        total: 0,
        paid: 0,
        rem: 0,
        last: '',
        st: 'none',
      });
    }
    const g = m.get(k)!;
    g.sales.push(s);
    g.total += Number(s.total) || 0;
    g.paid += Number(s.paid) || 0;
  });
  m.forEach((g) => {
    g.rem = Math.max(0, g.total - g.paid);
    g.last = g.sales[g.sales.length - 1]?.date || '';
    g.st = khataStatus(g.total, g.paid);
  });
  return [...m.values()].sort((a, b) => b.rem - a.rem || a.name.localeCompare(b.name));
}

export function lowStockList(params: {
  items: AccessoryItem[];
  mobiles: MobileDevice[];
  sales: SaleRecord[];
  lowStock: number;
}) {
  const th = Number(params.lowStock) || 0;
  const out: { name: string; qty: number; kind: 'Accessory' | 'Mobile' }[] = [];
  params.items.forEach((i) => {
    if ((Number(i.good) || 0) <= th) {
      out.push({ name: i.name || 'Item', qty: Number(i.good) || 0, kind: 'Accessory' });
    }
  });
  const g = new Map<string, { name: string; qty: number; ids: string[] }>();
  params.mobiles.forEach((m) => {
    const k = m.name + (m.storage ? ' ' + m.storage : '');
    if (!g.has(k)) g.set(k, { name: k, qty: 0, ids: [] });
    const o = g.get(k)!;
    o.qty += Number(m.good) || 0;
    o.ids.push(String(m.id));
    if (m.legacyId) o.ids.push(String(m.legacyId));
  });
  g.forEach((o) => {
    if (
      o.qty <= th &&
      params.sales.some((x) => x.mobileId != null && o.ids.includes(String(x.mobileId)))
    ) {
      out.push({ name: o.name, qty: o.qty, kind: 'Mobile' });
    }
  });
  return out.sort((a, b) => a.qty - b.qty);
}

export function overdueList(params: {
  creditSales: CreditSale[];
  creditPayments: CreditPayment[];
  remindDays: number;
}) {
  const lim = Number(params.remindDays) || 15;
  const t = Date.now();
  const paymentsBySale = new Map<string, CreditPayment[]>();
  params.creditPayments.forEach((p) => {
    const arr = paymentsBySale.get(p.saleId) || [];
    arr.push(p);
    paymentsBySale.set(p.saleId, arr);
  });

  return khataGroups(params.creditSales)
    .filter((g) => g.rem > 0.005)
    .map((g) => {
      let last = 0;
      g.sales.forEach((x) => {
        const d = x.ts || (pDate(x.date) ? pDate(x.date)!.getTime() : 0);
        if (d > last) last = d;
        (paymentsBySale.get(x.id) || []).forEach((p) => {
          const q = p.ts || (pDate(p.date) ? pDate(p.date)!.getTime() : 0);
          if (q > last) last = q;
        });
      });
      return { g, days: last ? Math.floor((t - last) / DAY_MS) : 0 };
    })
    .filter((x) => x.days >= lim)
    .sort((a, b) => b.g.rem - a.g.rem);
}

export function warrantyLabel(d: number): string {
  return (
    ({
      7: '7 days',
      15: '15 days',
      30: '1 month',
      90: '3 months',
      180: '6 months',
      365: '1 year',
    } as Record<number, string>)[d] || `${d} days`
  );
}

export function buildWhatsAppPurchaseMessage(list: SaleRecord[], storeName: string): string {
  const shop = storeName || 'Ghani Online Store';
  const f = list[0];
  if (!f) return '';
  const cust = f.customer && f.customer !== 'Walk-in Customer' ? f.customer : 'Customer';
  let total = 0;
  const lines = list.map((x, i) => {
    total += Number(x.amount) || 0;
    let l = `${i + 1}. ${x.item}${x.imei ? ` (IMEI: ${x.imei})` : ''} x${x.q} - ${formatPKR(x.amount)}`;
    if (Number(x.wDays) > 0) {
      l += `\n   Warranty: ${warrantyLabel(Number(x.wDays))}, valid until ${new Date(
        saleTs(x) + x.wDays * DAY_MS
      ).toLocaleDateString('en-PK')}`;
    } else {
      l += '\n   Warranty: none';
    }
    return l;
  });
  return (
    `Hello ${cust},\nThank you for your purchase from ${shop}!\n\n` +
    `Date: ${f.date}\n${lines.join('\n')}\n\n` +
    `Total: ${formatPKR(total)}\n` +
    `Payment: ${f.payment === 'Credit' ? 'Credit (balance due)' : f.payment}\n\n` +
    `Please keep this message as proof of purchase and warranty. For any warranty claim, bring the device and quote the IMEI.\n\n` +
    `${shop}\nShop No. 39/40, MZ Mobile Market, Metroville SITE, Karachi\nContact: 03432012981`
  );
}

export function buildKhataStatementText(g: KhataGroup, storeName: string): string {
  const store = storeName || 'Ghani Online Store';
  let t = `*${store}*\n📒 Account Statement: *${g.name}*\n📅 ${new Date().toLocaleDateString('en-PK')}\n\n`;
  g.sales.forEach((x, i) => {
    const total = Number(x.total) || 0;
    const paid = Number(x.paid) || 0;
    const rem = Math.max(0, total - paid);
    const unitRate = Number.isFinite(Number(x.price)) ? Number(x.price) : total / (Number(x.q) || 1);
    t +=
      `${i + 1}) ${x.item}${x.imei ? ` (IMEI ${x.imei})` : ''}\n` +
      `   ${Number(x.q) || 1} × ${formatPKR(unitRate)} = ${formatPKR(total)}\n` +
      `   Paid: ${formatPKR(paid)} | Balance: ${rem > 0.005 ? formatPKR(rem) : 'Cleared ✔'}\n`;
  });
  t += `\nTotal taken: ${formatPKR(g.total)}\nTotal paid: ${formatPKR(g.paid)}\n*Balance due: ${formatPKR(g.rem)}*`;
  return t;
}
