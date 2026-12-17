import React, { useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { AccountEntry } from '../types/erp';
import { accountBalances, formatPKR, outstandingTotals } from '../utils/calculations';
import {
  buildPrintableReportHtml,
  escapeHtml,
  exportToExcel,
  exportToPdf,
} from '../utils/exportHelpers';
import { PrintPreviewModal } from './ReceiptModal';

export const ReceivablePage: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    settings,
    accounts,
    addAccountEntry,
    editAccountEntry,
    deleteAccountEntry,
    deleteReceivableParty,
    showToast,
  } = useErpData();

  const [rvPerson, setRvPerson] = useState('');
  const [rvDesc, setRvDesc] = useState('');
  const [rvAmount, setRvAmount] = useState('');
  const [rvMethod, setRvMethod] = useState<'Cash' | 'Bank' | 'None'>('Cash');

  const [rpPerson, setRpPerson] = useState('');
  const [rpDesc, setRpDesc] = useState('');
  const [rpAmount, setRpAmount] = useState('');
  const [rpMethod, setRpMethod] = useState<'Cash' | 'Bank'>('Cash');

  const [editingEntry, setEditingEntry] = useState<AccountEntry | null>(null);
  const [editPerson, setEditPerson] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editMethod, setEditMethod] = useState<'Cash' | 'Bank' | 'None'>('Cash');

  const [deletingEntry, setDeletingEntry] = useState<AccountEntry | null>(null);
  const [deletingParty, setDeletingParty] = useState<string | null>(null);
  const [printModal, setPrintModal] = useState<{ title: string; html: string } | null>(null);

  const rpAmountRef = useRef<HTMLInputElement | null>(null);

  const balances = useMemo(() => accountBalances(accounts), [accounts]);
  const totals = useMemo(() => outstandingTotals(accounts), [accounts]);
  const rvBalances = useMemo(
    () => balances.filter((x) => x.receivable || x.received),
    [balances]
  );
  const rvReceivedTotal = useMemo(
    () => rvBalances.reduce((a, x) => a + x.received, 0),
    [rvBalances]
  );
  const partyNames = useMemo(
    () => [...new Set(balances.map((x) => x.person).filter(Boolean))],
    [balances]
  );

  const rvEntries = useMemo(
    () => accounts.filter((a) => a.type === 'receivable').slice().reverse(),
    [accounts]
  );
  const rvHistory = useMemo(
    () => accounts.filter((a) => a.type === 'receive').slice().reverse(),
    [accounts]
  );

  const handleSaveReceivable = async () => {
    const p = rvPerson.trim();
    const amt = Number(rvAmount);
    if (!p) return showToast('Customer / Party name is required.', false);
    if (!Number.isFinite(amt) || amt <= 0) return showToast('Enter a valid amount.', false);
    await addAccountEntry({
      type: 'receivable',
      person: p,
      desc: rvDesc.trim() || 'Receivable',
      amount: amt,
      method: rvMethod,
    });
    setRvPerson('');
    setRvDesc('');
    setRvAmount('');
    showToast('Receivable saved.');
  };

  const handleSaveReceivePayment = async () => {
    const p = rpPerson.trim();
    const amt = Number(rpAmount);
    if (!p) return showToast('Customer / Party name is required.', false);
    if (!Number.isFinite(amt) || amt <= 0) return showToast('Enter a valid payment amount.', false);
    await addAccountEntry({
      type: 'receive',
      person: p,
      desc: rpDesc.trim() || 'Payment received',
      amount: amt,
      method: rpMethod,
    });
    setRpPerson('');
    setRpDesc('');
    setRpAmount('');
    showToast('Payment received.');
  };

  const openPrintReport = () => {
    const rows = rvBalances
      .map(
        (x) =>
          `<tr><td>${escapeHtml(x.person)}</td><td>${escapeHtml(
            formatPKR(x.receivable)
          )}</td><td>${escapeHtml(formatPKR(x.received))}</td><td>${escapeHtml(
            formatPKR(x.receivableDue)
          )}</td><td>${x.receivableDue > 0 ? 'Pending' : 'Cleared'}</td></tr>`
      )
      .join('');
    const html = buildPrintableReportHtml(
      'Receivable Report',
      `<h2>Receivable Report</h2>
      <div class="summary">
        <div class="box">Total Receivable<b>${escapeHtml(formatPKR(totals.receivable))}</b></div>
        <div class="box">Total Received<b>${escapeHtml(formatPKR(rvReceivedTotal))}</b></div>
        <div class="box">Total Remaining<b>${escapeHtml(formatPKR(totals.receivable))}</b></div>
      </div>
      <table><thead><tr><th>Party</th><th>Receivable</th><th>Received</th><th>Remaining</th><th>Status</th></tr></thead><tbody>${
        rows || '<tr><td colspan="5">No receivables.</td></tr>'
      }</tbody></table>`,
      settings.storeName
    );
    setPrintModal({ title: 'Receivable Report', html });
  };

  const downloadPdf = () => {
    exportToPdf(
      `ghani-receivables-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Receivable Report',
      ['Party', 'Receivable', 'Received', 'Remaining', 'Status'],
      rvBalances.map((x) => [
        x.person,
        formatPKR(x.receivable),
        formatPKR(x.received),
        formatPKR(x.receivableDue),
        x.receivableDue > 0 ? 'Pending' : 'Cleared',
      ]),
      [
        { label: 'Total Receivable', value: formatPKR(totals.receivable) },
        { label: 'Total Received', value: formatPKR(rvReceivedTotal) },
      ],
      settings.storeName
    );
  };

  const downloadExcel = () => {
    exportToExcel(
      `ghani-receivables-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Receivables',
      ['Party', 'Receivable', 'Received', 'Remaining', 'Status'],
      rvBalances.map((x) => [
        x.person,
        x.receivable,
        x.received,
        x.receivableDue,
        x.receivableDue > 0 ? 'Pending' : 'Cleared',
      ])
    );
  };

  const openEditModal = (a: AccountEntry) => {
    setEditingEntry(a);
    setEditPerson(a.person || '');
    setEditDesc(a.desc || '');
    setEditAmount(String(a.amount ?? 0));
    setEditMethod(a.method || 'Cash');
  };

  return (
    <section id="receivable">
      <div className="page-title">
        <h2>Receivable / Receive Payment</h2>
        <span className="muted">Customers owe us • Separate from Payable</span>
      </div>

      <div className="stock-kpis">
        <div className="stock-kpi">
          <small>Total Receivable</small>
          <strong id="rvTotal" className="credit">
            {formatPKR(totals.receivable)}
          </strong>
        </div>
        <div className="stock-kpi">
          <small>Total Received</small>
          <strong id="rvReceivedTotal">{formatPKR(rvReceivedTotal)}</strong>
        </div>
        <div className="stock-kpi">
          <small>Total Remaining</small>
          <strong id="rvRemainingTotal" className="danger">
            {formatPKR(totals.receivable)}
          </strong>
        </div>
      </div>

      <datalist id="rvPartyList">
        {partyNames.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      <div className="panel">
        <h3>➕ New Receivable</h3>
        <div className="row" style={{ marginTop: 12 }}>
          <input
            id="rvPerson"
            value={rvPerson}
            onChange={(e) => setRvPerson(e.target.value)}
            placeholder="Customer / Party Name"
            list="rvPartyList"
          />
          <input
            id="rvDesc"
            value={rvDesc}
            onChange={(e) => setRvDesc(e.target.value)}
            placeholder="Description / Reference (optional)"
          />
          <input
            id="rvAmount"
            type="number"
            min="0"
            step="0.01"
            value={rvAmount}
            onChange={(e) => setRvAmount(e.target.value)}
            placeholder="Amount PKR"
          />
          <select
            id="rvMethod"
            value={rvMethod}
            onChange={(e) => setRvMethod(e.target.value as 'Cash' | 'Bank' | 'None')}
          >
            <option value="Cash">Given from Cash</option>
            <option value="Bank">Given from Bank</option>
            <option value="None">Not from Cash/Bank (no balance effect)</option>
          </select>
        </div>
        <div className="form-note">
          Record here when a customer is given goods on credit. If you select Cash/Bank, the amount
          is automatically deducted from the Cash/Bank balance — no separate entry needed.
        </div>
        <button
          type="button"
          className="btn green"
          style={{ marginTop: 10 }}
          onClick={handleSaveReceivable}
        >
          Save Receivable
        </button>
      </div>

      <div className="panel">
        <h3>💵 Receive Payment</h3>
        <div className="row" style={{ marginTop: 12 }}>
          <input
            id="rpPerson"
            value={rpPerson}
            onChange={(e) => setRpPerson(e.target.value)}
            placeholder="Customer / Party Name"
            list="rvPartyList"
          />
          <input
            id="rpDesc"
            value={rpDesc}
            onChange={(e) => setRpDesc(e.target.value)}
            placeholder="Description / Reference (optional)"
          />
          <input
            ref={rpAmountRef}
            id="rpAmount"
            type="number"
            min="0"
            step="0.01"
            value={rpAmount}
            onChange={(e) => setRpAmount(e.target.value)}
            placeholder="Amount Received PKR"
          />
          <select
            id="rpMethod"
            value={rpMethod}
            onChange={(e) => setRpMethod(e.target.value as 'Cash' | 'Bank')}
          >
            <option value="Cash">Cash</option>
            <option value="Bank">Bank</option>
          </select>
        </div>
        <div className="form-note">Record here when a customer pays an old or new receivable.</div>
        <button
          type="button"
          className="btn blue"
          style={{ marginTop: 10 }}
          onClick={handleSaveReceivePayment}
        >
          Receive Payment
        </button>
      </div>

      <div className="panel tablewrap">
        <div className="section-label">
          <h3 style={{ margin: 0 }}>📒 Outstanding Receivables</h3>
          <div className="actions">
            <button type="button" className="btn light btn-sm" onClick={openPrintReport}>
              🖨 Print Receivable Report
            </button>
            <button type="button" className="btn green btn-sm" onClick={downloadPdf}>
              📄 PDF
            </button>
            <button type="button" className="btn light btn-sm" onClick={downloadExcel}>
              📊 Excel
            </button>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Party</th>
              <th>Receivable</th>
              <th>Received</th>
              <th>Remaining</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="rvOutstandingTable">
            {rvBalances.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 16 }}>
                  No receivables yet.
                </td>
              </tr>
            ) : (
              rvBalances.map((x) => (
                <tr key={x.person}>
                  <td>
                    <b>{x.person}</b>
                  </td>
                  <td className="credit">{formatPKR(x.receivable)}</td>
                  <td>{formatPKR(x.received)}</td>
                  <td className={x.receivableDue > 0 ? 'danger' : 'ok'}>
                    <b>{formatPKR(x.receivableDue)}</b>
                  </td>
                  <td>
                    {x.receivableDue > 0 ? (
                      <span className="pill green">Pending</span>
                    ) : (
                      <span className="pill amber">Cleared</span>
                    )}
                  </td>
                  <td className="action-cell">
                    <button
                      type="button"
                      className="btn blue btn-sm"
                      onClick={() => {
                        setRpPerson(x.person);
                        rpAmountRef.current?.focus();
                      }}
                    >
                      ➕ Add Payment
                    </button>{' '}
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn red btn-sm"
                        onClick={() => setDeletingParty(x.person)}
                      >
                        🗑 Delete All
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="panel tablewrap">
        <h3>🧾 Receivable Entries</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Party</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Given From</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="rvEntriesTable">
            {rvEntries.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 16 }}>
                  No receivable entries yet.
                </td>
              </tr>
            ) : (
              rvEntries.map((a) => (
                <tr key={a.id}>
                  <td>{a.date}</td>
                  <td>{a.person || '-'}</td>
                  <td>{a.desc || '-'}</td>
                  <td className="credit">{formatPKR(a.amount)}</td>
                  <td>{a.method === 'None' ? '—' : a.method || 'Cash'}</td>
                  <td className="action-cell">
                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          className="btn light btn-sm"
                          onClick={() => openEditModal(a)}
                        >
                          ✏️ Edit
                        </button>{' '}
                        <button
                          type="button"
                          className="btn red btn-sm"
                          onClick={() => setDeletingEntry(a)}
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

      <div className="panel tablewrap">
        <h3>💳 Receive Payment History</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Party</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Method</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="rvHistoryTable">
            {rvHistory.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 16 }}>
                  No payments received yet.
                </td>
              </tr>
            ) : (
              rvHistory.map((a) => (
                <tr key={a.id}>
                  <td>{a.date}</td>
                  <td>{a.person || '-'}</td>
                  <td>{a.desc || '-'}</td>
                  <td className="credit">{formatPKR(a.amount)}</td>
                  <td>{a.method || 'Cash'}</td>
                  <td className="action-cell">
                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          className="btn light btn-sm"
                          onClick={() => openEditModal(a)}
                        >
                          ✏️ Edit
                        </button>{' '}
                        <button
                          type="button"
                          className="btn red btn-sm"
                          onClick={() => setDeletingEntry(a)}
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

      {editingEntry && (
        <div className="modal open" onClick={() => setEditingEntry(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Edit Entry</h3>
              <button type="button" className="xbtn" onClick={() => setEditingEntry(null)}>
                ×
              </button>
            </div>
            <label>Customer / Party</label>
            <input value={editPerson} onChange={(e) => setEditPerson(e.target.value)} />
            <label>Description</label>
            <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            <label>Amount (PKR)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
            />
            <label>Method</label>
            <select
              value={editMethod}
              onChange={(e) => setEditMethod(e.target.value as 'Cash' | 'Bank' | 'None')}
            >
              <option value="Cash">Cash</option>
              <option value="Bank">Bank</option>
              {editingEntry.type === 'receivable' && <option value="None">None</option>}
            </select>
            <div className="actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn green"
                onClick={async () => {
                  const n = Number(editAmount);
                  if (!editPerson.trim()) return showToast('Party name is required.', false);
                  if (!Number.isFinite(n) || n <= 0) return showToast('Invalid amount.', false);
                  await editAccountEntry(editingEntry, {
                    person: editPerson,
                    desc: editDesc,
                    amount: n,
                    method: editMethod,
                  });
                  setEditingEntry(null);
                  showToast('Entry updated.');
                }}
              >
                Save Changes
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setEditingEntry(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingEntry && (
        <div className="modal open" onClick={() => setDeletingEntry(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Entry</h3>
              <button type="button" className="xbtn" onClick={() => setDeletingEntry(null)}>
                ×
              </button>
            </div>
            <p>
              Delete entry <b>{deletingEntry.desc || deletingEntry.type}</b> (
              {formatPKR(deletingEntry.amount)})?
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  await deleteAccountEntry(deletingEntry);
                  setDeletingEntry(null);
                  showToast('Entry deleted.');
                }}
              >
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingEntry(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingParty && (
        <div className="modal open" onClick={() => setDeletingParty(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Party Receivables</h3>
              <button type="button" className="xbtn" onClick={() => setDeletingParty(null)}>
                ×
              </button>
            </div>
            <p>
              Delete ALL receivable &amp; receive-payment entries for <b>{deletingParty}</b>?
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  await deleteReceivableParty(deletingParty);
                  setDeletingParty(null);
                  showToast('Receivable party entries deleted.');
                }}
              >
                🗑 Delete All
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingParty(null)}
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
          onExportPdf={downloadPdf}
          onExportExcel={downloadExcel}
        />
      )}
    </section>
  );
};
