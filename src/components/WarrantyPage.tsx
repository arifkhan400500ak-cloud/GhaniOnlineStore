import React, { useMemo, useState } from 'react';
import { useErpData } from '../contexts/ErpDataContext';
import type { SaleRecord } from '../types/erp';
import {
  DAY_MS,
  buildWhatsAppPurchaseMessage,
  cleanPhone,
  normalizeName,
  saleTs,
  warrantyLabel,
} from '../utils/calculations';

export const WarrantyPage: React.FC = () => {
  const {
    sales,
    claims,
    settings,
    phoneLookup,
    saveCustomerPhone,
    addWarrantyClaim,
    toggleClaimStatus,
    showToast,
  } = useErpData();

  const [wSearch, setWSearch] = useState('');
  const [claimSale, setClaimSale] = useState<SaleRecord | null>(null);
  const [claimIssue, setClaimIssue] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);

  const [waSale, setWaSale] = useState<SaleRecord | null>(null);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waBusy, setWaBusy] = useState(false);

  const { rows, activeCount, soonCount, pendingClaimsCount } = useMemo(() => {
    const q = wSearch.toLowerCase().trim();
    const t = Date.now();
    const all = sales.filter((x) => Number(x.wDays) > 0);
    let active = 0;
    let soon = 0;

    const computed = [...all]
      .sort((a, b) => saleTs(b) - saleTs(a))
      .filter(
        (x) =>
          !q ||
          [x.item, x.imei, x.customer].join(' ').toLowerCase().includes(q)
      )
      .map((x) => {
        const end = saleTs(x) + Number(x.wDays) * DAY_MS;
        const left = Math.ceil((end - t) / DAY_MS);
        if (left > 0) {
          active++;
          if (left <= 7) soon++;
        }
        return { sale: x, end, left };
      });

    const pend = claims.filter((c) => c.status === 'Pending').length;
    return { rows: computed, activeCount: active, soonCount: soon, pendingClaimsCount: pend };
  }, [sales, claims, wSearch]);

  const claimsList = useMemo(() => [...claims].reverse(), [claims]);

  const getSalePhone = (s: SaleRecord) => {
    if (s.phone && cleanPhone(s.phone).length >= 6) return cleanPhone(s.phone);
    const k = normalizeName(s.customer);
    return k && phoneLookup[k] ? phoneLookup[k] : '';
  };

  const openWaLink = (ph: string, sale: SaleRecord) => {
    const msg = buildWhatsAppPurchaseMessage([sale], settings.storeName);
    const url = `https://wa.me/${ph}?text=${encodeURIComponent(msg)}`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleResendWa = (sale: SaleRecord) => {
    const ph = getSalePhone(sale);
    if (ph) {
      openWaLink(ph, sale);
    } else {
      setWaSale(sale);
      setWaPhoneInput('');
    }
  };

  const handleSendWaWithPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waSale) return;
    const cleaned = cleanPhone(waPhoneInput);
    setWaBusy(true);
    try {
      if (cleaned.length >= 6 && waSale.customer && waSale.customer !== 'Walk-in Customer') {
        await saveCustomerPhone(waSale.customer, cleaned);
      }
      openWaLink(cleaned, waSale);
      setWaSale(null);
      setWaPhoneInput('');
    } finally {
      setWaBusy(false);
    }
  };

  const handleSaveClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimSale) return;
    const issue = claimIssue.trim();
    if (!issue) {
      showToast('Please describe the warranty claim or problem.', false);
      return;
    }
    setClaimBusy(true);
    try {
      await addWarrantyClaim(claimSale.id, issue);
      setClaimSale(null);
      setClaimIssue('');
    } finally {
      setClaimBusy(false);
    }
  };

  return (
    <section id="warranty" className="page active">
      <div className="page-title">
        <h2>🛡️ Warranty &amp; Claims</h2>
        <span className="muted" id="wSummary">
          Active: {activeCount} • Expiring in 7 days: {soonCount} • Pending claims: {pendingClaimsCount}
        </span>
      </div>

      <div className="panel">
        <input
          id="wSearch"
          value={wSearch}
          onChange={(e) => setWSearch(e.target.value)}
          placeholder="🔎 Search by IMEI, model or customer..."
        />
        <div className="form-note">
          Warranty is selected on the Sale or POS screen. Only sales with a warranty appear here.
        </div>
        <div className="tablewrap" style={{ marginTop: 10 }}>
          <table>
            <thead>
              <tr>
                <th>Sale Date</th>
                <th>Item</th>
                <th>IMEI</th>
                <th>Customer</th>
                <th>Phone</th>
                <th>Warranty</th>
                <th>Expires</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody id="wBody">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="muted">
                    No warranty sales found.
                  </td>
                </tr>
              ) : (
                rows.map(({ sale, end, left }) => (
                  <tr key={sale.id}>
                    <td>{sale.date}</td>
                    <td>{sale.item}</td>
                    <td>{sale.imei || '-'}</td>
                    <td>{sale.customer || 'Walk-in'}</td>
                    <td>{sale.phone || getSalePhone(sale) || '-'}</td>
                    <td>{warrantyLabel(Number(sale.wDays))}</td>
                    <td>{new Date(end).toLocaleDateString('en-PK')}</td>
                    <td>
                      {left > 0 ? (
                        <span className={`pill ${left <= 7 ? 'amber' : 'green'}`}>
                          {left} days left
                        </span>
                      ) : (
                        <span className="pill red">Expired</span>
                      )}
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          type="button"
                          className="btn green btn-sm"
                          onClick={() => handleResendWa(sale)}
                        >
                          📲 WhatsApp
                        </button>
                        <button
                          type="button"
                          className="btn light btn-sm"
                          onClick={() => {
                            setClaimSale(sale);
                            setClaimIssue('');
                          }}
                        >
                          + Claim
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <h3>🔧 Claims</h3>
        <div className="tablewrap" style={{ marginTop: 10 }}>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Item</th>
                <th>IMEI</th>
                <th>Problem</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="wClaims">
              {claimsList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    No claims.
                  </td>
                </tr>
              ) : (
                claimsList.map((c) => {
                  const sl = sales.find((x) => x.id === c.saleId);
                  return (
                    <tr key={c.id}>
                      <td>{c.date}</td>
                      <td>{sl?.item || '-'}</td>
                      <td>{sl?.imei || '-'}</td>
                      <td>{c.issue}</td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${c.status === 'Pending' ? 'red' : 'green'}`}
                          onClick={() => toggleClaimStatus(c)}
                        >
                          {c.status}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Claim Modal */}
      {claimSale && (
        <div className="modal open" aria-hidden="false">
          <div className="modalbox">
            <div className="modalhead">
              <h3>🔧 New Warranty Claim</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setClaimSale(null)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveClaim}>
              <div className="form-note" style={{ marginBottom: 10 }}>
                <b>{claimSale.item}</b>
                {claimSale.imei ? ` • IMEI: ${claimSale.imei}` : ''}
                {claimSale.customer ? ` • ${claimSale.customer}` : ''}
              </div>
              <label>Describe the claim / problem *</label>
              <textarea
                rows={3}
                value={claimIssue}
                onChange={(e) => setClaimIssue(e.target.value)}
                placeholder="e.g. Display touch issue, battery draining, charging port..."
                required
                autoFocus
              />
              <div className="actions" style={{ marginTop: 12 }}>
                <button type="submit" className="btn green" disabled={claimBusy}>
                  {claimBusy ? 'Saving...' : 'Save Claim'}
                </button>
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setClaimSale(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Phone Modal when phone missing */}
      {waSale && (
        <div className="modal open" aria-hidden="false">
          <div className="modalbox">
            <div className="modalhead">
              <h3>📲 Customer WhatsApp Number</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setWaSale(null)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSendWaWithPhone}>
              <div className="form-note" style={{ marginBottom: 10 }}>
                Enter customer WhatsApp number (e.g. 03001234567), or leave blank to choose a contact directly in WhatsApp.
              </div>
              <label>WhatsApp Number</label>
              <input
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value)}
                placeholder="03001234567"
                autoFocus
              />
              <div className="actions" style={{ marginTop: 12 }}>
                <button type="submit" className="btn green" disabled={waBusy}>
                  📲 Open WhatsApp
                </button>
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setWaSale(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
