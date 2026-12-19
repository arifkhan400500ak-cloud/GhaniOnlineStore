import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUp,
  BarChart3,
  BookOpen,
  ChevronDown,
  Command,
  CornerDownLeft,
  Database,
  FileText,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Package,
  Receipt,
  ScanBarcode,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { useScrollReveal } from '../hooks/useScrollReveal';
import type { ModulePermissionKey, NavSectionId } from '../types/erp';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { ReceiptModal } from './ReceiptModal';

interface NavItem {
  id: NavSectionId;
  label: string;
  group: 'Overview' | 'Sales & Stock' | 'Operations' | 'System';
  perm?: ModulePermissionKey;
  adminOnly?: boolean;
  icon: React.FC<{ size?: number; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dash', label: 'Dashboard', group: 'Overview', perm: 'dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'POS & Scanner', group: 'Sales & Stock', perm: 'pos', icon: ScanBarcode },
  { id: 'sales', label: 'Sales', group: 'Sales & Stock', perm: 'sales', icon: Receipt },
  { id: 'inventory', label: 'Inventory', group: 'Sales & Stock', perm: 'inventory', icon: Package },
  { id: 'rateList', label: 'Rate List', group: 'Sales & Stock', perm: 'rateList', icon: ListChecks },
  { id: 'credit', label: 'Credit / Khata', group: 'Sales & Stock', perm: 'credit', icon: BookOpen },
  { id: 'warranty', label: 'Warranty', group: 'Sales & Stock', perm: 'warranty', icon: ShieldCheck },
  { id: 'purchases', label: 'Purchases', group: 'Operations', perm: 'purchases', icon: ShoppingBag },
  { id: 'damage', label: 'Damage', group: 'Operations', perm: 'damage', icon: AlertTriangle },
  { id: 'receivables', label: 'Receivables', group: 'Operations', perm: 'receivables', icon: ArrowDownLeft },
  { id: 'accounts', label: 'Accounts', group: 'Operations', perm: 'accounts', icon: Wallet },
  { id: 'reports', label: 'Reports', group: 'Operations', perm: 'reports', icon: BarChart3 },
  { id: 'staff', label: 'Staff & Access', group: 'System', adminOnly: true, icon: Users },
  { id: 'audit', label: 'Audit Logs', group: 'System', adminOnly: true, icon: History },
  { id: 'backup', label: 'Cloud Migration', group: 'System', perm: 'backupMigration', icon: Database },
  { id: 'settings', label: 'Settings', group: 'System', perm: 'settings', icon: Settings },
];

const SECTION_TITLES: Record<NavSectionId, string> = {
  dash: 'Dashboard',
  inventory: 'Inventory',
  iphone: 'iPhone Inventory',
  android: 'Android Inventory',
  keypad: 'Keypad Mobiles',
  accessories: 'Accessories',
  rateList: 'Mobile Rate List',
  pos: 'POS & Barcode Scanner',
  sales: 'Sales',
  credit: 'Credit / Shop Khata',
  purchases: 'Purchases',
  damage: 'Damage Management',
  receivables: 'Receivables',
  accounts: 'Accounts',
  warranty: 'Warranty & Claims',
  reports: 'Reports & Ledger',
  backup: 'Backup & Cloud Migration',
  settings: 'Settings',
  staff: 'Staff & Access',
  audit: 'Audit Logs',
};

