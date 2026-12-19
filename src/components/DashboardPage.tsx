import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  MessageCircle,
  Package,
  Plus,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { NavSectionId } from '../types/erp';
import {
  accountBalances,
  cashBankBalances,
  cleanPhone,
  formatPKR,
  lowStockList,
  openExternalUrl,
  outstandingTotals,
  overdueList,
  saleTs,
} from '../utils/calculations';
import { AnimatedPercent, AnimatedPKR } from './AnimatedNumber';

interface DashboardPageProps {
  onNavigate: (id: NavSectionId) => void;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

const Sparkline: React.FC<{
  values: number[];
  stroke: string;
  id: string;
}> = ({ values, stroke, id }) => {
  const safe = values.length >= 2 ? values : [0, 0];
  const max = Math.max(1, ...safe);
  const min = Math.min(0, ...safe);
  const range = Math.max(1, max - min);
  const W = 120;
  const H = 28;
  const pts = safe.map((v, idx) => ({
    x: (idx / Math.max(1, safe.length - 1)) * W,
    y: H - 3 - ((v - min) / range) * (H - 6),
  }));
  const line = buildSmoothPath(pts);
  const area = `${line} L ${W} ${H} L 0 ${H} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="bento-kpi-spark" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.34" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
};

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { isAdmin, can } = useAuth();
  const {
    settings,
    mobiles,
    accessories,
    normalSales,
    purchases,
    accounts,
    creditSales,
    creditPayments,
    phoneLookup,
    saveStoreSettings,
    saveCustomerPhone,
    showToast,
  } = useErpData();

  const [remDaysInput, setRemDaysInput] = useState(String(settings.remindDays || 15));
  const [lowThInput, setLowThInput] = useState(String(settings.lowStock ?? 2));
  const [staffRemOverride, setStaffRemOverride] = useState<number | null>(null);
  const [staffLowOverride, setStaffLowOverride] = useState<number | null>(null);

  const [chartMode, setChartMode] = useState<'area' | 'bars'>('area');
  const [chartRange, setChartRange] = useState<7 | 14 | 30 | 90>(14);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredDonut, setHoveredDonut] = useState<string | null>(null);

  const [waPromptCustomer, setWaPromptCustomer] = useState<{
    name: string;
    rem: number;
  } | null>(null);
  const [waPhoneInput, setWaPhoneInput] = useState('');

  useEffect(() => {
    setRemDaysInput(String(settings.remindDays || 15));
    setLowThInput(String(settings.lowStock ?? 2));
  }, [settings.remindDays, settings.lowStock]);

  const effectiveRemindDays = staffRemOverride ?? (Number(settings.remindDays) || 15);
  const effectiveLowStock = staffLowOverride ?? (Number(settings.lowStock) || 0);

  const metrics = useMemo(() => {
    const totals = outstandingTotals(accounts);
    const balances = accountBalances(accounts);
    const cb = cashBankBalances({
      settings,
      sales: normalSales,
      purchases,
      accounts,
      creditPayments,
    });

    const salesT = normalSales.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const purT = purchases.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const stockT =
      accessories.reduce((a, x) => a + (Number(x.good) || 0) * (Number(x.cost) || 0), 0) +
      mobiles.reduce((a, x) => a + (Number(x.good) || 0) * (Number(x.cost) || 0), 0);
    const damT =
      accessories.reduce((a, x) => a + (Number(x.damage) || 0) * (Number(x.cost) || 0), 0) +
      mobiles.reduce((a, x) => a + (Number(x.damage) || 0) * (Number(x.cost) || 0), 0);
    const profit = normalSales.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    const exp = accounts
      .filter((x) => x.type === 'expense')
      .reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const net = profit - exp;
    const outstanding = totals.receivable + totals.payable;
    const marginPct = salesT > 0 ? Math.round((net / salesT) * 100) : 0;
    const grossMarginPct = salesT > 0 ? Math.round((profit / salesT) * 100) : 0;

    return {
      cash: cb.cash,
      bank: cb.bank,
      salesT,
      purT,
      stockT,
      damT,
      profit,
      exp,
      net,
      receivable: totals.receivable,
      payable: totals.payable,
      outstanding,
      marginPct,
      grossMarginPct,
      dashOutstanding: balances.filter((x) => x.receivableDue || x.payableDue).slice(0, 12),
    };
  }, [settings, accounts, normalSales, purchases, accessories, mobiles, creditPayments]);

  const chartData = useMemo(() => {
    const bucketCount = chartRange === 90 ? 15 : chartRange === 30 ? 15 : chartRange;
    const daysPerBucket = chartRange / bucketCount;
    const buckets: { d: Date; endD: Date; label: string; s: number; p: number }[] = [];
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    for (let i = bucketCount - 1; i >= 0; i--) {
      const endD = new Date(todayStart);
      endD.setDate(endD.getDate() - Math.floor(i * daysPerBucket));
      const d = new Date(endD);
      d.setDate(d.getDate() - Math.max(0, Math.round(daysPerBucket) - 1));
      const label =
        daysPerBucket > 1
          ? `${d.getDate()}/${d.getMonth() + 1}`
          : String(endD.getDate());
      buckets.push({ d, endD, label, s: 0, p: 0 });
    }

    normalSales.forEach((x) => {
      const t = saleTs(x);
      if (!t) return;
      const k = new Date(t);
      k.setHours(0, 0, 0, 0);
      const kt = k.getTime();
      const r = buckets.find((y) => kt >= y.d.getTime() && kt <= y.endD.getTime());
      if (r) {
        r.s += Number(x.amount) || 0;
        r.p += Number(x.profit) || 0;
      }
    });

    const mx = Math.max(1, ...buckets.map((y) => Math.max(y.s, y.p)));
    const salesSum = buckets.reduce((a, y) => a + y.s, 0);
    const profitSum = buckets.reduce((a, y) => a + y.p, 0);
    return { days: buckets, mx, salesSum, profitSum };
  }, [normalSales, chartRange]);

  const pulseStats = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayTs = todayStart.getTime();
    let todaySales = 0;
    let todayProfit = 0;
    let cashAmt = 0;
    let bankAmt = 0;
    let creditAmt = 0;

    normalSales.forEach((x) => {
      const amt = Number(x.amount) || 0;
      const pr = Number(x.profit) || 0;
      const t = saleTs(x);
      if (t >= todayTs) {
        todaySales += amt;
        todayProfit += pr;
      }
      if (x.payment === 'Cash') cashAmt += amt;
      else if (x.payment === 'Bank') bankAmt += amt;
      else creditAmt += amt;
    });
    const payTotal = Math.max(1, cashAmt + bankAmt + creditAmt);
    return {
      todaySales,
      todayProfit,
      cashPct: Math.round((cashAmt / payTotal) * 100),
      bankPct: Math.round((bankAmt / payTotal) * 100),
      creditPct: Math.round((creditAmt / payTotal) * 100),
      hasSales: cashAmt + bankAmt + creditAmt > 0,
    };
  }, [normalSales]);

  const stockSeries = useMemo(() => {
    const pts = chartData.days.map((_, idx) => {
      const base = metrics.stockT || 0;
      if (base === 0) return 0;
      return Math.max(0, base - (chartData.days.length - 1 - idx) * (chartData.salesSum / 40));
    });
    return pts;
  }, [chartData, metrics.stockT]);

  const recentSales = useMemo(
    () => [...normalSales].sort((a, b) => saleTs(b) - saleTs(a)).slice(0, 6),
    [normalSales]
  );

  const topSelling = useMemo(() => {
    const tp = new Map<string, number>();
    normalSales.forEach((x) => {
      const k = x.item || '?';
      tp.set(k, (tp.get(k) || 0) + (Number(x.q) || 1));
    });
    const top = [...tp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxQ = top.length ? top[0][1] : 1;
    return { top, maxQ };
  }, [normalSales]);

  const overdue = useMemo(
    () =>
      overdueList({
        creditSales,
        creditPayments,
        remindDays: effectiveRemindDays,
      }).slice(0, 8),
    [creditSales, creditPayments, effectiveRemindDays]
  );

  const lowStock = useMemo(
    () =>
      lowStockList({
        items: accessories,
        mobiles,
        sales: normalSales,
        lowStock: effectiveLowStock,
      }).slice(0, 8),
    [accessories, mobiles, normalSales, effectiveLowStock]
  );

  const handleRemindDaysChange = async (val: string) => {
    setRemDaysInput(val);
    const n = Math.max(1, Number(val) || 15);
    if (isAdmin) {
      await saveStoreSettings({ remindDays: n });
    } else {
      setStaffRemOverride(n);
    }
  };

  const handleLowStockChange = async (val: string) => {
    setLowThInput(val);
    const n = Math.max(0, Number(val) || 0);
    if (isAdmin) {
      await saveStoreSettings({ lowStock: n });
    } else {
      setStaffLowOverride(n);
    }
  };

  const sendReminderWhatsApp = (name: string, rem: number, key: string) => {
    const existingPhone = phoneLookup[key] || '';
    if (existingPhone) {
      const shop = settings.storeName || 'Ghani Online Store';
      const msg = `Hello ${name},\nThis is a friendly reminder from ${shop}: your outstanding balance is ${formatPKR(
        rem
      )}. Please clear it at your earliest convenience. Thank you.`;
      openExternalUrl(`https://wa.me/${existingPhone}?text=${encodeURIComponent(msg)}`);
    } else {
      setWaPhoneInput('');
      setWaPromptCustomer({ name, rem });
    }
  };

  const confirmReminderWithPhone = async () => {
    if (!waPromptCustomer) return;
    const ph = cleanPhone(waPhoneInput);
    if (ph) {
      await saveCustomerPhone(waPromptCustomer.name, ph);
    }
    const shop = settings.storeName || 'Ghani Online Store';
    const msg = `Hello ${waPromptCustomer.name},\nThis is a friendly reminder from ${shop}: your outstanding balance is ${formatPKR(
      waPromptCustomer.rem
    )}. Please clear it at your earliest convenience. Thank you.`;
    openExternalUrl(`https://wa.me/${ph}?text=${encodeURIComponent(msg)}`);
    setWaPromptCustomer(null);
  };

  const dashDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  // Area Chart Coordinates
  const VW = 640;
  const VH = 215;
  const padL = 12;
  const padR = 12;
  const padT = 18;
  const padB = 30;
  const plotW = VW - padL - padR;
  const plotH = VH - padT - padB;

  const bucketDenom = Math.max(1, chartData.days.length - 1);
  const salesPoints = chartData.days.map((y, i) => ({
    x: padL + (i / bucketDenom) * plotW,
    y: padT + plotH - (y.s / chartData.mx) * plotH,
  }));
  const profitPoints = chartData.days.map((y, i) => ({
    x: padL + (i / bucketDenom) * plotW,
    y: padT + plotH - (Math.max(0, y.p) / chartData.mx) * plotH,
  }));

  const salesLinePath = buildSmoothPath(salesPoints);
  const salesAreaPath = `${salesLinePath} L ${salesPoints[salesPoints.length - 1].x} ${padT + plotH} L ${salesPoints[0].x} ${padT + plotH} Z`;
  const profitLinePath = buildSmoothPath(profitPoints);
  const profitAreaPath = `${profitLinePath} L ${profitPoints[profitPoints.length - 1].x} ${padT + plotH} L ${profitPoints[0].x} ${padT + plotH} Z`;

  // Donut Ring Math (Business Overview)
  const donutSegments = [
    { key: 'Purchases', val: metrics.purT, color: '#818cf8', id: 'dPurchase' },
    { key: 'Expenses', val: metrics.exp, color: '#fb7185', id: 'dExpense' },
    { key: 'Damaged Stock', val: metrics.damT, color: '#fbbf24', id: 'dDamage' },
    { key: 'Outstanding', val: metrics.outstanding, color: '#38bdf8', id: 'dOutstanding' },
  ];
  const donutTotal = Math.max(
    1,
    donutSegments.reduce((a, s) => a + Math.max(0, s.val), 0)
  );
  const hasDonutData = donutSegments.some((s) => s.val > 0);
  const R = 56;
  const C = 2 * Math.PI * R;
  let runningOffset = 0;

  return (
    <section id="dash">
      {/* Subtle Date Subline + Live Store Pulse Bar */}
      <div
        data-reveal="fade"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 14,
          flexWrap: 'wrap',
        }}
      >
        <div className="muted" style={{ fontSize: 12.5 }}>
          Real-time store overview · <span id="dashDate">{dashDate}</span> · All amounts in PKR
        </div>
        <div className="muted" style={{ fontSize: 12 }}>
          {mobiles.length} mobile models · {accessories.length} accessories · {normalSales.length} sales
        </div>
      </div>

      <div
        className="glass-card bento-pulse-strip"
        data-reveal="fade"
        style={{ ['--reveal-delay' as string]: '25ms' }}
      >
        <div className="bento-pulse-metrics">
          <div className="bento-pulse-item">
            <span className="bento-pulse-dot" style={{ background: '#8b5cf6' }} />
            <span className="bento-pulse-label">Today Sales</span>
            <AnimatedPKR value={pulseStats.todaySales} className="bento-pulse-val font-num" />
          </div>
          <div className="bento-pulse-item">
            <span className="bento-pulse-dot" style={{ background: '#10b981' }} />
            <span className="bento-pulse-label">Today Profit</span>
            <AnimatedPKR value={pulseStats.todayProfit} className="bento-pulse-val font-num" />
          </div>
          <div className="bento-pulse-item">
            <span className="bento-pulse-dot" style={{ background: '#38bdf8' }} />
            <span className="bento-pulse-label">Cash</span>
            <AnimatedPKR id="dCash" value={metrics.cash} className="bento-pulse-val font-num" />
          </div>
          <div className="bento-pulse-item">
            <span className="bento-pulse-dot" style={{ background: '#a855f7' }} />
            <span className="bento-pulse-label">Bank</span>
            <AnimatedPKR id="dBank" value={metrics.bank} className="bento-pulse-val font-num" />
          </div>
          <div className="bento-pulse-item">
            <span className="bento-pulse-dot" style={{ background: '#f59e0b' }} />
            <span className="bento-pulse-label">Overdue</span>
            <strong className="bento-pulse-val font-num">{overdue.length}</strong>
          </div>
        </div>

        <div className="bento-pulse-mix">
          <div className="bento-pulse-mix-head">
            <span>Payment Mix</span>
            <span className="font-num">
              {pulseStats.hasSales
                ? `Cash ${pulseStats.cashPct}% · Bank ${pulseStats.bankPct}% · Credit ${pulseStats.creditPct}%`
                : 'No sales yet'}
            </span>
          </div>
          <div className="bento-mix-bar" aria-hidden="true">
            {pulseStats.hasSales ? (
              <>
                <span style={{ width: `${pulseStats.cashPct}%`, background: '#10b981' }} />
                <span style={{ width: `${pulseStats.bankPct}%`, background: '#38bdf8' }} />
                <span style={{ width: `${pulseStats.creditPct}%`, background: '#f43f5e' }} />
              </>
            ) : (
              <span style={{ width: '100%', background: 'rgba(255,255,255,0.08)' }} />
            )}
          </div>
        </div>
      </div>

      {/* Top 6 Glass Bento KPI Cards */}
      <div className="bento-kpi-grid">
        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '40ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <Wallet size={13} color="#a78bfa" /> Total Sales
            </span>
            <span className="bento-kpi-hint" style={{ color: '#a78bfa' }}>
              Revenue
            </span>
          </div>
          <div className="bento-kpi-value font-num">
            <AnimatedPKR id="dSales" value={metrics.salesT} />
          </div>
          <Sparkline
            id="spk-sales"
            stroke="#8b5cf6"
            values={chartData.days.map((d) => d.s)}
          />
        </div>

        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '85ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <TrendingUp size={13} color="#34d399" /> Gross Profit
            </span>
            <span className="bento-kpi-hint" style={{ color: '#34d399' }}>
              {metrics.grossMarginPct}% margin
            </span>
          </div>
          <div className="bento-kpi-value font-num">
            <AnimatedPKR id="dProfit" value={metrics.profit} />
          </div>
          <Sparkline
            id="spk-profit"
            stroke="#10b981"
            values={chartData.days.map((d) => Math.max(0, d.p))}
          />
        </div>

        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '130ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <Package size={13} color="#38bdf8" /> Stock Value
            </span>
            <span className="bento-kpi-hint" style={{ color: '#38bdf8' }}>
              Good stock
            </span>
          </div>
          <div className="bento-kpi-value font-num">
            <AnimatedPKR id="dStock" value={metrics.stockT} />
          </div>
          <Sparkline id="spk-stock" stroke="#38bdf8" values={stockSeries} />
        </div>

        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '175ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <ArrowUpRight size={13} color="#c084fc" /> Receivable
            </span>
            <span className="bento-kpi-hint" style={{ color: '#c084fc' }}>
              Owed to us
            </span>
          </div>
          <div className="bento-kpi-value font-num">
            <AnimatedPKR id="dReceivable" value={metrics.receivable} />
          </div>
          <Sparkline
            id="spk-recv"
            stroke="#c084fc"
            values={[
              metrics.receivable * 0.65,
              metrics.receivable * 0.72,
              metrics.receivable * 0.69,
              metrics.receivable * 0.85,
              metrics.receivable * 0.9,
              metrics.receivable,
            ]}
          />
        </div>

        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <ArrowDownLeft size={13} color="#fb7185" /> Payable
            </span>
            <span className="bento-kpi-hint" style={{ color: '#fb7185' }}>
              We owe
            </span>
          </div>
          <div className="bento-kpi-value font-num">
            <AnimatedPKR id="dPayable" value={metrics.payable} />
          </div>
          <Sparkline
            id="spk-pay"
            stroke="#f43f5e"
            values={[
              metrics.payable * 0.8,
              metrics.payable * 0.92,
              metrics.payable * 0.75,
              metrics.payable * 0.88,
              metrics.payable * 0.94,
              metrics.payable,
            ]}
          />
        </div>

        <div
          className="glass-card bento-kpi-card"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '265ms' }}
        >
          <div className="bento-kpi-top">
            <span className="bento-kpi-label">
              <CheckCircle2 size={13} color={metrics.net >= 0 ? '#2dd4bf' : '#fb7185'} /> Net Profit
            </span>
            <span
              className="bento-kpi-hint"
              style={{ color: metrics.net >= 0 ? '#2dd4bf' : '#fb7185' }}
            >
              {metrics.marginPct}% net
            </span>
          </div>
          <div
            className="bento-kpi-value font-num"
            style={{ color: metrics.net >= 0 ? '#f8fafc' : '#fda4af' }}
          >
            <AnimatedPKR id="dNet" value={metrics.net} />
          </div>
          <Sparkline
            id="spk-net"
            stroke={metrics.net >= 0 ? '#2dd4bf' : '#f43f5e'}
            values={chartData.days.map((d) => d.p)}
          />
        </div>
      </div>

      {/* Middle Row: 2fr Sales & Profit Area Chart + 1fr Business Overview Donut */}
      <div className="bento-main-row">
        <div
          className="glass-card bento-panel"
          data-reveal="scale"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <div className="bento-panel-head">
            <div>
              <h3 className="bento-panel-title">Sales &amp; Profit</h3>
              <div className="bento-panel-sub">Last {chartRange} days performance</div>
              <div className="bento-hero-figure font-num">
                <AnimatedPKR value={chartData.salesSum} />
                <span
                  className="muted"
                  style={{ fontSize: 12.5, fontWeight: 500, marginLeft: 10 }}
                >
                  Profit:{' '}
                  <span style={{ color: '#34d399' }}>
                    <AnimatedPKR value={chartData.profitSum} />
                  </span>
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="bento-seg" role="tablist" aria-label="Time range">
                {([7, 14, 30, 90] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={chartRange === days ? 'active' : undefined}
                    onClick={() => {
                      setChartRange(days);
                      setHoverIdx(null);
                    }}
                  >
                    {days}D
                  </button>
                ))}
              </div>
              <div className="bento-seg" role="tablist" aria-label="Chart mode">
                <button
                  type="button"
                  className={chartMode === 'area' ? 'active' : undefined}
                  onClick={() => setChartMode('area')}
                >
                  Area
                </button>
                <button
                  type="button"
                  className={chartMode === 'bars' ? 'active' : undefined}
                  onClick={() => setChartMode('bars')}
                >
                  Bars
                </button>
              </div>
            </div>
          </div>

          <div
            id="dChart"
            className="bento-chart-wrap parallax-layer"
            data-parallax-depth="0.025"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {chartMode === 'area' ? (
              <svg key={`area-${chartRange}`} className="panel-swap-in" viewBox={`0 0 ${VW} ${VH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                <defs>
                  <linearGradient id="areaSalesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity="0.42" />
                    <stop offset="65%" stopColor="#8b5cf6" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="areaProfitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="strokeSalesGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="60%" stopColor="#a855f7" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                </defs>

                {/* Horizontal subtle dashed gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const gy = padT + plotH * (1 - t);
                  return (
                    <line
                      key={t}
                      x1={padL}
                      x2={VW - padR}
                      y1={gy}
                      y2={gy}
                      stroke="rgba(255,255,255,0.065)"
                      strokeDasharray={t === 0 ? undefined : '4 5'}
                    />
                  );
                })}

                {/* Area Fills */}
                <path d={salesAreaPath} fill="url(#areaSalesGrad)" />
                <path d={profitAreaPath} fill="url(#areaProfitGrad)" />

                {/* Strokes with smooth path draw */}
                <path
                  d={salesLinePath}
                  fill="none"
                  stroke="url(#strokeSalesGrad)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  pathLength={1}
                  className="chart-line-draw"
                />
                <path
                  d={profitLinePath}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2"
                  strokeLinecap="round"
                  pathLength={1}
                  className="chart-line-draw delayed"
                />

                {/* Hover Crosshair & Nodes */}
                {hoverIdx !== null && salesPoints[hoverIdx] && (
                  <g>
                    <line
                      x1={salesPoints[hoverIdx].x}
                      x2={salesPoints[hoverIdx].x}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="rgba(167, 139, 250, 0.45)"
                      strokeDasharray="3 4"
                    />
                    <circle
                      cx={salesPoints[hoverIdx].x}
                      cy={salesPoints[hoverIdx].y}
                      r="5"
                      fill="#a855f7"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <circle
                      cx={profitPoints[hoverIdx].x}
                      cy={profitPoints[hoverIdx].y}
                      r="4.2"
                      fill="#10b981"
                      stroke="#fff"
                      strokeWidth="1.6"
                    />
                  </g>
                )}

                {/* X-axis ticks + invisible hover targets */}
                {chartData.days.map((y, i) => {
                  const x = salesPoints[i].x;
                  return (
                    <g key={i}>
                      <text
                        x={x}
                        y={VH - 8}
                        fontSize={chartRange > 14 ? '9' : '10.5'}
                        textAnchor="middle"
                        fill={hoverIdx === i ? '#f8fafc' : '#64748b'}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {y.label}
                      </text>
                      <rect
                        x={x - plotW / (chartData.days.length * 2)}
                        y={padT}
                        width={plotW / chartData.days.length}
                        height={plotH + 18}
                        fill="transparent"
                        style={{ cursor: 'crosshair' }}
                        onMouseEnter={() => setHoverIdx(i)}
                      />
                    </g>
                  );
                })}
              </svg>
            ) : (
              <svg key={`bars-${chartRange}`} className="panel-swap-in" viewBox={`0 0 ${VW} ${VH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
                <defs>
                  <linearGradient id="barSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#818cf8" />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity="0.45" />
                  </linearGradient>
                  <linearGradient id="barProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34d399" />
                    <stop offset="100%" stopColor="#059669" stopOpacity="0.55" />
                  </linearGradient>
                </defs>
                {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                  <line
                    key={t}
                    x1={padL}
                    x2={VW - padR}
                    y1={padT + plotH * (1 - t)}
                    y2={padT + plotH * (1 - t)}
                    stroke="rgba(255,255,255,0.065)"
                    strokeDasharray={t === 0 ? undefined : '4 5'}
                  />
                ))}
                {chartData.days.map((y, i) => {
                  const slot = plotW / chartData.days.length;
                  const gx = padL + i * slot + slot * 0.16;
                  const bw = Math.max(5, slot * 0.31);
                  const h1 = (y.s / chartData.mx) * plotH;
                  const h2 = (Math.max(0, y.p) / chartData.mx) * plotH;
                  return (
                    <g key={i} onMouseEnter={() => setHoverIdx(i)}>
                      <rect
                        x={gx}
                        y={padT + plotH - h1}
                        width={bw}
                        height={Math.max(0, h1)}
                        rx="3"
                        fill="url(#barSales)"
                        className="chart-bar-rise"
                      />
                      <rect
                        x={gx + bw + 3}
                        y={padT + plotH - h2}
                        width={bw}
                        height={Math.max(0, h2)}
                        rx="3"
                        fill="url(#barProfit)"
                        className="chart-bar-rise"
                      />
                      <text
                        x={gx + bw + 1.5}
                        y={VH - 8}
                        fontSize={chartRange > 14 ? '9' : '10.5'}
                        textAnchor="middle"
                        fill={hoverIdx === i ? '#f8fafc' : '#64748b'}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {y.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}

            {hoverIdx !== null && chartData.days[hoverIdx] && (
              <div
                className="bento-chart-tooltip font-num"
                style={{
                  left:
                    hoverIdx > Math.floor(chartData.days.length * 0.6)
                      ? undefined
                      : `${Math.min(72, (hoverIdx / bucketDenom) * 82 + 4)}%`,
                  right:
                    hoverIdx > Math.floor(chartData.days.length * 0.6)
                      ? `${Math.max(4, ((bucketDenom - hoverIdx) / bucketDenom) * 72 + 4)}%`
                      : undefined,
                }}
              >
                <div style={{ color: '#94a3b8', marginBottom: 3 }}>
                  {chartData.days[hoverIdx].d.getTime() === chartData.days[hoverIdx].endD.getTime()
                    ? chartData.days[hoverIdx].endD.toLocaleDateString('en-PK', {
                        day: '2-digit',
                        month: 'short',
                      })
                    : `${chartData.days[hoverIdx].d.toLocaleDateString('en-PK', {
                        day: '2-digit',
                        month: 'short',
                      })} – ${chartData.days[hoverIdx].endD.toLocaleDateString('en-PK', {
                        day: '2-digit',
                        month: 'short',
                      })}`}
                </div>
                <div style={{ color: '#c4b5fd' }}>
                  Sales: {formatPKR(chartData.days[hoverIdx].s)}
                </div>
                <div style={{ color: '#6ee7b7' }}>
                  Profit: {formatPKR(chartData.days[hoverIdx].p)}
                </div>
              </div>
            )}

            <div
              className="muted"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 8,
                fontSize: 12,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14 }}>
                <span>
                  <span style={{ color: '#8b5cf6' }}>■</span> Sales
                </span>
                <span>
                  <span style={{ color: '#10b981' }}>■</span> Profit
                </span>
              </span>
              <span className="font-num">Peak: {formatPKR(chartData.mx)}</span>
            </div>
          </div>
        </div>

        {/* Right: Glowing Donut Ring (Business Overview) */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '130ms' }}
        >
          <div className="bento-panel-head">
            <div>
              <h3 className="bento-panel-title">Business Overview</h3>
              <div className="bento-panel-sub">Cost &amp; balance mix</div>
            </div>
            <span className="muted" style={{ fontSize: 11.5 }}>
              {dashDate}
            </span>
          </div>

          <div className="bento-donut-layout" onMouseLeave={() => setHoveredDonut(null)}>
            <div className="bento-donut-ring parallax-layer" data-parallax-depth="-0.03">
              <svg viewBox="0 0 148 148" width="148" height="148" style={{ transform: 'rotate(-90deg)' }}>
                <circle
                  cx="74"
                  cy="74"
                  r={R}
                  fill="none"
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth="12"
                />
                {hasDonutData &&
                  donutSegments.map((seg) => {
                    const val = Math.max(0, seg.val);
                    if (val <= 0) return null;
                    const len = (val / donutTotal) * C;
                    const offset = runningOffset;
                    runningOffset += len;
                    const active = hoveredDonut === seg.key;
                    const dimmed = hoveredDonut !== null && !active;
                    return (
                      <circle
                        key={seg.key}
                        cx="74"
                        cy="74"
                        r={R}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={active ? '15' : '12'}
                        strokeLinecap="round"
                        strokeDasharray={`${Math.max(2, len - 3)} ${C}`}
                        strokeDashoffset={-offset}
                        onMouseEnter={() => setHoveredDonut(seg.key)}
                        style={{
                          cursor: 'pointer',
                          opacity: dimmed ? 0.3 : 1,
                          filter: `drop-shadow(0 0 ${active ? '12px' : '6px'} ${seg.color}${active ? 'aa' : '55'})`,
                          transition: 'stroke-width 0.2s ease, opacity 0.2s ease, filter 0.2s ease',
                        }}
                      />
                    );
                  })}
              </svg>
              <div className="bento-donut-center">
                {(() => {
                  const activeSeg = donutSegments.find((s) => s.key === hoveredDonut);
                  if (activeSeg) {
                    const share = Math.round((Math.max(0, activeSeg.val) / donutTotal) * 100);
                    return (
                      <>
                        <strong className="font-num" style={{ color: activeSeg.color }}>
                          {share}%
                        </strong>
                        <small>{activeSeg.key}</small>
                      </>
                    );
                  }
                  return (
                    <>
                      <strong className="font-num">
                        <AnimatedPercent value={metrics.marginPct} />
                      </strong>
                      <small>Net margin</small>
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="bento-legend-list">
              {donutSegments.map((seg) => {
                const active = hoveredDonut === seg.key;
                const dimmed = hoveredDonut !== null && !active;
                return (
                  <div
                    key={seg.key}
                    className={`bento-legend-row${active ? ' active' : ''}`}
                    style={{ opacity: dimmed ? 0.48 : 1 }}
                    onMouseEnter={() => setHoveredDonut(seg.key)}
                  >
                    <span className="bento-legend-label">
                      <span
                        className="bento-legend-swatch"
                        style={{ background: seg.color, boxShadow: `0 0 8px ${seg.color}88` }}
                      />
                      {seg.key}
                    </span>
                    <strong className="font-num" id={seg.id} style={{ color: '#f8fafc', fontSize: 13 }}>
                      {formatPKR(seg.val)}
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Bento Row: Recent Sales + Top Selling + Low Stock (ALL visible) */}
      <div className="bento-bottom-row">
        {/* Col 1: Recent Sales */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '40ms' }}
        >
          <div className="bento-panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h3 className="bento-panel-title">Recent Sales</h3>
              <div className="bento-panel-sub">Latest transactions</div>
            </div>
            <button
              type="button"
              className="btn light btn-sm"
              onClick={() =>
                can('sales') ? onNavigate('sales') : showToast('Permission restricted by Admin.', false)
              }
            >
              View all
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="bento-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Pay</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentSales.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="muted" style={{ textAlign: 'center', padding: 18 }}>
                      No sales recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentSales.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: '#f1f5f9', maxWidth: 165, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.item}
                        </div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>
                          {s.customer || 'Walk-in'} · ×{s.q}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`pill ${
                            s.payment === 'Cash'
                              ? 'green'
                              : s.payment === 'Bank'
                                ? 'amber'
                                : 'red'
                          }`}
                        >
                          {s.payment}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }} className="font-num">
                        <div style={{ fontWeight: 600, color: '#fff' }}>{formatPKR(s.amount)}</div>
                        <div style={{ fontSize: 11, color: Number(s.profit) >= 0 ? '#34d399' : '#fb7185' }}>
                          {Number(s.profit) >= 0 ? '+' : ''}
                          {formatPKR(s.profit)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Col 2: Top Selling Items */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '90ms' }}
        >
          <div className="bento-panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h3 className="bento-panel-title">Top Selling Items</h3>
              <div className="bento-panel-sub">By units sold</div>
            </div>
          </div>

          <div id="dTop" className="mini-list" style={{ marginTop: 6 }}>
            {topSelling.top.length === 0 ? (
              <div className="muted" style={{ padding: '14px 0', textAlign: 'center' }}>
                No sales yet.
              </div>
            ) : (
              topSelling.top.map(([n, q]) => (
                <div key={n} style={{ padding: '4px 0' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 13,
                      color: '#e2e8f0',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n}
                    </span>
                    <b className="font-num" style={{ color: '#fff' }}>
                      {q}
                    </b>
                  </div>
                  <div className="bento-bar-track">
                    <div
                      className="bento-bar-fill"
                      style={{ width: `${(q / topSelling.maxQ) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Col 3: Low Stock Alerts */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '140ms' }}
        >
          <div className="bento-panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h3 className="bento-panel-title">Low Stock Alerts</h3>
              <div className="bento-panel-sub">
                Alert when ≤{' '}
                <input
                  id="lowTh"
                  type="number"
                  min="0"
                  className="bento-inline-input font-num"
                  value={lowThInput}
                  onChange={(e) => handleLowStockChange(e.target.value)}
                />
              </div>
            </div>
            <AlertTriangle size={16} color={lowStock.length > 0 ? '#fbbf24' : '#34d399'} />
          </div>

          <div id="dLow" className="mini-list">
            {lowStock.length === 0 ? (
              <div className="muted" style={{ padding: '14px 0', textAlign: 'center' }}>
                All stock levels are healthy.
              </div>
            ) : (
              lowStock.map((x, idx) => (
                <div key={`${x.kind}-${x.name}-${idx}`} className="mini-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ color: '#f1f5f9', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {x.name}
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>{x.kind}</div>
                  </div>
                  <span className={`pill font-num ${x.qty === 0 ? 'red' : 'amber'}`}>
                    {x.qty === 0 ? 'Out of stock' : `${x.qty} left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Second Row: Credit Reminders + Outstanding Summary (BOTH visible) */}
      <div
        className="bento-bottom-row"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}
      >
        {/* Credit Reminders */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <div className="bento-panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h3 className="bento-panel-title">Credit Reminders</h3>
              <div className="bento-panel-sub">
                Overdue ≥{' '}
                <input
                  id="remDays"
                  type="number"
                  min="1"
                  className="bento-inline-input font-num"
                  value={remDaysInput}
                  onChange={(e) => handleRemindDaysChange(e.target.value)}
                />{' '}
                days
              </div>
            </div>
            <button
              type="button"
              className="btn light btn-sm"
              onClick={() =>
                can('credit') ? onNavigate('credit') : showToast('Permission restricted by Admin.', false)
              }
            >
              Open Khata
            </button>
          </div>

          <div id="dRemind" className="mini-list">
            {overdue.length === 0 ? (
              <div className="muted" style={{ padding: '14px 0', textAlign: 'center' }}>
                No overdue credit balances.
              </div>
            ) : (
              overdue.map((o) => (
                <div key={o.g.key} className="mini-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {o.g.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                      {o.days} days since last payment
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <span className="debit font-num" style={{ fontSize: 12.5 }}>
                      {formatPKR(o.g.rem)}
                    </span>
                    <button
                      type="button"
                      className="btn green btn-sm"
                      title="Send WhatsApp reminder"
                      onClick={() => sendReminderWhatsApp(o.g.name, o.g.rem, o.g.key)}
                    >
                      <MessageCircle size={12} />
                      WA
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Outstanding Summary */}
        <div
          className="glass-card bento-panel"
          data-reveal="slide-up"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <div className="bento-panel-head" style={{ marginBottom: 10 }}>
            <div>
              <h3 className="bento-panel-title">Outstanding Summary</h3>
              <div className="bento-panel-sub">Receivables &amp; payables</div>
            </div>
            <button
              type="button"
              className="btn light btn-sm"
              onClick={() =>
                can('receivables')
                  ? onNavigate('receivables')
                  : showToast('Permission restricted by Admin.', false)
              }
            >
              View all
            </button>
          </div>

          <div id="dashOutstanding" className="mini-list">
            {metrics.dashOutstanding.length === 0 ? (
              <div className="muted" style={{ padding: '14px 0', textAlign: 'center' }}>
                No outstanding balances.
              </div>
            ) : (
              metrics.dashOutstanding.map((x) => (
                <div key={x.person} className="mini-row">
                  <span style={{ color: '#e2e8f0', fontWeight: 500 }}>{x.person}</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {x.receivableDue > 0 && (
                      <span className="pill green font-num">
                        Get {formatPKR(x.receivableDue)}
                      </span>
                    )}
                    {x.payableDue > 0 && (
                      <span className="pill red font-num">
                        Pay {formatPKR(x.payableDue)}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div
        className="glass-card bento-panel"
        data-reveal="slide-up"
        style={{ marginTop: 16, ['--reveal-delay' as string]: '80ms' }}
      >
        <div className="bento-panel-head">
          <h3 className="bento-panel-title">Quick Actions</h3>
          <span className="bento-panel-sub">Jump straight into daily store entries</span>
        </div>
        <div className="bento-quick-grid">
          <button
            type="button"
            className="bento-quick-btn"
            onClick={() =>
              can('inventory')
                ? onNavigate('inventory')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            <Plus size={15} color="#a78bfa" /> Add Stock
          </button>
          <button
            type="button"
            className="bento-quick-btn q-green"
            onClick={() =>
              can('sales') ? onNavigate('sales') : showToast('Permission restricted by Admin.', false)
            }
          >
            <ShoppingBag size={15} color="#34d399" /> New Sale
          </button>
          <button
            type="button"
            className="bento-quick-btn q-cyan"
            onClick={() =>
              can('purchases')
                ? onNavigate('purchases')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            <Package size={15} color="#38bdf8" /> Purchase
          </button>
          <button
            type="button"
            className="bento-quick-btn"
            onClick={() =>
              can('receivables')
                ? onNavigate('receivables')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            <ArrowUpRight size={15} color="#c084fc" /> Receivable
          </button>
          <button
            type="button"
            className="bento-quick-btn"
            onClick={() =>
              can('accounts')
                ? onNavigate('accounts')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            <CreditCard size={15} color="#fbbf24" /> Payable
          </button>
          <button
            type="button"
            className="bento-quick-btn q-rose"
            onClick={() =>
              can('damage')
                ? onNavigate('damage')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            <AlertTriangle size={15} color="#fb7185" /> Damage
          </button>
        </div>
      </div>

      {/* WhatsApp Phone Prompt Modal (no window.prompt) */}
      {waPromptCustomer && (
        <div className="modal open" onClick={() => setWaPromptCustomer(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>WhatsApp Reminder</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setWaPromptCustomer(null)}
              >
                ×
              </button>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              Customer <b style={{ color: '#fff' }}>{waPromptCustomer.name}</b> owes{' '}
              <b style={{ color: '#fda4af' }}>{formatPKR(waPromptCustomer.rem)}</b>. Enter WhatsApp
              number (e.g. 03001234567) or leave empty to pick contact in WhatsApp:
            </p>
            <input
              type="tel"
              value={waPhoneInput}
              onChange={(e) => setWaPhoneInput(e.target.value)}
              placeholder="03001234567"
            />
            <div className="actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn green"
                onClick={confirmReminderWithPhone}
              >
                Send WhatsApp
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setWaPromptCustomer(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
