import React, { useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { PaymentMethod, SaleRecord } from '../types/erp';
import {
  formatPKR,
  generateIdempotencyKey,
  ledgerDateKey,
  normalizeName,
  todayKey,
} from '../utils/calculations';
import {
  buildPrintableReportHtml,
  escapeHtml,
  exportToExcel,
  exportToPdf,
} from '../utils/exportHelpers';
import { PrintPreviewModal } from './ReceiptModal';

export const SalesPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    settings,
    mobiles,
    accessories,
    normalSales,
    phoneLookup,
    lastReceipt,
    openReceiptModal,
    addDirectSale,
    editSale,
    deleteSale,
    showToast,
  } = useErpData();

  const [saleType, setSaleType] = useState<'Mobile' | 'Accessory'>('Mobile');
  const [selectedMobileId, setSelectedMobileId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [actualPrice, setActualPrice] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('Cash');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  const [salesFrom, setSalesFrom] = useState('');
  const [salesTo, setSalesTo] = useState('');

  // Edit / Delete modals (Admin)
  const [editingSale, setEditingSale] = useState<SaleRecord | null>(null);
  const [editAmountInput, setEditAmountInput] = useState('');
  const [deletingSale, setDeletingSale] = useState<SaleRecord | null>(null);
  const [printModal, setPrintModal] = useState<{ title: string; html: string } | null>(null);

  const idempotencyRef = useRef<string>(generateIdempotencyKey('sale'));

  const totals = useMemo(() => {
    const mobileRows = normalSales.filter((x) => x.type === 'Mobile');
    const accRows = normalSales.filter((x) => x.type === 'Accessory');
    const mobileSales = mobileRows.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const mobileProfit = mobileRows.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    const accessorySales = accRows.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const accessoryProfit = accRows.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    return {
      mobileSales,
      mobileProfit,
      accessorySales,
      accessoryProfit,
      allSales: mobileSales + accessorySales,
      allProfit: mobileProfit + accessoryProfit,
    };
  }, [normalSales]);

  const reportRows = useMemo(() => {
    return normalSales
      .filter((x) => {
        const k = ledgerDateKey(x.date);
        return (!salesFrom || k >= salesFrom) && (!salesTo || k <= salesTo);
      })
      .sort(
        (a, b) =>
          ledgerDateKey(a.date).localeCompare(ledgerDateKey(b.date)) ||
          String(a.date).localeCompare(String(b.date))
      );
  }, [normalSales, salesFrom, salesTo]);

  const reportTotals = useMemo(() => {
    const ms = reportRows.filter((x) => x.type === 'Mobile');
    const as = reportRows.filter((x) => x.type === 'Accessory');
    const mobileSales = ms.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const mobileProfit = ms.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    const accessorySales = as.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const accessoryProfit = as.reduce((a, x) => a + (Number(x.profit) || 0), 0);
    return {
      mobileSales,
      mobileProfit,
      accessorySales,
      accessoryProfit,
      totalSales: mobileSales + accessorySales,
      totalProfit: mobileProfit + accessoryProfit,
    };
  }, [reportRows]);

  const handleSaleTypeChange = (next: 'Mobile' | 'Accessory') => {
    setSaleType(next);
    setQty(next === 'Mobile' ? '1' : '');
    setActualPrice('');
  };

  const handleMobileSelect = (id: string) => {
    setSelectedMobileId(id);
    const m = mobiles.find((x) => x.id === id);
    if (m) setActualPrice(String(m.salePrice ?? ''));
  };

  const handleItemSelect = (id: string) => {
    setSelectedItemId(id);
    const a = accessories.find((x) => x.id === id);
    if (a) setActualPrice(String(a.price ?? ''));
  };

  const handleCustomerChange = (val: string) => {
    setCustomer(val);
    if (!phone) {
      const found = phoneLookup[normalizeName(val)];
      if (found) setPhone(found);
    }
  };

  const handleAddSale = async () => {
    const targetId = saleType === 'Mobile' ? selectedMobileId : selectedItemId;
    const qNum = saleType === 'Mobile' ? 1 : Number(qty);
    const priceNum = Number(actualPrice);

    if (!targetId) {
      return showToast(`Please select a ${saleType.toLowerCase()}.`, false);
    }
    if (!Number.isFinite(qNum) || qNum <= 0) {
      return showToast('Enter a valid quantity.', false);
    }
    if (saleType === 'Mobile' && qNum !== 1) {
      return showToast('Mobile sale quantity must be 1 for IMEI tracking.', false);
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return showToast('Enter a valid actual sale price.', false);
    }
    if (payment === 'Credit' && !customer.trim()) {
      return showToast('Customer name is required for Credit sale.', false);
    }
    if (submitting) return;

    setSubmitting(true);
    try {
      await addDirectSale({
        type: saleType,
        targetId,
        q: qNum,
        actualPrice: priceNum,
        payment,
        customer,
        phone,
        wDays: Number(warrantyDays) || 0,
        idempotencyKey: idempotencyRef.current,
      });
      idempotencyRef.current = generateIdempotencyKey('sale');
      setSelectedMobileId('');
      setSelectedItemId('');
      setActualPrice('');
      setCustomer('');
      setPhone('');
      setQty(saleType === 'Mobile' ? '1' : '');
      showToast(
        payment === 'Credit'
          ? 'Credit sale recorded in Shop Khata.'
          : 'Sale recorded successfully.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record sale.', false);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintLastReceipt = () => {
    if (!lastReceipt) return showToast('No previous receipt found.', false);
    openReceiptModal(lastReceipt, { mode: 'old' });
  };

  const openSalesPrint = () => {
    const title =
      salesFrom && salesTo
        ? `${salesFrom} to ${salesTo}`
        : salesFrom || salesTo || 'All Dates';
    const body = reportRows
      .map(
        (x) =>
          `<tr><td>${escapeHtml(x.date)}</td><td>${escapeHtml(x.type)}</td><td>${escapeHtml(
            x.item
          )}</td><td>${escapeHtml(x.imei || '-')}</td><td>${x.q}</td><td>${escapeHtml(
            x.payment || '-'
          )}</td><td>${escapeHtml(formatPKR(x.amount || 0))}</td><td>${escapeHtml(
            formatPKR((Number(x.cost) || 0) * (Number(x.q) || 1))
          )}</td><td>${escapeHtml(formatPKR(x.profit || 0))}</td><td>${escapeHtml(
            x.customer || '-'
          )}</td></tr>`
      )
      .join('');
    const html = buildPrintableReportHtml(
      `Sales Report — ${title}`,
      `<h2>Date-wise Sales &amp; Profit Report — ${escapeHtml(title)}</h2>
      <div class="summary">
        <div class="box">Mobile Sales<b>${escapeHtml(formatPKR(reportTotals.mobileSales))}</b></div>
        <div class="box">Mobile Profit<b>${escapeHtml(formatPKR(reportTotals.mobileProfit))}</b></div>
        <div class="box">Accessories Sales<b>${escapeHtml(formatPKR(reportTotals.accessorySales))}</b></div>
        <div class="box">Accessories Profit<b>${escapeHtml(formatPKR(reportTotals.accessoryProfit))}</b></div>
        <div class="box">Total Sales<b>${escapeHtml(formatPKR(reportTotals.totalSales))}</b></div>
        <div class="box">Total Profit<b>${escapeHtml(formatPKR(reportTotals.totalProfit))}</b></div>
      </div>
      <table><thead><tr><th>Date</th><th>Type</th><th>Item / Model</th><th>IMEI</th><th>Qty</th><th>Payment</th><th>Sale</th><th>Cost</th><th>Profit</th><th>Customer</th></tr></thead><tbody>${
        body || '<tr><td colspan="10">No sales.</td></tr>'
      }</tbody></table>`,
      settings.storeName
    );
    setPrintModal({ title: `Sales Report (${title})`, html });
  };

  const downloadSalesPdf = () => {
    const title =
      salesFrom && salesTo
        ? `${salesFrom} to ${salesTo}`
        : salesFrom || salesTo || 'All Dates';
    exportToPdf(
      `ghani-sales-report-${new Date().toISOString().slice(0, 10)}.pdf`,
      `Date-wise Sales & Profit Report (${title})`,
      ['Date', 'Type', 'Item / Model', 'IMEI', 'Qty', 'Payment', 'Sale', 'Cost', 'Profit', 'Customer'],
      reportRows.map((x) => [
        x.date,
        x.type,
        x.item,
        x.imei || '-',
        x.q,
        x.payment,
        formatPKR(x.amount || 0),
        formatPKR((Number(x.cost) || 0) * (Number(x.q) || 1)),
        formatPKR(x.profit || 0),
        x.customer || '-',
      ]),
      [
        { label: 'Total Sales', value: formatPKR(reportTotals.totalSales) },
        { label: 'Total Profit', value: formatPKR(reportTotals.totalProfit) },
      ],
      settings.storeName
    );
  };

  const downloadSalesExcel = () => {
    exportToExcel(
      `ghani-sales-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Sales Report',
      ['Date', 'Type', 'Item / Model', 'IMEI', 'Qty', 'Payment', 'Sale', 'Cost', 'Profit', 'Customer'],
      reportRows.map((x) => [
        x.date,
        x.type,
        x.item,
        x.imei || '-',
        x.q,
        x.payment,
        Number(x.amount) || 0,
        (Number(x.cost) || 0) * (Number(x.q) || 1),
        Number(x.profit) || 0,
        x.customer || '-',
      ])
    );
  };

  const handleSaveEditSale = async () => {
    if (!editingSale) return;
    const amt = Number(editAmountInput);
    if (!Number.isFinite(amt) || amt < 0) {
      return showToast('Invalid sale amount.', false);
    }
    await editSale(editingSale, amt);
    setEditingSale(null);
    showToast('Sale updated.');
  };

  const handleConfirmDeleteSale = async () => {
    if (!deletingSale) return;
    await deleteSale(deletingSale);
    setDeletingSale(null);
    showToast('Sale deleted & stock restored.');
  };

  return (
    <section id="sale">
      <div className="page-title">
        <h2>Sales</h2>
        <span className="muted">Separate Mobile &amp; Accessories sales</span>
      </div>

      <div className="panel">
        <div className="stock-kpis">
          <div className="stock-kpi">
            <small>Mobile Sales</small>
            <strong id="mobileSalesTotal">{formatPKR(totals.mobileSales)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Accessories Sales</small>
            <strong id="accessorySalesTotal">{formatPKR(totals.accessorySales)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Mobile Profit</small>
            <strong id="mobileProfitTotal" className="ok">
              {formatPKR(totals.mobileProfit)}
            </strong>
          </div>
          <div className="stock-kpi">
            <small>Accessories Profit</small>
            <strong id="accessoryProfitTotal" className="ok">
              {formatPKR(totals.accessoryProfit)}
            </strong>
          </div>
          <div className="stock-kpi">
            <small>Total Sales</small>
            <strong id="allSalesTotal">{formatPKR(totals.allSales)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Total Profit</small>
            <strong id="allProfitTotal" className="ok">
              {formatPKR(totals.allProfit)}
            </strong>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="row">
          <select
            id="saleType"
            value={saleType}
            onChange={(e) => handleSaleTypeChange(e.target.value as 'Mobile' | 'Accessory')}
          >
            <option value="Mobile">📱 Mobile Sale</option>
            <option value="Accessory">🎧 Accessories Sale</option>
          </select>

          {saleType === 'Mobile' ? (
            <select
              id="smobile"
              value={selectedMobileId}
              onChange={(e) => handleMobileSelect(e.target.value)}
            >
              <option value="">— Select Mobile —</option>
              {mobiles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.brand ? ` • ${m.brand}` : ''}
                  {m.imei ? ` • IMEI ${m.imei}` : ''} — Good: {m.good}
                </option>
              ))}
            </select>
          ) : (
            <select
              id="sitem"
              value={selectedItemId}
              onChange={(e) => handleItemSelect(e.target.value)}
            >
              <option value="">— Select Accessory —</option>
              {accessories.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} — Good: {i.good}
                </option>
              ))}
            </select>
          )}

          <input
            id="sqty"
            type="number"
            min="1"
            value={qty}
            readOnly={saleType === 'Mobile'}
            onChange={(e) => setQty(e.target.value)}
            placeholder="Qty"
          />
          <input
            id="sactual"
            type="number"
            min="0"
            step="0.01"
            value={actualPrice}
            onChange={(e) => setActualPrice(e.target.value)}
            placeholder="Actual Sale Price / Unit"
          />
          <select
            id="spayment"
            value={payment}
            onChange={(e) => setPayment(e.target.value as PaymentMethod)}
          >
            <option value="Cash">Cash</option>
            <option value="Bank">Bank</option>
            <option value="Credit">Credit / Receivable</option>
          </select>
          <input
            id="scustomer"
            value={customer}
            onChange={(e) => handleCustomerChange(e.target.value)}
            placeholder="Customer (optional)"
          />
          <input
            id="sphone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Customer WhatsApp number (optional)"
          />
          <select
            id="swarranty"
            title="Warranty"
            value={warrantyDays}
            onChange={(e) => setWarrantyDays(e.target.value)}
          >
            <option value="0">🛡️ No warranty</option>
            <option value="7">7 days warranty</option>
            <option value="15">15 days warranty</option>
            <option value="30">1 month warranty</option>
            <option value="90">3 months warranty</option>
            <option value="180">6 months warranty</option>
            <option value="365">1 year warranty</option>
          </select>
        </div>
        <div className="form-note">
          For mobile sales, Qty is automatically limited to 1 so each IMEI remains traceable.
        </div>
        <div className="actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn green"
            disabled={submitting}
            onClick={handleAddSale}
          >
            {submitting ? 'Recording...' : 'Record Sale'}
          </button>
          <button type="button" className="btn light" onClick={handlePrintLastReceipt}>
            🖨 Print Last Receipt
          </button>
        </div>
      </div>

      {/* Date-wise Sales Report */}
      <div className="panel">
        <div className="section-label">
          <h3 style={{ margin: 0 }}>📅 Date-wise Sales Report</h3>
          <div className="filterbar">
            <label className="muted">From</label>
            <input
              id="salesFrom"
              type="date"
              value={salesFrom}
              onChange={(e) => setSalesFrom(e.target.value)}
            />
            <label className="muted">To</label>
            <input
              id="salesTo"
              type="date"
              value={salesTo}
              onChange={(e) => setSalesTo(e.target.value)}
            />
            <button
              type="button"
              className="btn light btn-sm"
              onClick={() => {
                const k = todayKey();
                setSalesFrom(k);
                setSalesTo(k);
              }}
            >
              Today
            </button>
            <button type="button" className="btn blue btn-sm" onClick={openSalesPrint}>
              🖨 Print Sales PDF
            </button>
            <button type="button" className="btn green btn-sm" onClick={downloadSalesPdf}>
              📄 PDF
            </button>
            <button type="button" className="btn light btn-sm" onClick={downloadSalesExcel}>
              📊 Excel
            </button>
          </div>
        </div>

        <div className="ledger-summary">
          <div className="ledger-card">
            <small>Mobile Sales</small>
            <strong id="salesReportMobile">{formatPKR(reportTotals.mobileSales)}</strong>
          </div>
          <div className="ledger-card">
            <small>Mobile Profit</small>
            <strong id="salesReportMobileProfit" className="ok">
              {formatPKR(reportTotals.mobileProfit)}
            </strong>
          </div>
          <div className="ledger-card">
            <small>Accessories Sales</small>
            <strong id="salesReportAccessory">{formatPKR(reportTotals.accessorySales)}</strong>
          </div>
          <div className="ledger-card">
            <small>Accessories Profit</small>
            <strong id="salesReportAccessoryProfit" className="ok">
              {formatPKR(reportTotals.accessoryProfit)}
            </strong>
          </div>
          <div className="ledger-card">
            <small>Total Sales</small>
            <strong id="salesReportTotal">{formatPKR(reportTotals.totalSales)}</strong>
          </div>
          <div className="ledger-card">
            <small>Total Profit</small>
            <strong id="salesReportProfit" className="ok">
              {formatPKR(reportTotals.totalProfit)}
            </strong>
          </div>
        </div>

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Item / Model</th>
                <th>IMEI</th>
                <th>Qty</th>
                <th>Payment</th>
                <th>Sale</th>
                <th>Cost</th>
                <th>Profit</th>
                <th>Customer</th>
              </tr>
            </thead>
            <tbody id="salesReportTable">
              {reportRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="muted">
                    No normal sales for selected date range.
                  </td>
                </tr>
              ) : (
                reportRows.map((x) => (
                  <tr key={x.id}>
                    <td>{x.date}</td>
                    <td>{x.type}</td>
                    <td>{x.item}</td>
                    <td>{x.imei || '-'}</td>
                    <td>{x.q}</td>
                    <td>{x.payment || '-'}</td>
                    <td>{formatPKR(x.amount || 0)}</td>
                    <td>{formatPKR((Number(x.cost) || 0) * (Number(x.q) || 1))}</td>
                    <td className={Number(x.profit) < 0 ? 'danger' : 'ok'}>
                      <b>{formatPKR(x.profit || 0)}</b>
                    </td>
                    <td>{x.customer || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sales History */}
      <div className="panel tablewrap">
        <div className="section-label">
          <h3 style={{ margin: 0 }}>Sales History</h3>
        </div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Sale Type</th>
              <th>Item / Model</th>
              <th>IMEI</th>
              <th>Qty</th>
              <th>Payment</th>
              <th>Default Sale</th>
              <th>Actual Sale</th>
              <th>Profit / Loss</th>
              <th>Customer</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="sales">
            {normalSales.length === 0 ? (
              <tr>
                <td colSpan={11} className="muted">
                  No normal sales yet.
                </td>
              </tr>
            ) : (
              normalSales
                .slice()
                .reverse()
                .map((x) => (
                  <tr key={x.id}>
                    <td>{x.date}</td>
                    <td>
                      <span className="badge-type">{x.type || 'Accessory'}</span>
                    </td>
                    <td>{x.item}</td>
                    <td>{x.imei || '-'}</td>
                    <td>{x.q}</td>
                    <td>{x.payment || '—'}</td>
                    <td>{formatPKR(x.defaultPrice ?? 0)}</td>
                    <td>{formatPKR(x.amount)}</td>
                    <td className={Number(x.profit) < 0 ? 'danger' : 'ok'}>
                      {formatPKR(x.profit)}
                    </td>
                    <td>{x.customer || '-'}</td>
                    <td className="action-cell">
                      {isAdmin ? (
                        <>
                          <button
                            type="button"
                            className="btn light btn-sm"
                            onClick={() => {
                              setEditingSale(x);
                              setEditAmountInput(String(x.amount ?? 0));
                            }}
                          >
                            ✏️ Edit
                          </button>{' '}
                          <button
                            type="button"
                            className="btn red btn-sm"
                            onClick={() => setDeletingSale(x)}
                          >
                            🗑 Delete
                          </button>
                        </>
                      ) : (
                        <span className="muted">Admin only</span>
                      )}
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Sale Modal */}
      {editingSale && (
        <div className="modal open" onClick={() => setEditingSale(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Edit Sale Amount</h3>
              <button type="button" className="xbtn" onClick={() => setEditingSale(null)}>
                ×
              </button>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              {editingSale.item} (Qty: {editingSale.q})
            </p>
            <label>Actual Sale Price / Total Amount (PKR)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={editAmountInput}
              onChange={(e) => setEditAmountInput(e.target.value)}
            />
            <div className="actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn green" onClick={handleSaveEditSale}>
                Save Changes
              </button>
              <button type="button" className="btn light" onClick={() => setEditingSale(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Sale Modal */}
      {deletingSale && (
        <div className="modal open" onClick={() => setDeletingSale(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Sale Record</h3>
              <button type="button" className="xbtn" onClick={() => setDeletingSale(null)}>
                ×
              </button>
            </div>
            <p>
              Delete sale record for <b>{deletingSale.item}</b> ({deletingSale.q} pcs,{' '}
              {formatPKR(deletingSale.amount)})? Stock and linked receivable will be restored.
            </p>
            <div className="actions">
              <button type="button" className="btn red" onClick={handleConfirmDeleteSale}>
                🗑 Delete
              </button>
              <button type="button" className="btn light" onClick={() => setDeletingSale(null)}>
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
          onExportPdf={downloadSalesPdf}
          onExportExcel={downloadSalesExcel}
        />
      )}
    </section>
  );
};