function getGreetingPrefix(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(name?: string, fallback = 'AD'): string {
  if (!name) return fallback;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(false);

  const handleScrolledChange = React.useCallback((scrolled: boolean, showTop: boolean) => {
    setIsScrolled(scrolled);
    setShowTopBtn(showTop);
  }, []);

  // Smooth scroll reveals, ambient parallax, cursor spotlight, and sticky scroll state
  useScrollReveal(mainRef, activeSection, handleScrolledChange);

  // Fluid scroll back to top when switching ERP modules
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeSection]);

  // Global Ctrl+K / Cmd+K Quick Jump Command Palette
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMenuOpen(false);
        setPaletteOpen((v) => !v);
        setPaletteQuery('');
        setPaletteIdx(0);
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [paletteOpen]);

  useEffect(() => {
    if (paletteOpen) {
      const t = window.setTimeout(() => paletteInputRef.current?.focus(), 30);
      return () => window.clearTimeout(t);
    }
  }, [paletteOpen]);

  // Close profile dropdown on outside pointerdown or Escape (desktop & mobile)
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

  // Close mobile sidebar on Escape
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const visibleItems = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return NAV_ITEMS.filter((item) => {
      if (item.adminOnly && !isAdmin) return false;
      if (item.perm && !can(item.perm)) return false;
      if (q && !item.label.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [isAdmin, can, navSearch]);

  const paletteItems = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    return NAV_ITEMS.filter((item) => {
      if (item.adminOnly && !isAdmin) return false;
      if (item.perm && !can(item.perm)) return false;
      if (q && !item.label.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [isAdmin, can, paletteQuery]);

  const groupedNav = useMemo(() => {
    const groups: ('Overview' | 'Sales & Stock' | 'Operations' | 'System')[] = [
      'Overview',
      'Sales & Stock',
      'Operations',
      'System',
    ];
    return groups
      .map((g) => ({ name: g, items: visibleItems.filter((i) => i.group === g) }))
      .filter((g) => g.items.length > 0);
  }, [visibleItems]);

  const isInventorySub = ['inventory', 'iphone', 'android', 'keypad', 'accessories'].includes(
    activeSection
  );

  const firstName = profile?.displayName
    ? profile.displayName.trim().split(/\s+/)[0]
    : isAdmin
      ? 'Admin'
      : 'Staff';
  const initials = getInitials(profile?.displayName, isAdmin ? 'AD' : 'ST');

  const topTitle =
    activeSection === 'dash'
      ? `${getGreetingPrefix()}, ${firstName}`
      : SECTION_TITLES[activeSection] || 'Dashboard';

  const handleNavClick = (id: NavSectionId) => {
    setSidebarOpen(false);
    setMenuOpen(false);
    if (id === 'settings') {
      onOpenSettings();
      return;
    }
    onSelectSection(id);
  };

  const firstWa = waOffer?.[0];
  const waDisplayName =
    firstWa?.customer && firstWa.customer !== 'Walk-in Customer'
      ? firstWa.customer
      : firstWa?.phone
        ? `+${firstWa.phone}`
        : 'Customer';

  return (
    <div className="erp-app-shell">
      <div className="erp-ambient-bg" aria-hidden="true">
        <div className="erp-aurora-orb orb-1" />
        <div className="erp-aurora-orb orb-2" />
        <div className="erp-aurora-orb orb-3" />
      </div>

      {/* Mobile Sidebar Backdrop */}
      <div
        className={`erp-sidebar-backdrop no-print${sidebarOpen ? ' mobile-open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Frosted Left Sidebar */}
      <aside
        className={`erp-sidebar no-print${sidebarOpen ? ' mobile-open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="erp-sidebar-brand">
          <img
            src="/store-logo.jpg"
            alt={settings.storeName || 'Ghani Online Store'}
            referrerPolicy="no-referrer"
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="brand-name">{settings.storeName || 'Ghani Online Store'}</div>
            <div className="brand-sub">Business ERP · PKR</div>
          </div>
          {sidebarOpen && (
            <button
              type="button"
              className="erp-icon-btn"
              style={{ width: 30, height: 30 }}
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="erp-sidebar-search">
          <Search size={14} />
          <input
            type="search"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Search modules..."
            aria-label="Search modules"
          />
        </div>

        <nav className="erp-sidebar-nav">
          {groupedNav.map((group) => (
            <div key={group.name}>
              <div className="erp-nav-group-label">{group.name}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.id === 'inventory' ? isInventorySub : activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`erp-nav-item${active ? ' active' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                  >
                    <Icon size={16} strokeWidth={1.9} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {groupedNav.length === 0 && (
            <div className="muted" style={{ padding: '14px 10px', fontSize: 12 }}>
              No matching module.
            </div>
          )}
        </nav>

        <div className="erp-sidebar-footer">
          <button
            type="button"
            className="erp-user-tile"
            onClick={() => {
              setSidebarOpen(false);
              setMenuOpen((v) => !v);
            }}
          >
            <span className="erp-avatar">{initials}</span>
            <span className="erp-user-meta">
              <span className="erp-user-name" style={{ display: 'block' }}>
                {profile?.displayName || (isAdmin ? 'Admin' : 'Staff')}
              </span>
              <span className="erp-user-role" style={{ display: 'block' }}>
                {isAdmin ? 'Administrator' : 'Staff Member'}
              </span>
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="erp-content-col">
        <header
          className="erp-topbar no-print"
          data-scrolled={isScrolled ? 'true' : undefined}
        >
          <div className="erp-topbar-left">
            <button
              type="button"
              className="erp-mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={19} />
            </button>
            <h1 className="erp-topbar-title">{topTitle}</h1>
          </div>

          <div className="erp-topbar-right">
            <button
              type="button"
              className="erp-cmd-trigger"
              onClick={() => {
                setPaletteQuery('');
                setPaletteIdx(0);
                setPaletteOpen(true);
              }}
              aria-label="Quick jump command palette"
              title="Quick Jump (Ctrl+K)"
            >
              <Search size={13.5} />
              <span>Quick jump</span>
              <kbd>
                <Command size={10} />K
              </kbd>
            </button>
            <OfflineIndicator />
            <PWAInstallButton compact />
            <span id="saveStatus" className="save-status">
              {syncLabel}
            </span>

            {(can('settings') || can('backupMigration')) && (
              <button
                type="button"
                className="erp-icon-btn"
                title="Settings & Backup"
                aria-label="Settings & Backup"
                onClick={onOpenSettings}
              >
                <Settings size={17} />
              </button>
            )}

            <div className="profile-wrap" ref={menuRef}>
              <button
                type="button"
                className="profile-btn"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span
                  className="erp-avatar"
                  style={{ width: 26, height: 26, fontSize: 11, borderRadius: 8 }}
                >
                  {initials}
                </span>
                <span>{initials}</span>
                <ChevronDown size={14} style={{ opacity: 0.7 }} />
              </button>
              <div className={`profile-menu${menuOpen ? ' open' : ''}`} role="menu">
                {(can('settings') || can('backupMigration')) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenSettings();
                    }}
                  >
                    <Settings size={15} />
                    <span>Settings &amp; Backup</span>
                  </button>
                )}
                {can('rateList') && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('rateList');
                    }}
                  >
                    <FileText size={15} />
                    <span>Mobile Rate List</span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('staff');
                    }}
                  >
                    <Users size={15} />
                    <span>Staff &amp; Access</span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('audit');
                    }}
                  >
                    <History size={15} />
                    <span>Audit Logs</span>
                  </button>
                )}
                {can('backupMigration') && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('backup');
                    }}
                  >
                    <Database size={15} />
                    <span>Cloud Migration</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  style={{ color: '#fda4af' }}
                  onClick={() => {
                    setMenuOpen(false);
                    signOutUser();
                  }}
                >
                  <LogOut size={15} />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
          <div className="erp-scroll-progress no-print" aria-hidden="true" />
        </header>

        <main ref={mainRef} className="erp-main">
          {children}
        </main>
      </div>

      <ReceiptModal />

      {/* Floating Scroll-to-Top Glass Button */}
      <button
        type="button"
        className={`erp-scroll-top no-print${showTopBtn ? ' visible' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Scroll back to top"
        title="Back to top"
      >
        <ArrowUp size={18} />
      </button>

      {/* Ctrl+K Quick Jump Command Palette */}
      {paletteOpen && (
        <div
          className="erp-palette-backdrop no-print"
          onClick={() => setPaletteOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Quick jump to module"
        >
          <div className="erp-palette-box" onClick={(e) => e.stopPropagation()}>
            <div className="erp-palette-input-row">
              <Search size={17} color="#818cf8" />
              <input
                ref={paletteInputRef}
                type="text"
                value={paletteQuery}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setPaletteIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setPaletteIdx((i) => Math.min(Math.max(0, paletteItems.length - 1), i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setPaletteIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && paletteItems[paletteIdx]) {
                    e.preventDefault();
                    const picked = paletteItems[paletteIdx];
                    setPaletteOpen(false);
                    handleNavClick(picked.id);
                  }
                }}
                placeholder="Jump to module (e.g. POS, Inventory, Khata, Reports)..."
              />
              <button
                type="button"
                className="erp-palette-esc"
                onClick={() => setPaletteOpen(false)}
              >
                ESC
              </button>
            </div>
            <div className="erp-palette-list">
              {paletteItems.length === 0 ? (
                <div className="muted" style={{ padding: 20, textAlign: 'center' }}>
                  No matching module found.
                </div>
              ) : (
                paletteItems.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === paletteIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`erp-palette-item${active ? ' active' : ''}`}
                      onMouseEnter={() => setPaletteIdx(idx)}
                      onClick={() => {
                        setPaletteOpen(false);
                        handleNavClick(item.id);
                      }}
                    >
                      <span className="erp-palette-item-left">
                        <Icon size={16} />
                        <span>{item.label}</span>
                        <span className="erp-palette-group">{item.group}</span>
                      </span>
                      {active && <CornerDownLeft size={14} style={{ opacity: 0.75 }} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {waOffer && waOffer.length > 0 && (
        <div
          id="waBox"
          className="no-print"
          style={{
            position: 'fixed',
            right: 16,
            bottom: 16,
            zIndex: 60,
            background: 'rgba(13, 18, 34, 0.94)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: 16,
            boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)',
            color: '#f8fafc',
            padding: 15,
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
              className="btn green btn-sm"
              onClick={() => sendWhatsAppForSales(waOffer)}
            >
              Send WhatsApp
            </button>
            <button type="button" className="btn light btn-sm" onClick={clearWaOffer}>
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
            background: toastMsg.ok ? 'rgba(15, 23, 42, 0.95)' : 'rgba(190, 18, 60, 0.95)',
            border: toastMsg.ok
              ? '1px solid rgba(139, 92, 246, 0.45)'
              : '1px solid rgba(253, 164, 175, 0.45)',
            backdropFilter: 'blur(14px)',
            color: '#fff',
            padding: '10px 16px',
            borderRadius: 12,
            fontSize: 13.5,
            fontWeight: 600,
            boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
            maxWidth: '92vw',
          }}
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );
};
