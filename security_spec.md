# Ghani Online Store ERP — Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Master Deny**: Any collection or path not explicitly declared is denied for both read and write.
2. **Verified Identity**: All authenticated operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **RBAC Enforcement**:
   - Bootstrapped Admin: `arifkhan400500.ak@gmail.com` (verified email).
   - Active User Gate: Every non-bootstrapped user must have `/users/{uid}` with `active == true` and valid `role in ['admin', 'staff']`.
   - Zero Self-Escalation: A user creating `/users/{uid}` for the first time cannot set `role: 'admin'` unless they are the bootstrapped admin OR have an active `staffInvites/{email}` doc granting that exact role and permissions. Users can NEVER modify their own `role`, `active`, or `permissions`.
4. **Admin-Only Operations**:
   - Managing `/staffInvites` and updating/deactivating `/users`.
   - Modifying `/settings` (opening cash/bank, store settings).
   - Deleting records from `mobiles`, `accessories`, `sales`, `purchases`, `damages`, `accounts`, `creditSales`, `creditPayments`, `claims`.
   - Viewing `/auditLogs` (staff can append audit logs for their own actions, only admin can read/list audit logs, nobody can update or delete audit logs).
5. **Financial & Stock Integrity**:
   - Negative prices, negative quantities, or zero/negative financial amounts on sales/purchases/damages/creditPayments are rejected.
   - Mobile inventory quantities cannot go negative (`good >= 0`, `damage >= 0`).
   - `createdAt == request.time` on create; `createdAt == existing().createdAt` and `updatedAt == request.time` on update.
6. **PII Isolation**:
   - `/users/{uid}` is readable only by the owner (`request.auth.uid == uid`) or an `admin`.
   - `/customers/{customerId}` (contains customer phone numbers) is accessible only to verified active staff/admin (`isActiveStaff()`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous read on `/sales` -> DENIED.
2. **Unverified Email Spoofing**: Token with `email: 'arifkhan400500.ak@gmail.com'` and `email_verified: false` -> DENIED.
3. **Self-Assigned Admin Role**: Random user creating `/users/{uid}` with `role: 'admin'` without invite -> DENIED.
4. **Privilege Escalation Update**: Staff user updating `/users/{uid}` `role` from `'staff'` to `'admin'` -> DENIED.
5. **Deactivated Staff Access**: User with `/users/{uid}` `active: false` attempting to create `/sales/{saleId}` -> DENIED.
6. **Shadow / Ghost Field Injection**: Creating a `/sales/{saleId}` doc with extra field `isBypassed: true` -> DENIED (`keys().hasOnly(...)`).
7. **ID Poisoning / DoW**: Creating `/mobiles/{1500_char_id}` -> DENIED (`isValidId`).
8. **Negative Sale Amount / Stock Manipulation**: Creating `/sales/{id}` with `amount: -5000` or `/mobiles/{id}` with `good: -3` -> DENIED.
9. **Staff Deleting Financial Records**: Staff user attempting `delete` on `/sales/{saleId}` or `/creditPayments/{id}` -> DENIED (Admin only).
10. **Staff Tampering with Opening Balances**: Staff user updating `/settings/store` `openingCash` -> DENIED (Admin only).
11. **Audit Log Tampering**: Even Admin attempting `update` or `delete` on `/auditLogs/{logId}` -> DENIED (Immutable).
12. **Timestamp Forgery**: Client sending `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
