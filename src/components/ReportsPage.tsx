import React, { useMemo, useState } from 'react';
import { useErpData } from '../contexts/ErpDataContext';
import {
  accountBalances,
  formatPKR,
  ledgerDateKey,
  outstandingTotals,
  todayKey,
} from '../utils/calculations';
import {
  buildPrintableReportHtml,
  escapeHtml,
  exportToExcel,
  exportToPdf,
} from '../utils/exportHelpers';
import { PrintPreviewModal } from './ReceiptModal';

interface LedgerRow {
  date: string;
  dateKey: string;
  type: string;
  desc: string;
  debit: number;
  credit: number;
  effect: number;
  profit?: number;
  saleAmount?: number;
  itemProfit?: number;
  expense?: number;
}

export const ReportsPage: React.FC = () => {
  const {
    mobiles,
    accessories,
    normalSales,
    purchases,
    damages,
    accounts,
    settings,
  } = useErpData();

  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [printOpen, setPrintOpen] = useState(false);

  const summary = useMemo(() => {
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
    const outstandingRows = balances.filter((x) => x.receivableDue || x.payableDue);

    return {
      salesT,
      purT,
      stockT,
      damT,
      profit,
      exp,
      net,
      outstanding,
      outstandingRows,
    };
  }, [mobiles, accessories, normalSales, purchases, accounts]);

  const { ledgerRows, periodSales, periodProfit, periodExpense, periodNet } = useMemo(() => {
    const ledger: LedgerRow[] = [];

    normalSales.forEach((x) => {
      const q = Number(x.q) || 1;
      const p = Number(x.profit) || 0;
      ledger.push({
        date: x.date,
        dateKey: ledgerDateKey(x.date),
        type: `${(x.type || 'SALE').toUpperCase()} SALE`,
        desc: `${x.item}${x.imei ? ` • IMEI ${x.imei}` : ''} × ${x.q}${x.customer ? ` • ${x.customer}` : ''}`,
        debit: 0,
        credit: Number(x.amount) || 0,
        effect: p,
        profit: p,
        saleAmount: Number(x.amount) || 0,
        itemProfit: q ? p / q : 0,
      });
    });

    purchases.forEach((x) => {
      ledger.push({
        date: x.date,
        dateKey: ledgerDateKey(x.date),
        type: `${(x.type || 'Accessory').toUpperCase()} PURCHASE`,
        desc: `${x.item}${x.imei ? ` • IMEI ${x.imei}` : ''} × ${x.q}`,
        debit: Number(x.amount) || 0,
        credit: 0,
        effect: -(Number(x.amount) || 0),
      });
    });

    damages.forEach((x) => {
      ledger.push({
        date: x.date,
        dateKey: ledgerDateKey(x.date),
        type: 'DAMAGE',
        desc: `${x.item} × ${x.q}${x.reason ? ` • ${x.reason}` : ''}`,
        debit: Number(x.value) || 0,
        credit: 0,
        effect: -(Number(x.value) || 0),
      });
    });

    accounts.forEach((x) => {
      let debit = 0;
      let credit = 0;
      let effect = 0;
      if (
        x.type === 'expense' ||
        x.type === 'cashOut' ||
        x.type === 'bankOut' ||
        x.type === 'pay'
      ) {
        debit = Number(x.amount) || 0;
        effect = -debit;
      } else if (
        x.type === 'investment' ||
        x.type === 'receive' ||
        x.type === 'cashIn' ||
        x.type === 'bankIn'
      ) {
        credit = Number(x.amount) || 0;
        effect = credit;
      }
      ledger.push({
        date: x.date,
        dateKey: ledgerDateKey(x.date),
        type: (x.type || 'ACCOUNT').toUpperCase(),
        desc: `${x.person ? `${x.person} • ` : ''}${x.desc || '-'}`,
        debit,
        credit,
        effect,
        expense: x.type === 'expense' ? Number(x.amount) || 0 : 0,
      });
    });

    const q = reportSearch.toLowerCase().trim();
    const filtered = ledger.filter((x) => {
      const inFrom = !ledgerFrom || x.dateKey >= ledgerFrom;
      const inTo = !ledgerTo || x.dateKey <= ledgerTo;
      return inFrom && inTo && `${x.type} ${x.desc} ${x.date}`.toLowerCase().includes(q);
    });

    filtered.sort(
      (a, b) =>
        String(a.dateKey).localeCompare(String(b.dateKey)) ||
        String(a.date).localeCompare(String(b.date))
    );

    let bal = 0;
    const withBalance = filtered.map((x) => {
      bal += x.effect;
      return { ...x, runningEffect: bal };
    });

    const pSales = filtered.reduce((a, x) => a + (x.saleAmount || 0), 0);
    const pProfit = filtered.reduce((a, x) => a + (x.profit || 0), 0);
    const pExpense = filtered.reduce((a, x) => a + (x.expense || 0), 0);
    const pNet = pProfit - pExpense;

    return {
      ledgerRows: withBalance,
      periodSales: pSales,
      periodProfit: pProfit,
      periodExpense: pExpense,
      periodNet: pNet,
    };
  }, [normalSales, purchases, damages, accounts, ledgerFrom, ledgerTo, reportSearch]);

  const setLedgerToday = () => {
    const k = todayKey();
    setLedgerFrom(k);
    setLedgerTo(k);
  };

  const setLedgerMonth = () => {
    const d = new Date();
    const from = new Date(d.getFullYear(), d.getMonth(), 1);
    const to = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    setLedgerFrom(ledgerDateKey(from));
    setLedgerTo(ledgerDateKey(to));
  };

  const clearLedgerFilters = () => {
    setLedgerFrom('');
    setLedgerTo('');
    setReportSearch('');
  };

  const exportPdfHandler = () => {
    exportToPdf(
      `ghani-business-report-${todayKey()}`,
      `Business Transaction Ledger (${ledgerFrom || 'All'} to ${ledgerTo || 'All'})`,
      ['Date', 'Type', 'Party / Description', 'Debit', 'Credit', 'Item Profit', 'Running Effect'],
      ledgerRows.map((x) => [
        x.date,
        x.type,
        x.desc,
        x.debit ? formatPKR(x.debit) : '-',
        x.credit ? formatPKR(x.credit) : '-',
        x.type.includes('SALE') ? formatPKR(x.itemProfit || 0) : '-',
        formatPKR(x.runningEffect),
      ]),
      [
        { label: 'Period Sales', value: formatPKR(periodSales) },
        { label: 'Period Profit', value: formatPKR(periodProfit) },
        { label: 'Period Expenses', value: formatPKR(periodExpense) },
        { label: 'Net Profit', value: formatPKR(periodNet) },
      ],
      settings.storeName
    );
  };

  const exportExcelHandler = () => {
    exportToExcel(
      `ghani-business-report-${todayKey()}`,
      'Transaction Ledger',
      ['Date', 'Type', 'Party / Description', 'Debit', 'Credit', 'Item Profit', 'Running Effect'],
      ledgerRows.map((x) => [
        x.date,
        x.type,
        x.desc,
        x.debit || 0,
        x.credit || 0,
        x.type.includes('SALE') ? x.itemProfit || 0 : 0,
        x.runningEffect,
      ])
    );
  };

  const printableHtml = useMemo(() => {
    const rowsHtml = ledgerRows.length
      ? ledgerRows
          .map(
            (x) =>
              `<tr><td>${escapeHtml(x.date)}</td><td><b>${escapeHtml(x.type)}</b></td><td>${escapeHtml(x.desc)}</td><td class="debit">${x.debit ? escapeHtml(formatPKR(x.debit)) : '-'}</td><td class="credit">${x.credit ? escapeHtml(formatPKR(x.credit)) : '-'}</td><td class="${(x.itemProfit || 0) > 0 ? 'credit' : (x.itemProfit || 0) < 0 ? 'debit' : ''}">${x.type.includes('SALE') ? escapeHtml(formatPKR(x.itemProfit || 0)) : '-'}</td><td><b>${escapeHtml(formatPKR(x.runningEffect))}</b></td></tr>`
          )
          .join('')
      : '<tr><td colspan="7">No normal transactions for selected period.</td></tr>';

    const body = `
      <h2>Business Transaction Report</h2>
      <div class="s">
        <div class="b"><span>Period Sales</span><strong>${escapeHtml(formatPKR(periodSales))}</strong></div>
        <div class="b"><span>Period Profit</span><strong class="credit">${escapeHtml(formatPKR(periodProfit))}</strong></div>
        <div class="b"><span>Period Expenses</span><strong>${escapeHtml(formatPKR(periodExpense))}</strong></div>
        <div class="b"><span>Net Profit</span><strong>${escapeHtml(formatPKR(periodNet))}</strong></div>
      </div>
      <table>
        <thead>
          <tr><th>Date</th><th>Type</th><th>Description</th><th>Debit</th><th>Credit</th><th>Per Item Profit</th><th>Effect</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;

    return buildPrintableReportHtml('Transaction Report', body, settings.storeName);
  }, [ledgerRows, periodSales, periodProfit, periodExpense, periodNet, settings.storeName]);

  return (
    <section id="reports" className="page active">
      <div className="page-title">
        <h2>Reports</h2>
        <div className="actions">
          <button
            type="button"
            className="btn light"
            onClick={() => setPrintOpen(true)}
          >
            🖨 Print Report
          </button>
          <button type="button" className="btn light" onClick={exportPdfHandler}>
            📄 PDF
          </button>
          <button type="button" className="btn light" onClick={exportExcelHandler}>
            📊 Excel
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="report-grid">
          <div className="report-card">
            <small>Total Sales</small>
            <strong id="rSales">{formatPKR(summary.salesT)}</strong>
          </div>
          <div className="report-card">
            <small>Total Purchases</small>
            <strong id="rPurchase">{formatPKR(summary.purT)}</strong>
          </div>
          <div className="report-card">
            <small>Good Stock</small>
            <strong id="rStock">{formatPKR(summary.stockT)}</strong>
          </div>
          <div className="report-card">
            <small>Damaged Stock</small>
            <strong id="rDamage">{formatPKR(summary.damT)}</strong>
          </div>
          <div className="report-card">
            <small>Gross Profit</small>
            <strong id="rProfit">{formatPKR(summary.profit)}</strong>
          </div>
          <div className="report-card">
            <small>Expenses</small>
            <strong id="rExpense">{formatPKR(summary.exp)}</strong>
          </div>
          <div className="report-card">
            <small>Net Profit</small>
            <strong id="rNet">{formatPKR(summary.net)}</strong>
          </div>
          <div className="report-card">
            <small>Outstanding</small>
            <strong id="rOutstanding">{formatPKR(summary.outstanding)}</strong>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="ledger-head">
          <h3>Professional Transaction Ledger</h3>
          <div className="filterbar">
            <button
              className="btn light btn-sm"
              type="button"
              onClick={setLedgerToday}
            >
              Today
            </button>
            <button
              className="btn light btn-sm"
              type="button"
              onClick={setLedgerMonth}
            >
              This Month
            </button>
            <button
              className="btn light btn-sm"
              type="button"
              onClick={clearLedgerFilters}
            >
              All
            </button>
          </div>
        </div>

        <div className="ledger-summary">
          <div className="ledger-card">
            <small>Period Sales</small>
            <strong id="ledgerSales">{formatPKR(periodSales)}</strong>
          </div>
          <div className="ledger-card">
            <small>Period Profit</small>
            <strong id="ledgerProfit" className="ok">
              {formatPKR(periodProfit)}
            </strong>
          </div>
          <div className="ledger-card">
            <small>Period Expenses</small>
            <strong id="ledgerExpense">{formatPKR(periodExpense)}</strong>
          </div>
          <div className="ledger-card">
            <small>Net Profit</small>
            <strong id="ledgerNet">{formatPKR(periodNet)}</strong>
          </div>
        </div>

        <div className="filterbar" style={{ margin: '12px 0' }}>
          <label style={{ fontSize: 12, color: '#94a3b8' }}>From</label>
          <input
            id="ledgerFrom"
            type="date"
            value={ledgerFrom}
            onChange={(e) => setLedgerFrom(e.target.value)}
          />
          <label style={{ fontSize: 12, color: '#94a3b8' }}>To</label>
          <input
            id="ledgerTo"
            type="date"
            value={ledgerTo}
            onChange={(e) => setLedgerTo(e.target.value)}
          />
          <input
            id="reportSearch"
            value={reportSearch}
            onChange={(e) => setReportSearch(e.target.value)}
            placeholder="Search ledger..."
          />
        </div>

        <div className="tablewrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Party / Description</th>
                <th>Debit</th>
                <th>Credit</th>
                <th>Profit</th>
                <th>Running Effect</th>
              </tr>
            </thead>
            <tbody id="ledgerTable">
              {ledgerRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="muted"
                    style={{ textAlign: 'center', padding: 20 }}
                  >
                    No normal transactions for selected period.
                  </td>
                </tr>
              ) : (
                ledgerRows.map((x, idx) => (
                  <tr key={`${x.type}_${idx}`}>
                    <td>{x.date}</td>
                    <td>
                      <b>{x.type}</b>
                    </td>
                    <td>{x.desc}</td>
                    <td className="debit">{x.debit ? formatPKR(x.debit) : '-'}</td>
                    <td className="credit">{x.credit ? formatPKR(x.credit) : '-'}</td>
                    <td
                      className={
                        (x.itemProfit || 0) > 0
                          ? 'credit'
                          : (x.itemProfit || 0) < 0
                            ? 'debit'
                            : ''
                      }
                    >
                      {x.type.includes('SALE') ? formatPKR(x.itemProfit || 0) : '-'}
                    </td>
                    <td className="balance">{formatPKR(x.runningEffect)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <h3>Outstanding Accounts</h3>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Party</th>
                <th>Type</th>
                <th>Original</th>
                <th>Paid / Received</th>
                <th>Remaining</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="outstandingTable">
              {summary.outstandingRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No outstanding accounts.
                  </td>
                </tr>
              ) : (
                summary.outstandingRows.map((x) => (
                  <tr key={x.person}>
                    <td>
                      <b>{x.person}</b>
                    </td>
                    <td>{x.receivableDue ? 'Receivable' : 'Payable'}</td>
                    <td>{formatPKR(x.receivable + x.payable)}</td>
                    <td>{formatPKR(x.received + x.paid)}</td>
                    <td>
                      <b>{formatPKR(x.receivableDue + x.payableDue)}</b>
                    </td>
                    <td>
                      {x.receivableDue ? (
                        <span className="pill green">Receive</span>
                      ) : (
                        <span className="pill red">Pay</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PrintPreviewModal
        open={printOpen}
        title="Business Transaction Report"
        html={printableHtml}
        onClose={() => setPrintOpen(false)}
        onExportPdf={exportPdfHandler}
        onExportExcel={exportExcelHandler}
      />
    </section>
  );
};
