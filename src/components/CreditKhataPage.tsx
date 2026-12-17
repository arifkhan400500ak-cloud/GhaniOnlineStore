import React, { useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { CreditPayment, CreditSale } from '../types/erp';
import {
  buildKhataStatementText,
  calculateCreditTotals,
  formatPKR,
  generateIdempotencyKey,
  khataGroups,
  khataStatus,
  normalizeName,
  openExternalUrl,
} from '../utils/calculations';
import {
  buildPrintableReportHtml,
  escapeHtml,
  exportToExcel,
  exportToPdf,
} from '../utils/exportHelpers';
import { PrintPreviewModal } from './ReceiptModal';

export const CreditKhataPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    settings,
    mobiles,
    accessories,
    creditSales,
    creditPayments,
    addCreditSale,
    applyCreditPayments,
    deleteCreditSale,
    deleteCreditPayment,
    showToast,
  } = useErpData();

  const [khSearch, setKhSearch] = useState('');
  const [khFilter, setKhFilter] = useState<'all' | 'due' | 'clear'>('all');
  const [activeKhataKey, setActiveKhataKey] = useState<string | null>(null);
  const [histOpenIds, setHistOpenIds] = useState<Set<string>>(() => new Set());

  // Payment sheet inside Khata overlay
  const [paySheetTarget, setPaySheetTarget] = useState<string | null>(null); // 'ALL' or sale.id
  const [sheetAmt, setSheetAmt] = useState('');
  const [sheetMethod, setSheetMethod] = useState<'Cash' | 'Bank'>('Cash');
  const [sheetNote, setSheetNote] = useState('');
  const [sheetSubmitting, setSheetSubmitting] = useState(false);

  // New Credit Sale form
  const [creditType, setCreditType] = useState<'Mobile' | 'Accessory'>('Mobile');
  const [creditMobileId, setCreditMobileId] = useState('');
  const [creditItemId, setCreditItemId] = useState('');
  const [creditQty, setCreditQty] = useState('1');
  const [creditPrice, setCreditPrice] = useState('');
  const [creditCustomer, setCreditCustomer] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [saleSubmitting, setSaleSubmitting] = useState(false);

  // Receive Credit Payment form (FIFO)
  const [payCustomer, setPayCustomer] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'Bank'>('Cash');
  const [payNote, setPayNote] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Delete modals & Print preview
  const [deletingSale, setDeletingSale] = useState<CreditSale | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<CreditPayment | null>(null);
  const [printModal, setPrintModal] = useState<{
    title: string;
    html: string;
    onPdf?: () => void;
    onExcel?: () => void;
  } | null>(null);

  const creditFormCustomerRef = useRef<HTMLInputElement | null>(null);
  const idempotencyRef = useRef<string>(generateIdempotencyKey('cpay'));

  const totals = useMemo(() => calculateCreditTotals(creditSales), [creditSales]);
  const allGroups = useMemo(() => khataGroups(creditSales), [creditSales]);

  const paymentsBySale = useMemo(() => {
    const map = new Map<string, CreditPayment[]>();
    creditPayments.forEach((p) => {
      const list = map.get(p.saleId) || [];
      list.push(p);
      map.set(p.saleId, list);
    });
    return map;
  }, [creditPayments]);

  const filteredGroups = useMemo(() => {
    const q = normalizeName(khSearch);
    let gs = allGroups;
    if (q) {
      gs = gs.filter(
        (g) =>
          normalizeName(g.name).includes(q) ||
          g.sales.some(
            (s) => normalizeName(s.item).includes(q) || normalizeName(s.imei).includes(q)
          )
      );
    }
    if (khFilter === 'due') gs = gs.filter((g) => g.rem > 0.005);
    if (khFilter === 'clear') gs = gs.filter((g) => g.rem <= 0.005);
    return gs;
  }, [allGroups, khSearch, khFilter]);

  const activeGroup = useMemo(
    () => (activeKhataKey ? allGroups.find((x) => x.key === activeKhataKey) || null : null),
    [allGroups, activeKhataKey]
  );

  const pendingCustomers = useMemo(() => {
    const map = new Map<string, number>();
    creditSales.forEach((c) => {
      const due = Math.max(0, (Number(c.total) || 0) - (Number(c.paid) || 0));
      if (due > 0.005) {
        map.set(c.customer, (map.get(c.customer) || 0) + due);
      }
    });
    return [...map.entries()];
  }, [creditSales]);

  const handleCreditTypeChange = (next: 'Mobile' | 'Accessory') => {
    setCreditType(next);
    setCreditQty(next === 'Mobile' ? '1' : '');
    setCreditPrice('');
  };

  const handleAddCreditSale = async () => {
    const cleanCust = creditCustomer.trim();
    const qNum = creditType === 'Mobile' ? 1 : Number(creditQty);
    const priceNum = Number(creditPrice);
    const targetId = creditType === 'Mobile' ? creditMobileId : creditItemId;

    if (!cleanCust) return showToast('Customer name is required.', false);
    if (!Number.isFinite(qNum) || qNum <= 0) return showToast('Enter a valid quantity.', false);
    if (creditType === 'Mobile' && qNum !== 1) {
      return showToast('Mobile credit quantity must be 1 for IMEI tracking.', false);
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return showToast('Enter a valid credit sale price.', false);
    }
    if (!targetId) {
      return showToast(`Please select a ${creditType.toLowerCase()}.`, false);
    }

    setSaleSubmitting(true);
    try {
      await addCreditSale({
        type: creditType,
        targetId,
        q: qNum,
        price: priceNum,
        customer: cleanCust,
        note: creditNote,
      });
      setCreditCustomer('');
      setCreditNote('');
      setCreditPrice('');
      setCreditMobileId('');
      setCreditItemId('');
      showToast('Credit sale recorded successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Credit sale could not be recorded.', false);
    } finally {
      setSaleSubmitting(false);
    }
  };

  const handleReceiveCreditPayment = async () => {
    const amt = Number(payAmount);
    if (!payCustomer) return showToast('Please select a customer.', false);
    if (!Number.isFinite(amt) || amt <= 0) return showToast('Enter a valid payment amount.', false);

    const targets = creditSales.filter(
      (x) =>
        x.customer === payCustomer &&
        Math.max(0, (Number(x.total) || 0) - (Number(x.paid) || 0)) > 0.005
    );
    const totalDue = targets.reduce(
      (a, x) => a + Math.max(0, (Number(x.total) || 0) - (Number(x.paid) || 0)),
      0
    );
    if (!targets.length) return showToast('No pending balance for this customer.', false);
    if (amt > totalDue + 0.000001) {
      return showToast(`Payment cannot be greater than total due: ${formatPKR(totalDue)}`, false);
    }
    if (paySubmitting) return;

    setPaySubmitting(true);
    try {
      const { totalProfitRecognized } = await applyCreditPayments({
        targets,
        amount: amt,
        method: payMethod,
        note: payNote,
        idempotencyKey: idempotencyRef.current,
      });
      idempotencyRef.current = generateIdempotencyKey('cpay');
      setPayAmount('');
      setPayNote('');
      showToast(
        `Payment received. Applied to oldest items first. Profit recognized: ${formatPKR(
          totalProfitRecognized
        )}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to receive credit payment.', false);
    } finally {
      setPaySubmitting(false);
    }
  };

  const openPaySheet = (target: string) => {
    if (!activeGroup) return;
    let rem = 0;
    if (target === 'ALL') {
      rem = activeGroup.rem;
    } else {
      const s = activeGroup.sales.find((x) => x.id === target);
      if (!s) return;
      rem = Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0));
    }
    if (rem <= 0.005) return showToast('Nothing is due on this item.', false);
    setPaySheetTarget(target);
    setSheetAmt('');
    setSheetNote('');
    setSheetMethod('Cash');
  };

  const activeSheetRem = useMemo(() => {
    if (!activeGroup || !paySheetTarget) return 0;
    if (paySheetTarget === 'ALL') return activeGroup.rem;
    const s = activeGroup.sales.find((x) => x.id === paySheetTarget);
    return s ? Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0)) : 0;
  }, [activeGroup, paySheetTarget]);

  const handleSaveSheetPayment = async () => {
    if (!activeGroup || !paySheetTarget) return;
    const amt = Number(sheetAmt);
    if (!Number.isFinite(amt) || amt <= 0) return showToast('Enter a valid amount.', false);

    const targets =
      paySheetTarget === 'ALL'
        ? activeGroup.sales.filter(
            (s) => Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0)) > 0.005
          )
        : activeGroup.sales.filter((s) => s.id === paySheetTarget);

    const totalRem = targets.reduce(
      (a, s) => a + Math.max(0, (Number(s.total) || 0) - (Number(s.paid) || 0)),
      0
    );
    if (!targets.length) return showToast('No pending item found.', false);
    if (amt > totalRem + 0.000001) {
      return showToast(`Amount is more than the balance due: ${formatPKR(totalRem)}`, false);
    }
    if (sheetSubmitting) return;

    setSheetSubmitting(true);
    try {
      await applyCreditPayments({
        targets,
        amount: amt,
        method: sheetMethod,
        note: sheetNote,
        idempotencyKey: idempotencyRef.current,
      });
      idempotencyRef.current = generateIdempotencyKey('cpay');
      setPaySheetTarget(null);
      showToast('Payment recorded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save payment.', false);
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleKhataNewSaleShortcut = (prefillName?: string) => {
    setActiveKhataKey(null);
    setPaySheetTarget(null);
    if (prefillName) setCreditCustomer(prefillName);
    setTimeout(() => {
      creditFormCustomerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  const openKhataStatementPrint = () => {
    if (!activeGroup) return;
    const rows = activeGroup.sales
      .map((x) => {
        const total = Number(x.total) || 0;
        const paid = Number(x.paid) || 0;
        const rem = Math.max(0, total - paid);
        const pays = (paymentsBySale.get(x.id) || [])
          .map(
            (p) =>
              `${escapeHtml(p.date)} — ${escapeHtml(formatPKR(p.amount))} (${escapeHtml(
                p.method || 'Cash'
              )})`
          )
          .join('<br>') || '-';
        return `<tr><td>${escapeHtml(x.date)}</td><td>${escapeHtml(x.item)}${
          x.imei ? `<br><small>IMEI ${escapeHtml(x.imei)}</small>` : ''
        }</td><td>${Number(x.q) || 1}</td><td>${escapeHtml(formatPKR(total))}</td><td>${escapeHtml(
          formatPKR(paid)
        )}</td><td><b>${escapeHtml(formatPKR(rem))}</b></td><td><small>${pays}</small></td></tr>`;
      })
      .join('');

    const html = buildPrintableReportHtml(
      `Account Statement: ${activeGroup.name}`,
      `<h2 style="margin:4px 0">Account Statement: ${escapeHtml(activeGroup.name)}</h2>
      <div>${escapeHtml(new Date().toLocaleDateString('en-PK'))}</div>
      <div class="s">
        <div class="b">Total Taken<strong>${escapeHtml(formatPKR(activeGroup.total))}</strong></div>
        <div class="b">Total Paid<strong>${escapeHtml(formatPKR(activeGroup.paid))}</strong></div>
        <div class="b">Balance Due<strong>${escapeHtml(formatPKR(activeGroup.rem))}</strong></div>
      </div>
      <table><thead><tr><th>Date</th><th>Item</th><th>Qty</th><th>Total</th><th>Paid</th><th>Balance</th><th>Payments</th></tr></thead><tbody>${rows}</tbody></table>`,
      settings.storeName
    );
    setPrintModal({
      title: `Account Statement — ${activeGroup.name}`,
      html,
      onPdf: () =>
        exportToPdf(
          `khata-${activeGroup.name.replace(/\s+/g, '_')}.pdf`,
          `Account Statement: ${activeGroup.name}`,
          ['Date', 'Item', 'Qty', 'Total', 'Paid', 'Balance'],
          activeGroup.sales.map((x) => [
            x.date,
            `${x.item}${x.imei ? ` (${x.imei})` : ''}`,
            x.q,
            formatPKR(x.total),
            formatPKR(x.paid),
            formatPKR(Math.max(0, x.total - x.paid)),
          ]),
          [
            { label: 'Total Taken', value: formatPKR(activeGroup.total) },
            { label: 'Total Paid', value: formatPKR(activeGroup.paid) },
            { label: 'Balance Due', value: formatPKR(activeGroup.rem) },
          ],
          settings.storeName
        ),
    });
  };

  const openCreditReportPrint = () => {
    const rows = creditSales
      .map(
        (x) =>
          `<tr><td>${escapeHtml(x.date)}</td><td>${escapeHtml(x.customer)}</td><td>${escapeHtml(
            x.item
          )}</td><td>${escapeHtml(x.imei || '-')}</td><td>${escapeHtml(
            formatPKR(x.total)
          )}</td><td>${escapeHtml(formatPKR(x.paid))}</td><td>${escapeHtml(
            formatPKR(x.remaining)
          )}</td><td>${escapeHtml(formatPKR(x.totalProfit))}</td><td>${escapeHtml(
            formatPKR(x.recognizedProfit || 0)
          )}</td></tr>`
      )
      .join('');
    const html = buildPrintableReportHtml(
      'Credit / Installment Sales Report',
      `<h2>Credit / Installment Sales Report</h2>
      <div class="summary">
        <div class="box">Credit Sales<b>${escapeHtml(formatPKR(totals.total))}</b></div>
        <div class="box">Received<b>${escapeHtml(formatPKR(totals.paid))}</b></div>
        <div class="box">Remaining<b>${escapeHtml(formatPKR(totals.remaining))}</b></div>
        <div class="box">Profit Recognized<b>${escapeHtml(formatPKR(totals.profit))}</b></div>
        <div class="box">Profit Remaining<b>${escapeHtml(formatPKR(totals.profitRemaining))}</b></div>
      </div>
      <table><thead><tr><th>Date</th><th>Customer</th><th>Item</th><th>IMEI</th><th>Total</th><th>Paid</th><th>Remaining</th><th>Total Profit</th><th>Profit Recognized</th></tr></thead><tbody>${
        rows || '<tr><td colspan="9">No credit sales.</td></tr>'
      }</tbody></table>`,
      settings.storeName
    );
    setPrintModal({
      title: 'Credit / Installment Sales Report',
      html,
      onPdf: downloadCreditPdf,
      onExcel: downloadCreditExcel,
    });
  };

  const downloadCreditPdf = () => {
    exportToPdf(
      `ghani-credit-report-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Credit / Installment Sales Report',
      ['Date', 'Customer', 'Item', 'IMEI', 'Total', 'Paid', 'Remaining', 'Total Profit', 'Profit Rec.'],
      creditSales.map((x) => [
        x.date,
        x.customer,
        x.item,
        x.imei || '-',
        formatPKR(x.total),
        formatPKR(x.paid),
        formatPKR(Math.max(0, x.total - x.paid)),
        formatPKR(x.totalProfit),
        formatPKR(x.recognizedProfit || 0),
      ]),
      [
        { label: 'Credit Sales', value: formatPKR(totals.total) },
        { label: 'Received', value: formatPKR(totals.paid) },
        { label: 'Remaining', value: formatPKR(totals.remaining) },
        { label: 'Profit Recognized', value: formatPKR(totals.profit) },
      ],
      settings.storeName
    );
  };

  const downloadCreditExcel = () => {
    exportToExcel(
      `ghani-credit-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Credit Sales',
      ['Date', 'Customer', 'Item', 'IMEI', 'Qty', 'Total', 'Paid', 'Remaining', 'Total Profit', 'Profit Recognized'],
      creditSales.map((x) => [
        x.date,
        x.customer,
        x.item,
        x.imei || '-',
        x.q,
        x.total,
        x.paid,
        Math.max(0, x.total - x.paid),
        x.totalProfit,
        x.recognizedProfit || 0,
      ])
    );
  };

  return (
    <section id="credit">
      <div className="page-title">
        <h2>Credit / Installment Sales</h2>
        <span className="muted">Separate Credit System • Profit &amp; Loss</span>
      </div>

      <div className="stock-kpis">
        <div className="stock-kpi">
          <small>Total Credit Sales</small>
          <strong id="creditSalesTotal">{formatPKR(totals.total)}</strong>
        </div>
        <div className="stock-kpi">
          <small>Total Received</small>
          <strong id="creditReceivedTotal">{formatPKR(totals.paid)}</strong>
        </div>
        <div className="stock-kpi">
          <small>Total Remaining</small>
          <strong id="creditRemainingTotal">{formatPKR(totals.remaining)}</strong>
        </div>
        <div className="stock-kpi">
          <small>Credit Profit Recognized</small>
          <strong id="creditProfitTotal" className="ok">
            {formatPKR(totals.profit)}
          </strong>
        </div>
        <div className="stock-kpi">
          <small>Credit Profit Remaining</small>
          <strong id="creditProfitRemaining" className="ok">
            {formatPKR(totals.profitRemaining)}
          </strong>
        </div>
        <div className="stock-kpi">
          <small>Credit Loss Recognized</small>
          <strong id="creditLossTotal" className="danger">
            {formatPKR(totals.loss)}
          </strong>
        </div>
      </div>

      {/* Shop Ledger (item-wise) */}
      <div className="panel" id="khataPanel">
        <div className="section-label">
          <h3 style={{ margin: 0 }}>🏪 Shop Ledger (item-wise)</h3>
          <button
            type="button"
            className="btn green btn-sm"
            style={{ padding: '8px 12px', fontSize: 13 }}
            onClick={() => handleKhataNewSaleShortcut()}
          >
            ➕ New Credit
          </button>
        </div>
        <div className="form-note" style={{ marginTop: 0 }}>
          Tap a shop to see which items it took, how much it has paid and how much is still due.
        </div>

        <div className="kh-top">
          <input
            id="khSearch"
            type="search"
            value={khSearch}
            onChange={(e) => setKhSearch(e.target.value)}
            placeholder="🔍 Search shop or item..."
          />
        </div>

        <div className="kh-chips" id="khChips">
          {(
            [
              ['all', 'All'],
              ['due', 'Pending'],
              ['clear', 'Cleared'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={khFilter === k ? 'active' : undefined}
              onClick={() => setKhFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="kh-list" id="khList">
          {filteredGroups.length === 0 ? (
            <div className="kh-empty" style={{ gridColumn: '1/-1' }}>
              No shops found. Use &ldquo;➕ New Credit&rdquo; to record goods given on credit.
            </div>
          ) : (
            filteredGroups.map((g) => (
              <div
                key={g.key}
                className={`kh-card ${g.st === 'clear' ? 'clear' : g.st === 'part' ? 'part' : ''}`}
                onClick={() => setActiveKhataKey(g.key)}
              >
                <div>
                  <b>🏪 {g.name}</b>
                  <small>
                    {g.sales.length} item{g.sales.length > 1 ? 's' : ''} •{' '}
                    {String(g.last).split(',')[0]}
                  </small>
                </div>
                <div className="kh-amt">
                  <small>{g.rem > 0.005 ? 'Balance' : 'Cleared ✔'}</small>
                  <strong
                    className={
                      g.rem > 0.005 ? (g.st === 'part' ? 'kh-amber' : 'kh-red') : 'kh-green'
                    }
                  >
                    {formatPKR(g.rem)}
                  </strong>
                  <small>Taken {formatPKR(g.total)}</small>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Full-screen Shop Khata Detail Overlay */}
      {activeGroup && (
        <div className="kh-overlay open">
          <div className="kh-head">
            <button
              type="button"
              onClick={() => {
                setActiveKhataKey(null);
                setPaySheetTarget(null);
              }}
              aria-label="Back"
            >
              ←
            </button>
            <h3>🏪 {activeGroup.name}</h3>
          </div>

          <div className="kh-body">
            <div className="kh-sum">
              <div>
                <small>Total Taken</small>
                <strong>{formatPKR(activeGroup.total)}</strong>
              </div>
              <div>
                <small>Total Paid</small>
                <strong className="kh-green">{formatPKR(activeGroup.paid)}</strong>
              </div>
              <div>
                <small>Balance Due</small>
                <strong className={activeGroup.rem > 0.005 ? 'kh-red' : 'kh-green'}>
                  {formatPKR(activeGroup.rem)}
                </strong>
              </div>
            </div>

            <div className="muted" style={{ margin: '12px 2px 0' }}>
              {activeGroup.sales.length} item{activeGroup.sales.length > 1 ? 's' : ''} • separate
              account for each item
            </div>

            {activeGroup.sales.map((x) => {
              const total = Number(x.total) || 0;
              const paid = Number(x.paid) || 0;
              const rem = Math.max(0, total - paid);
              const st = khataStatus(total, paid);
              const q = Number(x.q) || 1;
              const rate = Number.isFinite(Number(x.price)) ? Number(x.price) : total / q;
              const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 100;
              const pays = (paymentsBySale.get(x.id) || []).slice().reverse();
              const open = histOpenIds.has(x.id);

              return (
                <div
                  key={x.id}
                  className={`kh-item ${st === 'clear' ? 'clear' : st === 'part' ? 'part' : ''}`}
                >
                  <div className="kh-item-top">
                    <div>
                      <b>
                        {x.type === 'Mobile' ? '📱' : '🎧'} {x.item}
                      </b>
                      <small>
                        {q} × {formatPKR(rate)}
                        {x.imei ? ` • IMEI ${x.imei}` : ''}
                      </small>
                      <small>📅 {x.date}</small>
                      {x.note && <small>📝 {x.note}</small>}
                    </div>
                    {st === 'clear' ? (
                      <span className="pill green">Cleared</span>
                    ) : st === 'part' ? (
                      <span className="pill amber">Partial</span>
                    ) : (
                      <span className="pill red">Unpaid</span>
                    )}
                  </div>

                  <div className="kh-grid3">
                    <div>
                      <small>Total</small>
                      <strong>{formatPKR(total)}</strong>
                    </div>
                    <div>
                      <small>Paid</small>
                      <strong className="kh-green">{formatPKR(paid)}</strong>
                    </div>
                    <div>
                      <small>Balance</small>
                      <strong className={rem > 0.005 ? 'kh-red' : 'kh-green'}>
                        {formatPKR(rem)}
                      </strong>
                    </div>
                  </div>

                  <div className="kh-bar-bg">
                    <div className="kh-bar-fg" style={{ width: `${pct}%` }} />
                  </div>

                  <div className="kh-item-actions">
                    {rem > 0.005 && (
                      <button
                        type="button"
                        className="btn green"
                        onClick={() => openPaySheet(x.id)}
                      >
                        💵 Payment
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn light"
                      onClick={() => {
                        setHistOpenIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(x.id)) next.delete(x.id);
                          else next.add(x.id);
                          return next;
                        });
                      }}
                    >
                      📜 History ({pays.length})
                    </button>
                  </div>

                  {open && (
                    <div className="kh-hist">
                      {pays.length === 0 ? (
                        <div className="muted">No payments received yet.</div>
                      ) : (
                        pays.map((p) => (
                          <div key={p.id} className="kh-pay">
                            <div>
                              <b>{formatPKR(p.amount)}</b> • {p.method || 'Cash'}
                              <small>
                                {p.date}
                                {p.note ? ` • ${p.note}` : ''}
                              </small>
                            </div>
                            {isAdmin && (
                              <button
                                type="button"
                                className="x"
                                title="Delete"
                                onClick={() => setDeletingPayment(p)}
                              >
                                🗑
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              className="btn blue"
              style={{ width: '100%', marginTop: 14, padding: 14 }}
              onClick={() => handleKhataNewSaleShortcut(activeGroup.name)}
            >
              ➕ Give more goods to this shop
            </button>
          </div>

          <div className="kh-fixed">
            <button
              type="button"
              className="btn green big"
              onClick={() => openPaySheet('ALL')}
            >
              💵 Add Payment
            </button>
            <button
              type="button"
              className="btn blue"
              onClick={() =>
                openExternalUrl(
                  `https://wa.me/?text=${encodeURIComponent(
                    buildKhataStatementText(activeGroup, settings.storeName)
                  )}`
                )
              }
            >
              📤 WhatsApp
            </button>
            <button type="button" className="btn light" onClick={openKhataStatementPrint}>
              🖨
            </button>
          </div>
        </div>
      )}

      {/* Khata Bottom Payment Sheet */}
      {paySheetTarget && activeGroup && (
        <div
          className="kh-sheet open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPaySheetTarget(null);
          }}
        >
          <div className="kh-sheet-box">
            <h3>
              💵{' '}
              {paySheetTarget === 'ALL'
                ? activeGroup.name
                : activeGroup.sales.find((x) => x.id === paySheetTarget)?.item || 'Payment'}
            </h3>
            <div className="muted">
              {paySheetTarget === 'ALL'
                ? `Total balance ${formatPKR(activeSheetRem)}. Applied to oldest items first.`
                : `${activeGroup.name} • balance on this item ${formatPKR(activeSheetRem)}`}
            </div>
            <label>Amount (Rs.)</label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={sheetAmt}
              onChange={(e) => setSheetAmt(e.target.value)}
              placeholder="0"
            />
            <button
              type="button"
              className="btn light"
              style={{ marginTop: 8, width: '100%' }}
              onClick={() => setSheetAmt(String(activeSheetRem))}
            >
              Fill full balance
            </button>
            <label>Payment method</label>
            <select
              value={sheetMethod}
              onChange={(e) => setSheetMethod(e.target.value as 'Cash' | 'Bank')}
            >
              <option value="Cash">Cash</option>
              <option value="Bank">Bank</option>
            </select>
            <label>Note (optional)</label>
            <input
              value={sheetNote}
              onChange={(e) => setSheetNote(e.target.value)}
              placeholder="e.g. Paid by Ali"
            />
            <div className="actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn light"
                style={{ flex: 1, padding: 14 }}
                onClick={() => setPaySheetTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn green"
                style={{ flex: 2, padding: 14, fontWeight: 700 }}
                disabled={sheetSubmitting}
                onClick={handleSaveSheetPayment}
              >
                {sheetSubmitting ? 'Saving...' : '✔ Save Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Credit Sale Form */}
      <div className="panel">
        <h3>➕ New Credit Sale</h3>
        <div className="row" style={{ marginTop: 12 }}>
          <select
            value={creditType}
            onChange={(e) => handleCreditTypeChange(e.target.value as 'Mobile' | 'Accessory')}
          >
            <option value="Mobile">📱 Mobile</option>
            <option value="Accessory">🎧 Accessory</option>
          </select>

          {creditType === 'Mobile' ? (
            <select
              value={creditMobileId}
              onChange={(e) => {
                setCreditMobileId(e.target.value);
                const m = mobiles.find((x) => x.id === e.target.value);
                if (m) setCreditPrice(String(m.salePrice ?? ''));
              }}
            >
              <option value="">Select mobile...</option>
              {mobiles
                .filter((m) => (Number(m.good) || 0) > 0)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.imei ? ` • IMEI ${m.imei}` : ''} — {formatPKR(m.cost)} cost
                  </option>
                ))}
            </select>
          ) : (
            <select
              value={creditItemId}
              onChange={(e) => {
                setCreditItemId(e.target.value);
                const it = accessories.find((x) => x.id === e.target.value);
                if (it) setCreditPrice(String(it.price ?? ''));
              }}
            >
              <option value="">Select accessory...</option>
              {accessories
                .filter((i) => (Number(i.good) || 0) > 0)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} — {formatPKR(i.price || 0)}
                  </option>
                ))}
            </select>
          )}

          <input
            type="number"
            min="1"
            value={creditQty}
            readOnly={creditType === 'Mobile'}
            onChange={(e) => setCreditQty(e.target.value)}
            placeholder="Qty"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={creditPrice}
            onChange={(e) => setCreditPrice(e.target.value)}
            placeholder="Credit Sale Price / Unit"
          />
          <input
            ref={creditFormCustomerRef}
            value={creditCustomer}
            onChange={(e) => setCreditCustomer(e.target.value)}
            placeholder="Customer Name"
          />
          <input
            value={creditNote}
            onChange={(e) => setCreditNote(e.target.value)}
            placeholder="Note / Reference (optional)"
          />
        </div>
        <div className="form-note">
          A credit sale deducts stock from inventory but is kept separate from normal Sales/Profit.
          Profit is recognized as payments are received.
        </div>
        <button
          type="button"
          className="btn green"
          style={{ marginTop: 10 }}
          disabled={saleSubmitting}
          onClick={handleAddCreditSale}
        >
          {saleSubmitting ? 'Recording...' : 'Record Credit Sale'}
        </button>
      </div>

      {/* Receive Credit Payment (FIFO) */}
      <div className="panel">
        <h3>💵 Receive Credit Payment</h3>
        <div className="row" style={{ marginTop: 12 }}>
          <select value={payCustomer} onChange={(e) => setPayCustomer(e.target.value)}>
            <option value="">Select customer...</option>
            {pendingCustomers.map(([name, due]) => (
              <option key={name} value={name}>
                {name} • Total Due {formatPKR(due)}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            step="0.01"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder="Payment Amount"
          />
          <select
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value as 'Cash' | 'Bank')}
          >
            <option value="Cash">Cash</option>
            <option value="Bank">Bank</option>
          </select>
          <input
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="Payment note (optional)"
          />
        </div>
        <div className="form-note">
          Select customer and enter the total amount received. It is applied automatically to the
          oldest pending items first. Profit is recognized in proportion.
        </div>
        <button
          type="button"
          className="btn blue"
          style={{ marginTop: 10 }}
          disabled={paySubmitting}
          onClick={handleReceiveCreditPayment}
        >
          {paySubmitting ? 'Receiving...' : 'Receive Payment'}
        </button>
      </div>

      {/* All Credit Entries */}
      <div className="panel tablewrap">
        <div className="section-label">
          <h3 style={{ margin: 0 }}>📒 All Credit Entries</h3>
          <div className="actions">
            <button type="button" className="btn light btn-sm" onClick={openCreditReportPrint}>
              🖨 Print Credit Report
            </button>
            <button type="button" className="btn green btn-sm" onClick={downloadCreditPdf}>
              📄 PDF
            </button>
            <button type="button" className="btn light btn-sm" onClick={downloadCreditExcel}>
              📊 Excel
            </button>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Customer</th>
              <th>Item</th>
              <th>IMEI</th>
              <th>Total</th>
              <th>Paid</th>
              <th>Remaining</th>
              <th>Total Profit</th>
              <th>Profit Recognized</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {creditSales.length === 0 ? (
              <tr>
                <td colSpan={11} className="muted">
                  No credit sales yet.
                </td>
              </tr>
            ) : (
              creditSales
                .slice()
                .reverse()
                .map((x) => {
                  const rem = Math.max(0, (Number(x.total) || 0) - (Number(x.paid) || 0));
                  return (
                    <tr key={x.id}>
                      <td>{x.date}</td>
                      <td>
                        <b>{x.customer}</b>
                      </td>
                      <td>{x.item}</td>
                      <td>{x.imei || '-'}</td>
                      <td>{formatPKR(x.total)}</td>
                      <td>{formatPKR(x.paid)}</td>
                      <td>
                        <b>{formatPKR(rem)}</b>
                      </td>
                      <td>{formatPKR(x.totalProfit)}</td>
                      <td>{formatPKR(x.recognizedProfit || 0)}</td>
                      <td>
                        {rem <= 0.000001 ? (
                          <span className="pill green">Paid</span>
                        ) : (
                          <span className="pill amber">Running</span>
                        )}
                      </td>
                      <td className="action-cell">
                        {isAdmin ? (
                          <button
                            type="button"
                            className="btn red btn-sm"
                            onClick={() => setDeletingSale(x)}
                          >
                            🗑 Delete
                          </button>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
            )}
          </tbody>
        </table>
      </div>

      {/* Credit Payment History */}
      <div className="panel tablewrap">
        <h3>💳 Credit Payment History</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Customer</th>
              <th>Item</th>
              <th>Payment</th>
              <th>Method</th>
              <th>Profit Recognized</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {creditPayments.length === 0 ? (
              <tr>
                <td colSpan={7} className="muted">
                  No credit payments yet.
                </td>
              </tr>
            ) : (
              creditPayments
                .slice()
                .reverse()
                .map((p) => (
                  <tr key={p.id}>
                    <td>{p.date}</td>
                    <td>{p.customer}</td>
                    <td>{p.item}</td>
                    <td>{formatPKR(p.amount)}</td>
                    <td>{p.method}</td>
                    <td className="ok">{formatPKR(p.profitRecognized || 0)}</td>
                    <td>
                      {isAdmin ? (
                        <button
                          type="button"
                          className="btn red btn-sm"
                          onClick={() => setDeletingPayment(p)}
                        >
                          🗑 Delete
                        </button>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      {/* Delete Credit Sale Modal */}
      {deletingSale && (
        <div className="modal open" onClick={() => setDeletingSale(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Credit Sale</h3>
              <button type="button" className="xbtn" onClick={() => setDeletingSale(null)}>
                ×
              </button>
            </div>
            <p>
              Delete credit sale for <b>{deletingSale.customer}</b> ({deletingSale.item})? Stock
              will be restored.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  try {
                    await deleteCreditSale(deletingSale);
                    setDeletingSale(null);
                    showToast('Credit sale deleted & stock restored.');
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Cannot delete credit sale.',
                      false
                    );
                  }
                }}
              >
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingSale(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Credit Payment Modal */}
      {deletingPayment && (
        <div className="modal open" onClick={() => setDeletingPayment(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Credit Payment</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setDeletingPayment(null)}
              >
                ×
              </button>
            </div>
            <p>
              Delete credit payment <b>{formatPKR(deletingPayment.amount)}</b> for{' '}
              <b>{deletingPayment.customer}</b>? Recognized profit and remaining balance will be
              reversed.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  try {
                    await deleteCreditPayment(deletingPayment);
                    setDeletingPayment(null);
                    showToast('Credit payment reversed.');
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Failed to reverse payment.',
                      false
                    );
                  }
                }}
              >
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingPayment(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {printModal && (
        <PrintPreviewModal
          open={Boolean(printModal)}
          title={printModal.title}
          html={printModal.html}
          onClose={() => setPrintModal(null)}
          onExportPdf={printModal.onPdf}
          onExportExcel={printModal.onExcel}
        />
      )}
    </section>
  );
};
