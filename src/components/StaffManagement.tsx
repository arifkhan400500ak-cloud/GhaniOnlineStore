import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { db, handleFirestoreError, logAuditEvent, OperationType } from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  type ModulePermissionKey,
  PERMISSION_LABELS,
  type PermissionMap,
  type StaffInvite,
  STORE_ID,
  type UserProfile,
  type UserRole,
} from '../types/erp';

const PERMISSION_KEYS = Object.keys(PERMISSION_LABELS) as ModulePermissionKey[];

const PRESETS: Record<string, { label: string; role: UserRole; perms: PermissionMap }> = {
  cashier: {
    label: 'POS & Sales Cashier',
    role: 'staff',
    perms: {
      dashboard: true,
      inventory: false,
      pos: true,
      sales: true,
      credit: true,
      purchases: false,
      damage: false,
      receivables: false,
      accounts: false,
      warranty: true,
      reports: false,
      rateList: true,
      backupMigration: false,
      settings: false,
    },
  },
  inventory: {
    label: 'Inventory & Purchase Clerk',
    role: 'staff',
    perms: {
      dashboard: true,
      inventory: true,
      pos: false,
      sales: false,
      credit: false,
      purchases: true,
      damage: true,
      receivables: false,
      accounts: false,
      warranty: true,
      reports: false,
      rateList: true,
      backupMigration: false,
      settings: false,
    },
  },
  khata: {
    label: 'Khata & Accounts Staff',
    role: 'staff',
    perms: {
      dashboard: true,
      inventory: false,
      pos: true,
      sales: true,
      credit: true,
      purchases: false,
      damage: false,
      receivables: true,
      accounts: true,
      warranty: false,
      reports: true,
      rateList: true,
      backupMigration: false,
      settings: false,
    },
  },
  admin: {
    label: 'Full Store Admin',
    role: 'admin',
    perms: { ...DEFAULT_ADMIN_PERMISSIONS },
  },
};

