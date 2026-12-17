import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { type AuditLog, STORE_ID } from '../types/erp';

export const AuditLogsView: React.FC = () => {
  const { authReady, firebaseUser, isAdmin } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) return;

    const q = query(
      collection(db, 'auditLogs'),
      where('storeId', '==', STORE_ID),
      limit(200)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AuditLog, 'id'>),
          }))
          .sort((a, b) => (b.ts || 0) - (a.ts || 0));
        setLogs(rows);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );

    return () => unsub();
  }, [authReady, firebaseUser, isAdmin]);

  if (!isAdmin) {
    return (
      <div className="panel">
        <p className="muted">Audit logs are restricted to Store Administrators.</p>
      </div>
    );
  }

  const qLower = search.trim().toLowerCase();
  const filtered = logs.filter(
    (l) =>
      !qLower ||
      [l.action, l.module, l.summary, l.actorEmail, l.targetId]
        .join(' ')
        .toLowerCase()
        .includes(qLower)
  );

  return (
    <section>
      <div className="page-title">
        <div>
          <h2>📜 Security &amp; Audit Logs</h2>
          <span className="muted">
            Immutable Cloud Firestore trail of authentication, RBAC, stock, and financial actions.
          </span>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔎 Filter logs..."
          style={{ maxWidth: 280 }}
        />
      </div>

      <div className="panel tablewrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Actor</th>
              <th>Module</th>
              <th>Action</th>
              <th>Summary</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="muted">
                  Loading audit logs...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  No matching audit records found.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {new Date(l.ts).toLocaleString('en-PK')}
                  </td>
                  <td>{l.actorEmail}</td>
                  <td>
                    <span className="badge-type">{l.module}</span>
                  </td>
                  <td>
                    <b>{l.action}</b>
                  </td>
                  <td>{l.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
