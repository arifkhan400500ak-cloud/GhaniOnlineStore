import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { NavSectionId } from '../types/erp';
import {
  accountBalances,
  cleanPhone,
  formatPKR,
  lowStockList,
  openExternalUrl,
  outstandingTotals,
  overdueList,
  saleTs,
} from '../utils/calculations';

interface DashboardPageProps {
  onNavigate: (id: NavSectionId) => void;
}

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

    return {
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
      dashOutstanding: balances.filter((x) => x.receivableDue || x.payableDue).slice(0, 6),
    };
  }, [accounts, normalSales, purchases, accessories, mobiles]);

  const chartData = useMemo(() => {
    const days: { d: Date; s: number; p: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      days.push({ d, s: 0, p: 0 });
    }
    normalSales.forEach((x) => {
      const t = saleTs(x);
      if (!t) return;
      const k = new Date(t);
      k.setHours(0, 0, 0, 0);
      const r = days.find((y) => y.d.getTime() === k.getTime());
      if (r) {
        r.s += Number(x.amount) || 0;
        r.p += Number(x.profit) || 0;
      }
    });
    const mx = Math.max(1, ...days.map((y) => Math.max(y.s, y.p)));
    return { days, mx };
  }, [normalSales]);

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
      }).slice(0, 10),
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

  const H = 130;

  return (
    <section id="dash">
      <div className="page-title">
        <h2>Dashboard</h2>
        <span className="muted" id="dashDate">
          {dashDate}
        </span>
      </div>

      {/* 6 KPI Cards — 100% Identical to GHANISTOREPK.html */}
      <div className="cards">
        <div className="card">
          <div className="kpi">
            <div>
              <small>Total Sales</small>
              <strong id="dSales">{formatPKR(metrics.salesT)}</strong>
              <div className="sub">Revenue</div>
            </div>
            <div className="icon">💰</div>
          </div>
        </div>

        <div className="card">
          <div className="kpi">
            <div>
              <small>Gross Profit</small>
              <strong id="dProfit">{formatPKR(metrics.profit)}</strong>
              <div className="sub">Before expenses</div>
            </div>
            <div className="icon">📈</div>
          </div>
        </div>

        <div className="card">
          <div className="kpi">
            <div>
              <small>Stock Value</small>
              <strong id="dStock">{formatPKR(metrics.stockT)}</strong>
              <div className="sub">Good stock</div>
            </div>
            <div className="icon">📦</div>
          </div>
        </div>

        <div className="card">
          <div className="kpi">
            <div>
              <small>Receivable</small>
              <strong id="dReceivable">{formatPKR(metrics.receivable)}</strong>
              <div className="sub">Customers owe us</div>
            </div>
            <div className="icon">⬆️</div>
          </div>
        </div>

        <div className="card">
          <div className="kpi">
            <div>
              <small>Payable</small>
              <strong id="dPayable">{formatPKR(metrics.payable)}</strong>
              <div className="sub">We owe others</div>
            </div>
            <div className="icon">⬇️</div>
          </div>
        </div>

        <div className="card">
          <div className="kpi">
            <div>
              <small>Net Profit</small>
              <strong id="dNet">{formatPKR(metrics.net)}</strong>
              <div className="sub">After expenses</div>
            </div>
            <div className="icon">✓</div>
          </div>
        </div>
      </div>

      {/* Business Overview & Outstanding Summary */}
      <div className="dashboard-grid">
        <div className="panel">
          <h3>Business Overview</h3>
          <div className="report-grid" style={{ marginTop: 12 }}>
            <div className="report-card">
              <small>Purchases</small>
              <strong id="dPurchase">{formatPKR(metrics.purT)}</strong>
            </div>
            <div className="report-card">
              <small>Expenses</small>
              <strong id="dExpense">{formatPKR(metrics.exp)}</strong>
            </div>
            <div className="report-card">
              <small>Damaged Stock</small>
              <strong id="dDamage">{formatPKR(metrics.damT)}</strong>
            </div>
            <div className="report-card">
              <small>Outstanding</small>
              <strong id="dOutstanding">{formatPKR(metrics.outstanding)}</strong>
            </div>
          </div>
        </div>

        <div className="panel">
          <h3>Outstanding Summary</h3>
          <div id="dashOutstanding" className="mini-list" style={{ marginTop: 8 }}>
            {metrics.dashOutstanding.length === 0 ? (
              <div className="muted">No outstanding balances.</div>
            ) : (
              metrics.dashOutstanding.map((x) => (
                <div key={x.person} className="mini-row">
                  <span>{x.person}</span>
                  <b>
                    {x.receivableDue > 0 && (
                      <span className="pill green">Get {formatPKR(x.receivableDue)}</span>
                    )}{' '}
                    {x.payableDue > 0 && (
                      <span className="pill red">Pay {formatPKR(x.payableDue)}</span>
                    )}
                  </b>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Last 14 Days Chart & Top Selling Items */}
      <div className="dashboard-grid">
        <div className="panel">
          <h3>📊 Last 14 Days — Sales &amp; Profit</h3>
          <div id="dChart" style={{ marginTop: 10 }}>
            <svg viewBox="0 0 560 170" style={{ width: '100%', height: 'auto' }}>
              {chartData.days.map((y, i) => {
                const x = i * 40 + 6;
                const h1 = (y.s / chartData.mx) * H;
                const h2 = (Math.max(0, y.p) / chartData.mx) * H;
                return (
                  <g key={i}>
                    <rect
                      x={x}
                      y={H - h1 + 8}
                      width="14"
                      height={h1}
                      rx="2"
                      fill="var(--accent)"
                    >
                      <title>
                        {y.d.toLocaleDateString('en-PK')} Sales {formatPKR(y.s)}
                      </title>
                    </rect>
                    <rect
                      x={x + 16}
                      y={H - h2 + 8}
                      width="14"
                      height={h2}
                      rx="2"
                      fill="var(--green)"
                    >
                      <title>Profit {formatPKR(y.p)}</title>
                    </rect>
                    <text x={x + 15} y="158" fontSize="10" textAnchor="middle" fill="#64748b">
                      {y.d.getDate()}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="muted">
              <span style={{ color: 'var(--accent)' }}>■</span> Sales &nbsp;{' '}
              <span style={{ color: 'var(--green)' }}>■</span> Profit &nbsp; (max{' '}
              {formatPKR(chartData.mx)})
            </div>
          </div>
        </div>

        <div className="panel">
          <h3>🏆 Top Selling Items</h3>
          <div id="dTop" className="mini-list" style={{ marginTop: 8 }}>
            {topSelling.top.length === 0 ? (
              <div className="muted">No sales yet.</div>
            ) : (
              topSelling.top.map(([n, q]) => (
                <div key={n}>
                  <div className="mini-row" style={{ border: 0, padding: '3px 0' }}>
                    <span>{n}</span>
                    <b>{q}</b>
                  </div>
                  <div style={{ height: 6, borderRadius: 4, background: '#e2e8f0' }}>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 4,
                        width: `${(q / topSelling.maxQ) * 100}%`,
                        background: 'var(--accent2)',
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Credit Reminders & Low Stock */}
      <div className="dashboard-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="panel">
          <div className="ledger-head">
            <h3>⏰ Credit Reminders</h3>
            <span className="muted">
              No payment for (days):{' '}
              <input
                id="remDays"
                type="number"
                min="1"
                value={remDaysInput}
                onChange={(e) => handleRemindDaysChange(e.target.value)}
                style={{ width: 70, display: 'inline-block', padding: 5 }}
              />
            </span>
          </div>
          <div id="dRemind" className="mini-list" style={{ marginTop: 8 }}>
            {overdue.length === 0 ? (
              <div className="muted">No overdue credit 👍</div>
            ) : (
              overdue.map((o) => (
                <div key={o.g.key} className="mini-row">
                  <span>
                    <b>{o.g.name}</b>
                    <br />
                    <small className="muted">{o.days} days since last payment</small>
                  </span>
                  <span>
                    <b className="debit">{formatPKR(o.g.rem)}</b>{' '}
                    <button
                      type="button"
                      className="btn green"
                      style={{ padding: '5px 9px' }}
                      onClick={() => sendReminderWhatsApp(o.g.name, o.g.rem, o.g.key)}
                    >
                      WhatsApp
                    </button>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="panel">
          <div className="ledger-head">
            <h3>⚠️ Low Stock</h3>
            <span className="muted">
              Alert when stock ≤{' '}
              <input
                id="lowTh"
                type="number"
                min="0"
                value={lowThInput}
                onChange={(e) => handleLowStockChange(e.target.value)}
                style={{ width: 70, display: 'inline-block', padding: 5 }}
              />
            </span>
          </div>
          <div id="dLow" className="mini-list" style={{ marginTop: 8 }}>
            {lowStock.length === 0 ? (
              <div className="muted">All stock levels are fine 👍</div>
            ) : (
              lowStock.map((x, idx) => (
                <div key={`${x.kind}-${x.name}-${idx}`} className="mini-row">
                  <span>
                    {x.kind === 'Mobile' ? '📱' : '🎧'} {x.name}
                  </span>
                  <span className={`pill ${x.qty === 0 ? 'red' : 'amber'}`}>
                    {x.qty === 0 ? 'Out of stock' : `${x.qty} left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="panel">
        <h3>Quick Actions</h3>
        <div className="actions" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn"
            onClick={() =>
              can('inventory')
                ? onNavigate('inventory')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            + Add Stock
          </button>
          <button
            type="button"
            className="btn green"
            onClick={() =>
              can('sales') ? onNavigate('sales') : showToast('Permission restricted by Admin.', false)
            }
          >
            + New Sale
          </button>
          <button
            type="button"
            className="btn blue"
            onClick={() =>
              can('purchases')
                ? onNavigate('purchases')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            + Purchase
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              can('receivables')
                ? onNavigate('receivables')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            + Receivable
          </button>
          <button
            type="button"
            className="btn light"
            onClick={() =>
              can('accounts')
                ? onNavigate('accounts')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            + Payable
          </button>
          <button
            type="button"
            className="btn red"
            onClick={() =>
              can('damage')
                ? onNavigate('damage')
                : showToast('Permission restricted by Admin.', false)
            }
          >
            + Damage
          </button>
        </div>
      </div>

      {/* WhatsApp Phone Prompt Modal (no window.prompt) */}
      {waPromptCustomer && (
        <div className="modal open" onClick={() => setWaPromptCustomer(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>📲 WhatsApp Reminder</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setWaPromptCustomer(null)}
              >
                ×
              </button>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              Customer <b>{waPromptCustomer.name}</b> owes{' '}
              <b>{formatPKR(waPromptCustomer.rem)}</b>. Enter WhatsApp number (e.g. 03001234567) or
              leave empty to pick contact in WhatsApp:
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