export const StaffManagement: React.FC = () => {
  const { authReady, firebaseUser, isAdmin } = useAuth();
  const { showToast } = useErpData();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editingInvite, setEditingInvite] = useState<StaffInvite | null>(null);

  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<UserRole>('staff');
  const [activeInput, setActiveInput] = useState(true);
  const [permsInput, setPermsInput] = useState<PermissionMap>({ ...DEFAULT_STAFF_PERMISSIONS });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) return;

    const usersQuery = query(
      collection(db, 'users'),
      where('storeId', '==', STORE_ID),
      limit(100)
    );
    const invitesQuery = query(
      collection(db, 'staffInvites'),
      where('storeId', '==', STORE_ID),
      limit(100)
    );

    const unsubUsers = onSnapshot(
      usersQuery,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        setInvites(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StaffInvite, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staffInvites')
    );

    return () => {
      unsubUsers();
      unsubInvites();
    };
  }, [authReady, firebaseUser, isAdmin]);

  if (!isAdmin) {
    return (
      <div className="panel">
        <p className="muted">Only Store Administrators can manage staff accounts and permissions.</p>
      </div>
    );
  }

  const openNewInviteModal = () => {
    setEditingUser(null);
    setEditingInvite(null);
    setEmailInput('');
    setNameInput('');
    setRoleInput('staff');
    setActiveInput(true);
    setPermsInput({ ...DEFAULT_STAFF_PERMISSIONS });
    setFormError('');
    setModalOpen(true);
  };

  const openEditUserModal = (user: UserProfile) => {
    setEditingUser(user);
    setEditingInvite(null);
    setEmailInput(user.email);
    setNameInput(user.displayName);
    setRoleInput(user.role);
    setActiveInput(user.active);
    setPermsInput({ ...DEFAULT_STAFF_PERMISSIONS, ...user.permissions });
    setFormError('');
    setModalOpen(true);
  };

  const openEditInviteModal = (inv: StaffInvite) => {
    setEditingUser(null);
    setEditingInvite(inv);
    setEmailInput(inv.email);
    setNameInput(inv.displayName);
    setRoleInput(inv.role);
    setActiveInput(inv.active);
    setPermsInput({ ...DEFAULT_STAFF_PERMISSIONS, ...inv.permissions });
    setFormError('');
    setModalOpen(true);
  };

  const applyPreset = (key: string) => {
    const preset = PRESETS[key];
    if (!preset) return;
    setRoleInput(preset.role);
    setPermsInput({ ...preset.perms });
  };

  const handleRoleChange = (role: UserRole) => {
    setRoleInput(role);
    if (role === 'admin') {
      setPermsInput({ ...DEFAULT_ADMIN_PERMISSIONS });
    }
  };

  const togglePerm = (key: ModulePermissionKey) => {
    setPermsInput((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setFormError('');

    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanName = nameInput.trim();
    if (!cleanName || cleanName.length > 80) {
      setFormError('Display name is required (max 80 characters).');
      return;
    }
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanEmail)) {
      setFormError('Enter a valid Google email address.');
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL && (!activeInput || roleInput !== 'admin')) {
      setFormError('Primary owner account must remain an active Admin.');
      return;
    }

    setSaving(true);
    const finalPerms = roleInput === 'admin' ? { ...DEFAULT_ADMIN_PERMISSIONS } : { ...permsInput };

    try {
      if (editingUser) {
        await updateDoc(doc(db, 'users', editingUser.uid), {
          displayName: cleanName,
          role: roleInput,
          active: activeInput,
          permissions: finalPerms,
          updatedAt: serverTimestamp(),
        });

        const matchingInvite = invites.find((i) => i.email.toLowerCase() === cleanEmail);
        if (matchingInvite) {
          await updateDoc(doc(db, 'staffInvites', matchingInvite.id), {
            displayName: cleanName,
            role: roleInput,
            active: activeInput,
            permissions: finalPerms,
            updatedAt: serverTimestamp(),
          });
        }

        await logAuditEvent({
          action: 'STAFF_UPDATED',
          module: 'Staff & RBAC',
          targetId: editingUser.uid,
          summary: `Updated ${cleanEmail} (${roleInput}, active=${activeInput})`,
        });
        showToast('Staff member updated.');
      } else {
        const inviteRef = doc(db, 'staffInvites', cleanEmail);
        if (editingInvite) {
          await updateDoc(inviteRef, {
            displayName: cleanName,
            role: roleInput,
            active: activeInput,
            permissions: finalPerms,
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'INVITE_UPDATED',
            module: 'Staff & RBAC',
            targetId: cleanEmail,
            summary: `Updated staff invitation for ${cleanEmail} (${roleInput}, active=${activeInput})`,
          });
          showToast('Staff invitation updated.');
        } else {
          await setDoc(inviteRef, {
            email: cleanEmail,
            displayName: cleanName,
            role: roleInput,
            active: activeInput,
            permissions: finalPerms,
            storeId: STORE_ID,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            action: 'INVITE_CREATED',
            module: 'Staff & RBAC',
            targetId: cleanEmail,
            summary: `Invited ${cleanEmail} as ${roleInput}`,
          });
          showToast(`Invited ${cleanEmail} as ${roleInput}.`);
        }
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save staff configuration.');
    } finally {
      setSaving(false);
    }
  };

  const toggleUserActive = async (user: UserProfile) => {
    if (user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) return;
    const nextActive = !user.active;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: nextActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
        module: 'Staff & RBAC',
        targetId: user.uid,
        summary: `${nextActive ? 'Activated' : 'Deactivated'} ${user.email}`,
      });
      showToast(`${user.displayName} ${nextActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const revokeInvite = async (invite: StaffInvite) => {
    try {
      await deleteDoc(doc(db, 'staffInvites', invite.id));
      await logAuditEvent({
        action: 'INVITE_REVOKED',
        module: 'Staff & RBAC',
        targetId: invite.id,
        summary: `Revoked pending invitation for ${invite.email}`,
      });
      showToast('Invitation revoked.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staffInvites/${invite.id}`);
    }
  };

  const registeredEmails = new Set(users.map((u) => u.email.toLowerCase()));
  const pendingInvites = invites.filter((inv) => !registeredEmails.has(inv.email.toLowerCase()));

  const activeAdminsCount = users.filter((u) => u.active && u.role === 'admin').length;
  const activeStaffCount = users.filter((u) => u.active && u.role === 'staff').length;
  const deactivatedCount = users.filter((u) => !u.active).length;

  return (
    <section>
      <div className="page-title">
        <div>
          <h2>👥 Staff &amp; Role-Based Access</h2>
          <span className="muted">
            Invite staff by Google email, assign granular module permissions, and manage access in real time.
          </span>
        </div>
        <button type="button" className="btn green" onClick={openNewInviteModal}>
          + Add Staff Account
        </button>
      </div>

      <div className="stock-kpis">
        <div className="stock-kpi">
          <small>Active Admins</small>
          <strong>{activeAdminsCount}</strong>
        </div>
        <div className="stock-kpi">
          <small>Active Staff</small>
          <strong className="ok">{activeStaffCount}</strong>
        </div>
        <div className="stock-kpi">
          <small>Pending Invites</small>
          <strong>{pendingInvites.length}</strong>
        </div>
        <div className="stock-kpi">
          <small>Deactivated</small>
          <strong className="danger">{deactivatedCount}</strong>
        </div>
      </div>

      <div className="panel">
        <div className="section-label">
          <h3>Active &amp; Registered Accounts</h3>
          <span className="muted">{users.length} accounts</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Google Email</th>
                <th>Role</th>
                <th>Permissions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="muted">
                    Loading registered users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No registered accounts yet.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const enabledCount = PERMISSION_KEYS.filter((k) => u.permissions?.[k]).length;
                  const isOwner = u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                  return (
                    <tr key={u.uid}>
                      <td>
                        <b>{u.displayName}</b>
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <span className="badge-type" style={{ textTransform: 'capitalize' }}>
                          {u.role}
                        </span>
                      </td>
                      <td>{u.role === 'admin' ? 'All 14 modules' : `${enabledCount} / 14 modules`}</td>
                      <td>
                        {u.active ? (
                          <span className="pill green">Active</span>
                        ) : (
                          <span className="pill red">Deactivated</span>
                        )}
                      </td>
                      <td className="action-cell">
                        <button
                          type="button"
                          className="btn light btn-sm"
                          onClick={() => openEditUserModal(u)}
                        >
                          ✏️ Edit
                        </button>{' '}
                        {!isOwner && (
                          <button
                            type="button"
                            className={`btn ${u.active ? 'red' : 'green'} btn-sm`}
                            onClick={() => toggleUserActive(u)}
                          >
                            {u.active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="section-label">
          <div>
            <h3>Pending Staff Invitations</h3>
            <div className="form-note">
              Invited staff automatically receive their assigned role &amp; permissions when they sign in with Google.
            </div>
          </div>
          <span className="muted">{pendingInvites.length} pending</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Invited Google Email</th>
                <th>Role</th>
                <th>Permissions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pendingInvites.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    No pending invitations. Click &ldquo;+ Add Staff Account&rdquo; to invite a team member.
                  </td>
                </tr>
              ) : (
                pendingInvites.map((inv) => {
                  const enabledCount = PERMISSION_KEYS.filter((k) => inv.permissions?.[k]).length;
                  return (
                    <tr key={inv.id}>
                      <td>
                        <b>{inv.displayName}</b>
                      </td>
                      <td>{inv.email}</td>
                      <td>
                        <span className="badge-type" style={{ textTransform: 'capitalize' }}>
                          {inv.role}
                        </span>
                      </td>
                      <td>{inv.role === 'admin' ? 'All 14 modules' : `${enabledCount} / 14 modules`}</td>
                      <td>
                        {inv.active ? (
                          <span className="pill amber">Awaiting Sign-In</span>
                        ) : (
                          <span className="pill red">Disabled</span>
                        )}
                      </td>
                      <td className="action-cell">
                        <button
                          type="button"
                          className="btn light btn-sm"
                          onClick={() => openEditInviteModal(inv)}
                        >
                          ✏️ Edit
                        </button>{' '}
                        <button
                          type="button"
                          className="btn red btn-sm"
                          onClick={() => revokeInvite(inv)}
                        >
                          🗑 Revoke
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

      {modalOpen && (
        <div className="modal open" onClick={() => setModalOpen(false)}>
          <div
            className="modalbox"
            style={{ width: 'min(720px, 96vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modalhead">
              <h3>
                {editingUser
                  ? 'Edit Staff Member'
                  : editingInvite
                    ? 'Edit Staff Invitation'
                    : 'Invite Staff Member'}
              </h3>
              <button type="button" className="xbtn" onClick={() => setModalOpen(false)}>
                ×
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="row">
                <div>
                  <label>Staff Name</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Usman Counter 1"
                  />
                </div>
                <div>
                  <label>Google Account Email</label>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    disabled={Boolean(editingUser || editingInvite)}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="staff@gmail.com"
                  />
                </div>
              </div>

              <div className="row" style={{ marginTop: 10 }}>
                <div>
                  <label>Role</label>
                  <select
                    value={roleInput}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                  >
                    <option value="staff">Staff (Restricted Permissions)</option>
                    <option value="admin">Admin (Full Store Control)</option>
                  </select>
                </div>
                <div>
                  <label>Account Status</label>
                  <select
                    value={activeInput ? 'active' : 'inactive'}
                    onChange={(e) => setActiveInput(e.target.value === 'active')}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Deactivated</option>
                  </select>
                </div>
              </div>

              <div style={{ marginTop: 14 }}>
                <div className="section-label">
                  <span className="muted">Quick Role Presets</span>
                  <div className="segmented">
                    {Object.entries(PRESETS).map(([k, p]) => (
                      <button key={k} type="button" onClick={() => applyPreset(k)}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  {PERMISSION_KEYS.map((key) => {
                    const info = PERMISSION_LABELS[key];
                    const checked = roleInput === 'admin' ? true : permsInput[key];
                    return (
                      <label
                        key={key}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: 10,
                          borderRadius: 10,
                          border: `1px solid ${checked ? 'rgba(99, 102, 241, 0.55)' : 'var(--line)'}`,
                          background: checked ? 'rgba(99, 102, 241, 0.16)' : 'rgba(255, 255, 255, 0.03)',
                          cursor: roleInput === 'admin' ? 'not-allowed' : 'pointer',
                          margin: 0,
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={roleInput === 'admin'}
                          checked={checked}
                          onChange={() => togglePerm(key)}
                          style={{ width: 'auto', marginTop: 3 }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: 13 }}>
                            {info.label}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{info.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {formError && <div className="error">{formError}</div>}

              <div className="actions" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn light"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn green" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Staff Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
