import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { ModulePermissionKey, NavSectionId } from '../types/erp';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { ReceiptModal } from './ReceiptModal';

interface NavTab {
  id: NavSectionId;
  label: string;
  perm: ModulePermissionKey;
}

const MAIN_NAV_TABS: NavTab[] = [
  { id: 'dash', label: 'Dashboard', perm: 'dashboard' },
  { id: 'inventory', label: 'Inventory', perm: 'inventory' },
  { id: 'pos', label: '🛒 POS', perm: 'pos' },
  { id: 'sales', label: 'Sale', perm: 'sales' },
  { id: 'credit', label: 'Credit', perm: 'credit' },
  { id: 'warranty', label: '🛡️ Warranty', perm: 'warranty' },
  { id: 'purchases', label: 'Purchase', perm: 'purchases' },
  { id: 'damage', label: 'Damage', perm: 'damage' },
  { id: 'receivables', label: 'Receivable', perm: 'receivables' },
  { id: 'accounts', label: 'Accounts', perm: 'accounts' },
  { id: 'reports', label: 'Reports', perm: 'reports' },
];

interface LayoutProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeSection,
  onSelectSection,
  onOpenSettings,
  children,
}) => {
  const { profile, isAdmin, can, signOutUser } = useAuth();
  const {
    settings,
    syncLabel,
    waOffer,
    clearWaOffer,
    sendWhatsAppForSales,
    toastMsg,
  } = useErpData();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutsidePointer = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointer, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const visibleTabs = MAIN_NAV_TABS.filter((t) => can(t.perm));
  const isInventoryActive = ['inventory', 'iphone', 'android', 'keypad', 'accessories', 'rateList'].includes(
    activeSection
  );

  const firstWa = waOffer?.[0];
  const waDisplayName =
    firstWa?.customer && firstWa.customer !== 'Walk-in Customer'
      ? firstWa.customer
      : firstWa?.phone
        ? `+${firstWa.phone}`
        : 'Customer';

  return (
    <div>
      <header className="erp-header no-print">
        <div className="brand">
          <img
            src="/store-logo.jpg"
            alt={settings.storeName || 'Ghani Online Store'}
            referrerPolicy="no-referrer"
          />
          <div>
            <h1>{settings.storeName || 'Ghani Online Store'}</h1>
            <small>iPhone • Android • Accessories • Luxury Watches</small>
          </div>
        </div>

        <div className="header-right">
          <OfflineIndicator />
          <PWAInstallButton compact />
          <span id="saveStatus" className="save-status">
            {syncLabel}
          </span>
          <span className="badge">
            PKR • {isAdmin ? 'Admin' : 'Staff'}
          </span>

          <div className="profile-wrap" ref={menuRef}>
            <button
              type="button"
              className="profile-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {profile?.displayName ? profile.displayName.split(' ')[0] : isAdmin ? 'Admin' : 'Staff'} ▾
            </button>
            <div className={`profile-menu${menuOpen ? ' open' : ''}`} role="menu">
              {(can('settings') || can('backupMigration')) && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                >
                  ⚙ Settings &amp; Backup
                </button>
              )}
              {can('rateList') && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectSection('rateList');
                  }}
                >
                  💰 Mobile Rate List
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectSection('staff');
                  }}
                >
                  👥 Staff &amp; Access
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectSection('audit');
                  }}
                >
                  📜 Audit Logs
                </button>
              )}
              {can('backupMigration') && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSelectSection('backup');
                  }}
                >
                  🗄️ Cloud Migration
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  signOutUser();
                }}
              >
                ↪ Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      <nav className="erp-nav no-print">
        {visibleTabs.map((tab) => {
          const active =
            tab.id === 'inventory' ? isInventoryActive : activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={active ? 'active' : undefined}
              onClick={() => onSelectSection(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
        {isAdmin && activeSection === 'staff' && (
          <button type="button" className="active" onClick={() => onSelectSection('staff')}>
            👥 Staff
          </button>
        )}
        {isAdmin && activeSection === 'audit' && (
          <button type="button" className="active" onClick={() => onSelectSection('audit')}>
            📜 Audit Logs
          </button>
        )}
        {can('backupMigration') && activeSection === 'backup' && (
          <button type="button" className="active" onClick={() => onSelectSection('backup')}>
            🗄️ Migration
          </button>
        )}
      </nav>

      <main className="erp-main">{children}</main>

      <ReceiptModal />

      {waOffer && waOffer.length > 0 && (
        <div
          id="waBox"
          className="no-print"
          style={{
            position: 'fixed',
            right: 16,
            bottom: 16,
            zIndex: 60,
            background: '#fff',
            border: '1px solid var(--line)',
            borderRadius: 14,
            boxShadow: '0 10px 30px #0003',
            padding: 14,
            maxWidth: 320,
          }}
        >
          <b>Sale completed</b>
          <div className="muted" style={{ margin: '4px 0 10px' }}>
            Send purchase &amp; warranty details to {waDisplayName} on WhatsApp?
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn green"
              onClick={() => sendWhatsAppForSales(waOffer)}
            >
              📲 Send WhatsApp
            </button>
            <button type="button" className="btn light" onClick={clearWaOffer}>
              Close
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 22,
            transform: 'translateX(-50%)',
            zIndex: 100000,
            background: toastMsg.ok ? '#0f172a' : '#b91c1c',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 10,
            fontSize: 13.5,
            fontWeight: 600,
            boxShadow: '0 10px 28px rgba(15,23,42,.35)',
            maxWidth: '92vw',
          }}
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );
};
