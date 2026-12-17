import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logAuditEvent,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ADMIN_PERMISSIONS,
  type ModulePermissionKey,
  STORE_ID,
  type UserProfile,
} from '../types/erp';

export type AccessStatus =
  | 'loading'
  | 'signed_out'
  | 'authorized'
  | 'unauthorized'
  | 'deactivated';

interface AuthContextValue {
  authReady: boolean;
  firebaseOnline: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  accessStatus: AccessStatus;
  authError: string | null;
  isAdmin: boolean;
  can: (perm: ModulePermissionKey) => boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseOnline, setFirebaseOnline] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    testConnection().then((ok) => setFirebaseOnline(ok));
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setAccessStatus('signed_out');
        setAuthReady(true);
        return;
      }

      setAccessStatus('loading');
      const emailLower = (user.email || '').trim().toLowerCase();
      const userPath = `users/${user.uid}`;

      try {
        const userRef = doc(db, 'users', user.uid);
        let userSnap;
        try {
          userSnap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, userPath);
        }

        if (!userSnap.exists()) {
          if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified) {
            const adminPayload: UserProfile = {
              uid: user.uid,
              email: emailLower,
              displayName: (user.displayName || 'Store Admin').slice(0, 80),
              role: 'admin',
              active: true,
              permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
              storeId: STORE_ID,
              createdBy: user.uid,
            };
            try {
              await setDoc(userRef, {
                ...adminPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              await logAuditEvent({
                action: 'ADMIN_BOOTSTRAP',
                module: 'Auth',
                targetId: user.uid,
                summary: `Bootstrapped store admin profile for ${emailLower}`,
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, userPath);
            }
          } else if (emailLower && user.emailVerified) {
            const inviteRef = doc(db, 'staffInvites', emailLower);
            let inviteSnap;
            try {
              inviteSnap = await getDoc(inviteRef);
            } catch (err) {
              handleFirestoreError(err, OperationType.GET, `staffInvites/${emailLower}`);
            }

            if (inviteSnap.exists() && inviteSnap.data()?.active === true) {
              const inv = inviteSnap.data();
              try {
                await setDoc(userRef, {
                  uid: user.uid,
                  email: emailLower,
                  displayName: String(inv.displayName || user.displayName || emailLower).slice(0, 80),
                  role: inv.role === 'admin' ? 'admin' : 'staff',
                  active: Boolean(inv.active),
                  permissions: inv.permissions,
                  storeId: STORE_ID,
                  createdBy: user.uid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                await logAuditEvent({
                  action: 'STAFF_ACTIVATE',
                  module: 'Auth',
                  targetId: user.uid,
                  summary: `Activated invited ${inv.role} account for ${emailLower}`,
                });
              } catch (err) {
                handleFirestoreError(err, OperationType.CREATE, userPath);
              }
            } else {
              setProfile(null);
              setAccessStatus('unauthorized');
              setAuthReady(true);
              return;
            }
          } else {
            setProfile(null);
            setAccessStatus('unauthorized');
            setAuthReady(true);
            return;
          }
        }

        unsubProfile = onSnapshot(
          userRef,
          (snap) => {
            if (!snap.exists()) {
              setProfile(null);
              setAccessStatus('unauthorized');
              setAuthReady(true);
              return;
            }
            const data = snap.data() as UserProfile;
            setProfile(data);
            const isBoot = emailLower === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;
            if (!data.active && !isBoot) {
              setAccessStatus('deactivated');
            } else {
              setAccessStatus('authorized');
            }
            setAuthReady(true);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, userPath);
          }
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Authentication initialization failed.');
        setAccessStatus('unauthorized');
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in cancelled or failed.';
      setAuthError(msg);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const isAdmin =
    accessStatus === 'authorized' &&
    (profile?.role === 'admin' ||
      (firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
        firebaseUser.emailVerified));

  const can = useCallback(
    (perm: ModulePermissionKey): boolean => {
      if (accessStatus !== 'authorized') return false;
      if (isAdmin) return true;
      return Boolean(profile?.active && profile?.permissions?.[perm]);
    },
    [accessStatus, isAdmin, profile]
  );

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseOnline,
        firebaseUser,
        profile,
        accessStatus,
        authError,
        isAdmin,
        can,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
