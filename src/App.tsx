import React, { useEffect, useState } from 'react';
import { AccountsPage } from './components/AccountsPage';
import { AuditLogsView } from './components/AuditLogsView';
import { CreditKhataPage } from './components/CreditKhataPage';
import { DamagePage } from './components/DamagePage';
import { DashboardPage } from './components/DashboardPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryPage } from './components/InventoryPage';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { PosPage } from './components/PosPage';
import { PurchasePage } from './components/PurchasePage';
import { ReceivablePage } from './components/ReceivablePage';
import { ReportsPage } from './components/ReportsPage';
import { SalesPage } from './components/SalesPage';
import { BackupMigrationPage, SettingsModal } from './components/SettingsAndMigration';
import { StaffManagement } from './components/StaffManagement';
import { WarrantyPage } from './components/WarrantyPage';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpDataProvider } from './contexts/ErpDataContext';
import type { ModulePermissionKey, NavSectionId } from './types/erp';

const SECTION_PERMISSION: Record<NavSectionId, ModulePermissionKey | 'adminOnly'> = {
  dash: 'dashboard',
  inventory: 'inventory',
  iphone: 'inventory',
  android: 'inventory',
  keypad: 'inventory',
  accessories: 'inventory',
  rateList: 'rateList',
  pos: 'pos',
  sales: 'sales',
  credit: 'credit',
  purchases: 'purchases',
  damage: 'damage',
  receivables: 'receivables',
  accounts: 'accounts',
  warranty: 'warranty',
  reports: 'reports',
  backup: 'backupMigration',
  settings: 'settings',
  staff: 'adminOnly',
  audit: 'adminOnly',
};

const ORDERED_FALLBACKS: NavSectionId[] = [
  'dash',
  'pos',
  'sales',
  'inventory',
  'credit',
  'warranty',
  'purchases',
  'damage',
  'receivables',
  'accounts',
  'reports',
  'rateList',
  'backup',
];

const ErpWorkspace: React.FC = () => {
  const { isAdmin, can } = useAuth();
  const [activeSection, setActiveSection] = useState<NavSectionId>('dash');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const hasAccess = (sec: NavSectionId): boolean => {
    const req = SECTION_PERMISSION[sec];
    if (req === 'adminOnly') return isAdmin;
    return can(req);
  };

  useEffect(() => {
    if (!hasAccess(activeSection)) {
      const firstPermitted = ORDERED_FALLBACKS.find((s) => hasAccess(s));
      if (firstPermitted && firstPermitted !== activeSection) {
        setActiveSection(firstPermitted);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, can, activeSection]);

  const handleSelectSection = (id: NavSectionId) => {
    if (id === 'settings') {
      setSettingsOpen(true);
      return;
    }
    if (!hasAccess(id)) return;
    setActiveSection(id);
  };

  const renderSection = () => {
    if (!hasAccess(activeSection)) {
      return (
        <div className="panel">
          <h3>Access Restricted</h3>
          <p className="muted">
            Your staff role does not include permission for this module. Please contact the store
            Administrator.
          </p>
        </div>
      );
    }

    switch (activeSection) {
      case 'dash':
        return <DashboardPage onNavigate={handleSelectSection} />;
      case 'inventory':
      case 'iphone':
      case 'android':
      case 'keypad':
      case 'accessories':
      case 'rateList':
        return <InventoryPage activeSection={activeSection} />;
      case 'pos':
        return <PosPage />;
      case 'sales':
        return <SalesPage />;
      case 'credit':
        return <CreditKhataPage />;
      case 'purchases':
        return <PurchasePage />;
      case 'damage':
        return <DamagePage />;
      case 'receivables':
        return <ReceivablePage />;
      case 'accounts':
        return <AccountsPage />;
      case 'warranty':
        return <WarrantyPage />;
      case 'reports':
        return <ReportsPage />;
      case 'backup':
        return (
          <BackupMigrationPage onOpenSettingsModal={() => setSettingsOpen(true)} />
        );
      case 'staff':
        return <StaffManagement />;
      case 'audit':
        return <AuditLogsView />;
      default:
        return <DashboardPage onNavigate={handleSelectSection} />;
    }
  };

  return (
    <Layout
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      onOpenSettings={() => setSettingsOpen(true)}
    >
      {renderSection()}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenMigration={() => setActiveSection('backup')}
      />
    </Layout>
  );
};

const ErpShell: React.FC = () => {
  const { authReady, accessStatus } = useAuth();

  if (!authReady || accessStatus !== 'authorized') {
    return <LoginScreen />;
  }

  return (
    <ErpDataProvider>
      <ErpWorkspace />
    </ErpDataProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ErpShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
