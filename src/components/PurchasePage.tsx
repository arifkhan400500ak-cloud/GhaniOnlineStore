import React, { useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { PaymentMethod, PurchaseRecord } from '../types/erp';
import { formatPKR } from '../utils/calculations';

export const PurchasePage: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    mobiles,
    accessories,
    purchases,
    addPurchase,
    editPurchase,
    deletePurchase,
    showToast,
  } = useErpData();

  const [purchaseType, setPurchaseType] = useState<'Mobile' | 'Accessory'>('Mobile');
  const [selectedMobileId, setSelectedMobileId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('Cash');
  const [supplier, setSupplier] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [editUnitCostInput, setEditUnitCostInput] = useState('');
  const [deletingPurchase, setDeletingPurchase] = useState<PurchaseRecord | null>(null);

  const totals = useMemo(() => {
    const mobilePurchases = purchases
      .filter((x) => (x.type || 'Accessory') === 'Mobile')
      .reduce((a, x) => a + (Number(x.amount) || 0), 0);
    const accessoryPurchases = purchases
      .filter((x) => (x.type || 'Accessory') !== 'Mobile')
      .reduce((a, x) => a + (Number(x.amount) || 0), 0);
    return {
      mobilePurchases,
      accessoryPurchases,
      allPurchases: mobilePurchases + accessoryPurchases,
    };
  }, [purchases]);

  const handleRecordPurchase = async () => {
    const targetId = purchaseType === 'Mobile' ? selectedMobileId : selectedItemId;
    const qNum = Number(qty);
    const costNum = Number(unitCost);

    if (!targetId) {
      return showToast(`Please select a ${purchaseType.toLowerCase()}.`, false);
    }
    if (!Number.isFinite(qNum) || qNum <= 0) {
      return showToast('Enter a valid quantity.', false);
    }
    if (!Number.isFinite(costNum) || costNum < 0) {
      return showToast('Enter a valid cost per unit.', false);
    }
    if (payment === 'Credit' && !supplier.trim()) {
      return showToast('Supplier name is required for Credit / Payable purchase.', false);
    }
    if (submitting) return;

    setSubmitting(true);
    try {
      await addPurchase({
        type: purchaseType,
        targetId,
        q: Math.floor(qNum),
        unitCost: costNum,
        payment,
        supplier: payment === 'Credit' ? supplier : undefined,
      });
      setSelectedMobileId('');
      setSelectedItemId('');
      setQty('1');
      setUnitCost('');
      setSupplier('');
      showToast('Purchase recorded and inventory stock updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record purchase.', false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="purchase">
      <div className="page-title">
        <h2>Purchases</h2>
        <span className="muted">Separate Mobile &amp; Accessories purchases</span>
      </div>

      <div className="panel">
        <div className="stock-kpis">
          <div className="stock-kpi">
            <small>Mobile Purchases</small>
            <strong id="mobilePurchaseTotal">{formatPKR(totals.mobilePurchases)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Accessories Purchases</small>
            <strong id="accessoryPurchaseTotal">{formatPKR(totals.accessoryPurchases)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Total Purchases</small>
            <strong id="allPurchaseTotal">{formatPKR(totals.allPurchases)}</strong>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="row">
          <select
            id="purchaseType"
            value={purchaseType}
            onChange={(e) => setPurchaseType(e.target.value as 'Mobile' | 'Accessory')}
          >
            <option value="Mobile">📱 Mobile Purchase</option>
            <option value="Accessory">🎧 Accessories Purchase</option>
          </select>

          {purchaseType === 'Mobile' ? (
            <select
              id="pmobile"
              value={selectedMobileId}
              onChange={(e) => {
                setSelectedMobileId(e.target.value);
                const m = mobiles.find((x) => x.id === e.target.value);
                if (m) setUnitCost(String(m.cost ?? ''));
              }}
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
              id="pitem"
              value={selectedItemId}
              onChange={(e) => {
                setSelectedItemId(e.target.value);
                const a = accessories.find((x) => x.id === e.target.value);
                if (a) setUnitCost(String(a.cost ?? ''));
              }}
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
            id="pqty"
            type="number"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="Qty"
          />
          <input
            id="pcost"
            type="number"
            min="0"
            step="0.01"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder="Cost per unit"
          />
          <select
            id="ppayment"
            value={payment}
            onChange={(e) => setPayment(e.target.value as PaymentMethod)}
          >
            <option value="Cash">Cash</option>
            <option value="Bank">Bank</option>
            <option value="Credit">Credit / Payable</option>
          </select>

          {payment === 'Credit' && (
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Supplier / Party Name (required)"
            />
          )}
        </div>

        <div className="form-note">
          Select the existing mobile model from Inventory. For a new model/IMEI, add it first from
          Inventory.
        </div>
        <button
          type="button"
          className="btn"
          style={{ marginTop: 10 }}
          disabled={submitting}
          onClick={handleRecordPurchase}
        >
          {submitting ? 'Recording...' : 'Record Purchase'}
        </button>
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Purchase Type</th>
              <th>Item / Model</th>
              <th>IMEI</th>
              <th>Qty</th>
              <th>Payment</th>
              <th>Amount</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="purchases">
            {purchases.length === 0 ? (
              <tr>
                <td colSpan={8} className="muted">
                  No purchases yet.
                </td>
              </tr>
            ) : (
              purchases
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
                    <td>{formatPKR(x.amount)}</td>
                    <td className="action-cell">
                      {isAdmin ? (
                        <>
                          <button
                            type="button"
                            className="btn light btn-sm"
                            onClick={() => {
                              setEditingPurchase(x);
                              const u = (Number(x.q) || 1) > 0 ? Number(x.amount) / Number(x.q) : 0;
                              setEditUnitCostInput(String(u));
                            }}
                          >
                            ✏️ Edit
                          </button>{' '}
                          <button
                            type="button"
                            className="btn red btn-sm"
                            onClick={() => setDeletingPurchase(x)}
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

      {editingPurchase && (
        <div className="modal open" onClick={() => setEditingPurchase(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Edit Purchase Cost</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setEditingPurchase(null)}
              >
                ×
              </button>
            </div>
            <p className="muted" style={{ marginTop: 0 }}>
              {editingPurchase.item} (Qty: {editingPurchase.q})
            </p>
            <label>Purchase Cost / Unit (PKR)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={editUnitCostInput}
              onChange={(e) => setEditUnitCostInput(e.target.value)}
            />
            <div className="actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn green"
                onClick={async () => {
                  const unit = Number(editUnitCostInput);
                  if (!Number.isFinite(unit) || unit < 0) {
                    return showToast('Invalid purchase cost.', false);
                  }
                  await editPurchase(editingPurchase, unit);
                  setEditingPurchase(null);
                  showToast('Purchase updated.');
                }}
              >
                Save Changes
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setEditingPurchase(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingPurchase && (
        <div className="modal open" onClick={() => setDeletingPurchase(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Purchase Record</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setDeletingPurchase(null)}
              >
                ×
              </button>
            </div>
            <p>
              Delete purchase record for <b>{deletingPurchase.item}</b> ({deletingPurchase.q} pcs)?
              Stock and linked payable will be reversed.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  await deletePurchase(deletingPurchase);
                  setDeletingPurchase(null);
                  showToast('Purchase deleted & stock reversed.');
                }}
              >
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingPurchase(null)}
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
