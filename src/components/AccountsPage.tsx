import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { AccountEntry, AccountEntryType } from '../types/erp';
import { cashBankBalances, formatPKR, outstandingTotals } from '../utils/calculations';

export const AccountsPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    settings,
    normalSales,
    purchases,
    accounts,
    creditPayments,
    saveStoreSettings,
    addAccountEntry,
    editAccountEntry,
    deleteAccountEntry,
    showToast,
  } = useErpData();

  const [openingCash, setOpeningCash] = useState(String(settings.openingCash || 0));
  const [openingBank, setOpeningBank] = useState(String(settings.openingBank || 0));

  const [atype, setAtype] = useState<AccountEntryType>('investment');
  const [aperson, setAperson] = useState('');
  const [adesc, setAdesc] = useState('');
  const [aamount, setAamount] = useState('');

  const [editingEntry, setEditingEntry] = useState<AccountEntry | null>(null);
  const [editPerson, setEditPerson] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editMethod, setEditMethod] = useState<'Cash' | 'Bank' | 'None'>('Cash');

  const [deletingEntry, setDeletingEntry] = useState<AccountEntry | null>(null);

  useEffect(() => {
    setOpeningCash(String(settings.openingCash || 0));
    setOpeningBank(String(settings.openingBank || 0));
  }, [settings.openingCash, settings.openingBank]);

  const funds = useMemo(
    () =>
      cashBankBalances({
        settings,
        sales: normalSales,
        purchases,
        accounts,
        creditPayments,
      }),
    [settings, normalSales, purchases, accounts, creditPayments]
  );

  const totals = useMemo(() => outstandingTotals(accounts), [accounts]);

  const handleSaveOpening = async () => {
    if (!isAdmin) return showToast('Only Admin can update opening balances.', false);
    await saveStoreSettings({
      openingCash: Math.max(0, Number(openingCash) || 0),
      openingBank: Math.max(0, Number(openingBank) || 0),
    });
    showToast('Opening balances saved.');
  };

  const handleSaveTransaction = async () => {
    const amt = Number(aamount);
    if (!Number.isFinite(amt) || amt <= 0) return showToast('Enter a valid amount.', false);
    if ((atype === 'payable' || atype === 'pay') && !aperson.trim()) {
      return showToast('Supplier / Party name is required.', false);
    }

    const method: 'Cash' | 'Bank' | 'None' =
      atype === 'bankIn' || atype === 'bankOut'
        ? 'Bank'
        : atype === 'payable'
          ? 'None'
          : 'Cash';

    await addAccountEntry({
      type: atype,
      person: aperson.trim(),
      desc: adesc.trim() || atype,
      amount: amt,
      method,
    });
    setAperson('');
    setAdesc('');
    setAamount('');
    showToast('Account transaction saved.');
  };

  return (
    <section id="accounts">
      <div className="page-title">
        <h2>Accounts &amp; Cash Management</h2>
        <span className="muted">Live Cash in Hand &amp; Bank balance</span>
      </div>

      <div className="money-flow">
        <div className="flow-card cash">
          <small>💵 Cash in Hand</small>
          <strong id="cashBalance">{formatPKR(funds.cash)}</strong>
          <div className="form-note">Current available cash</div>
        </div>
        <div className="flow-card bank">
          <small>🏦 Bank Balance</small>
          <strong id="bankBalance">{formatPKR(funds.bank)}</strong>
          <div className="form-note">Current bank balance</div>
        </div>
        <div className="flow-card">
          <small>📊 Total Available Funds</small>
          <strong id="totalFunds">{formatPKR(funds.cash + funds.bank)}</strong>
          <div className="form-note">Cash + Bank</div>
        </div>
      </div>

      <div className="cards">
        <div className="card">
          <small>Total Receivable</small>
          <strong id="aReceivable">{formatPKR(totals.receivable)}</strong>
        </div>
        <div className="card">
          <small>Total Payable</small>
          <strong id="aPayable">{formatPKR(totals.payable)}</strong>
        </div>
        <div className="card">
          <small>Net Outstanding</small>
          <strong id="aNetDue">{formatPKR(totals.receivable - totals.payable)}</strong>
        </div>
      </div>

      {isAdmin && (
        <div className="panel">
          <h3>Opening Balances</h3>
          <div className="row" style={{ marginTop: 12 }}>
            <input
              id="openingCash"
              type="number"
              min="0"
              step="0.01"
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
              placeholder="Opening Cash in Hand"
            />
            <input
              id="openingBank"
              type="number"
              min="0"
              step="0.01"
              value={openingBank}
              onChange={(e) => setOpeningBank(e.target.value)}
              placeholder="Opening Bank Balance"
            />
            <button type="button" className="btn blue" onClick={handleSaveOpening}>
              Save Opening Balances
            </button>
          </div>
          <div className="form-note">
            Use this once for the amount already available before you start recording transactions.
          </div>
        </div>
      )}

      <div className="panel">
        <h3>Record Account Transaction</h3>
        <div className="row" style={{ marginTop: 12 }}>
          <select
            id="atype"
            value={atype}
            onChange={(e) => setAtype(e.target.value as AccountEntryType)}
          >
            <option value="investment">Investment / Capital In</option>
            <option value="expense">Expense</option>
            <option value="payable">Payable — We owe supplier</option>
            <option value="pay">Pay Supplier</option>
            <option value="cashIn">Cash In</option>
            <option value="cashOut">Cash Out</option>
            <option value="bankIn">Bank In</option>
            <option value="bankOut">Bank Out</option>
            <option value="transferCashBank">Cash → Bank Transfer</option>
            <option value="transferBankCash">Bank → Cash Transfer</option>
          </select>
          <input
            id="aperson"
            value={aperson}
            onChange={(e) => setAperson(e.target.value)}
            placeholder="Customer / Supplier / Party (optional)"
          />
          <input
            id="adesc"
            value={adesc}
            onChange={(e) => setAdesc(e.target.value)}
            placeholder="Description / Reference"
          />
          <input
            id="aamount"
            type="number"
            min="0"
            step="0.01"
            value={aamount}
            onChange={(e) => setAamount(e.target.value)}
            placeholder="Amount PKR"
          />
        </div>
        <button
          type="button"
          className="btn green"
          style={{ marginTop: 10 }}
          onClick={handleSaveTransaction}
        >
          Save Transaction
        </button>
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Party</th>
              <th>Description</th>
              <th>Debit (Payable / Pay)</th>
              <th>Credit (Receivable / Receive)</th>
              <th>Cash/Bank</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="accountsTable">
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={8} className="muted">
                  No account entries yet.
                </td>
              </tr>
            ) : (
              accounts
                .slice()
                .reverse()
                .map((a) => {
                  const isCredit = [
                    'receivable',
                    'receive',
                    'investment',
                    'cashIn',
                    'bankIn',
                  ].includes(a.type);
                  const isDebit = ['payable', 'pay', 'expense', 'cashOut', 'bankOut'].includes(
                    a.type
                  );
                  const channel =
                    a.type === 'cashIn' || a.type === 'cashOut'
                      ? 'Cash'
                      : a.type === 'bankIn' || a.type === 'bankOut'
                        ? 'Bank'
                        : a.method && a.method !== 'None'
                          ? a.method
                          : '-';

                  return (
                    <tr key={a.id}>
                      <td>{a.date}</td>
                      <td>{a.type}</td>
                      <td>{a.person || '-'}</td>
                      <td>{a.desc || '-'}</td>
                      <td>
                        {isDebit ? <span className="debit">{formatPKR(a.amount)}</span> : '-'}
                      </td>
                      <td>
                        {isCredit ? <span className="credit">{formatPKR(a.amount)}</span> : '-'}
                      </td>
                      <td>{channel}</td>
                      <td className="action-cell">
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              className="btn light btn-sm"
                              onClick={() => {
                                setEditingEntry(a);
                                setEditPerson(a.person || '');
                                setEditDesc(a.desc || '');
                                setEditAmount(String(a.amount ?? 0));
                                setEditMethod(a.method || 'Cash');
                              }}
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
                  );
                })
            )}
          </tbody>
        </table>
      </div>

      {editingEntry && (
        <div className="modal open" onClick={() => setEditingEntry(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Edit Account Entry</h3>
              <button type="button" className="xbtn" onClick={() => setEditingEntry(null)}>
                ×
              </button>
            </div>
            <label>Amount (PKR)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
            />
            <label>Description / Reference</label>
            <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            {['receivable', 'payable', 'receive', 'pay'].includes(editingEntry.type) && (
              <>
                <label>Customer / Supplier / Party</label>
                <input value={editPerson} onChange={(e) => setEditPerson(e.target.value)} />
              </>
            )}
            <div className="actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn green"
                onClick={async () => {
                  const n = Number(editAmount);
                  if (!Number.isFinite(n) || n <= 0) return showToast('Invalid amount.', false);
                  await editAccountEntry(editingEntry, {
                    amount: n,
                    desc: editDesc,
                    person: editPerson,
                    method: editMethod,
                  });
                  setEditingEntry(null);
                  showToast('Account entry updated.');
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
              <h3>Delete Account Entry</h3>
              <button type="button" className="xbtn" onClick={() => setDeletingEntry(null)}>
                ×
              </button>
            </div>
            <p>
              Delete account entry <b>{deletingEntry.desc || deletingEntry.type}</b> (
              {formatPKR(deletingEntry.amount)})?
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  await deleteAccountEntry(deletingEntry);
                  setDeletingEntry(null);
                  showToast('Account entry deleted.');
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
    </section>
  );
};
