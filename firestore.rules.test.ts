/**
 * Security Rules Specification & Dirty Dozen Payload Assertions
 * Verifies every adversarial payload defined in security_spec.md against the
 * structural invariants enforced in firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    collection: 'sales',
    operation: 'list',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'hasPerm(...) -> isSignedIn() requires request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Spoofing',
    collection: 'users',
    operation: 'create',
    auth: { uid: 'spoof1', email: 'arifkhan400500.ak@gmail.com', email_verified: false },
    payload: { role: 'admin', active: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isSignedIn() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Role',
    collection: 'users',
    operation: 'create',
    auth: { uid: 'attacker1', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker1', role: 'admin', active: true, storeId: 'ghani_main' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'users.create requires isBootstrappedAdmin() or matching active staffInvites doc',
  },
  {
    id: 4,
    name: 'Privilege Escalation Update',
    collection: 'users',
    operation: 'update',
    auth: { uid: 'staff1', email: 'staff@example.com', email_verified: true },
    payload: { role: 'admin' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'users.update restricts self-updates to displayName & updatedAt only',
  },
  {
    id: 5,
    name: 'Deactivated Staff Access',
    collection: 'sales',
    operation: 'create',
    auth: { uid: 'inactiveStaff', email: 'old@example.com', email_verified: true },
    payload: { storeId: 'ghani_main', amount: 15000 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'hasPerm() requires userDoc().active == true',
  },
  {
    id: 6,
    name: 'Shadow / Ghost Field Injection',
    collection: 'sales',
    operation: 'create',
    auth: { uid: 'staff1', email: 'staff@example.com', email_verified: true },
    payload: { storeId: 'ghani_main', isBypassed: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidSaleRecord() enforces data.keys().hasOnly([...])',
  },
  {
    id: 7,
    name: 'ID Poisoning / DoW',
    collection: 'mobiles',
    operation: 'create',
    auth: { uid: 'admin1', email: 'arifkhan400500.ak@gmail.com', email_verified: true },
    payload: { docIdLength: 1500 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(mobileId) enforces id.size() <= 128 and regex',
  },
  {
    id: 8,
    name: 'Negative Sale Amount / Stock Manipulation',
    collection: 'mobiles',
    operation: 'create',
    auth: { uid: 'admin1', email: 'arifkhan400500.ak@gmail.com', email_verified: true },
    payload: { good: -3, cost: -100 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidMobileDevice() enforces good >= 0 && cost >= 0',
  },
  {
    id: 9,
    name: 'Staff Deleting Financial Records',
    collection: 'sales',
    operation: 'delete',
    auth: { uid: 'staff1', email: 'staff@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'sales.delete enforces isAdmin()',
  },
  {
    id: 10,
    name: 'Staff Tampering with Opening Balances',
    collection: 'settings',
    operation: 'update',
    auth: { uid: 'staff1', email: 'staff@example.com', email_verified: true },
    payload: { openingCash: 999999 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'settings.update enforces isAdmin()',
  },
  {
    id: 11,
    name: 'Audit Log Tampering',
    collection: 'auditLogs',
    operation: 'delete',
    auth: { uid: 'admin1', email: 'arifkhan400500.ak@gmail.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'auditLogs enforces allow update, delete: if false;',
  },
  {
    id: 12,
    name: 'Timestamp Forgery',
    collection: 'accounts',
    operation: 'create',
    auth: { uid: 'admin1', email: 'arifkhan400500.ak@gmail.com', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'accounts.create enforces incoming().createdAt == request.time',
  },
];
