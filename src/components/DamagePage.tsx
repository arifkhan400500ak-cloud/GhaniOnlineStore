import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { DamageRecord } from '../types/erp';
import { formatPKR } from '../utils/calculations';

export const DamagePage: React.FC = () => {
  const { isAdmin } = useAuth();
  const { mobiles, accessories, damages, addDamage, deleteDamage, showToast } = useErpData();

  const [damageType, setDamageType] = useState<'Accessory' | 'Mobile'>('Accessory');
  const [selectedMobileId, setSelectedMobileId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [deletingDamage, setDeletingDamage] = useState<DamageRecord | null>(null);

  const handleRecordDamage = async () => {
    const targetId = damageType === 'Mobile' ? selectedMobileId : selectedItemId;
    const qNum = Number(qty);
    if (!targetId) return showToast(`Please select a ${damageType.toLowerCase()}.`, false);
    if (!Number.isFinite(qNum) || qNum <= 0) {
      return showToast('Enter a valid damaged quantity.', false);
    }
    if (submitting) return;

    setSubmitting(true);
    try {
      await addDamage({
        type: damageType,
        targetId,
        q: Math.floor(qNum),
        reason,
      });
      setSelectedMobileId('');
      setSelectedItemId('');
      setQty('');
      setReason('');
      showToast('Damage recorded and good stock updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record damage.', false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="damage">
      <div className="page-title">
        <h2>Damage / Defective Stock</h2>
        <span className="muted">Automatic good-to-damaged stock adjustment</span>
      </div>

      <div className="panel">
        <div className="row">
          <select
            id="damageType"
            value={damageType}
            onChange={(e) => setDamageType(e.target.value as 'Accessory' | 'Mobile')}
          >
            <option value="Accessory">Accessory</option>
            <option value="Mobile">Mobile</option>
          </select>

          {damageType === 'Mobile' ? (
            <select
              id="dmobile"
              value={selectedMobileId}
              onChange={(e) => setSelectedMobileId(e.target.value)}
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
              id="ditem"
              value={selectedItemId}
              onChange={(e) => setSelectedItemId(e.target.value)}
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
            id="dqty"
            type="number"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="Damaged Qty"
          />
          <input
            id="dreason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason"
          />
        </div>

        <button
          type="button"
          className="btn red"
          style={{ marginTop: 10 }}
          disabled={submitting}
          onClick={handleRecordDamage}
        >
          {submitting ? 'Recording...' : 'Record Damage'}
        </button>
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Item</th>
              <th>Qty</th>
              <th>Value</th>
              <th>Reason</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody id="damages">
            {damages.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No damage records.
                </td>
              </tr>
            ) : (
              damages
                .slice()
                .reverse()
                .map((x) => (
                  <tr key={x.id}>
                    <td>{x.date}</td>
                    <td>
                      {x.item}
                      {x.imei ? ` (IMEI ${x.imei})` : ''}
                    </td>
                    <td>{x.q}</td>
                    <td>{formatPKR(x.value)}</td>
                    <td>{x.reason || '-'}</td>
                    <td>
                      {isAdmin ? (
                        <button
                          type="button"
                          className="btn red icon-delete"
                          title="Delete"
                          onClick={() => setDeletingDamage(x)}
                        >
                          🗑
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

      {deletingDamage && (
        <div className="modal open" onClick={() => setDeletingDamage(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Delete Damage Record</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setDeletingDamage(null)}
              >
                ×
              </button>
            </div>
            <p>
              Delete damage record for <b>{deletingDamage.item}</b> ({deletingDamage.q} pcs)? The
              damaged quantity will be returned to good stock.
            </p>
            <div className="actions">
              <button
                type="button"
                className="btn red"
                onClick={async () => {
                  await deleteDamage(deletingDamage);
                  setDeletingDamage(null);
                  showToast('Damage record deleted & stock restored.');
                }}
              >
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setDeletingDamage(null)}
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
