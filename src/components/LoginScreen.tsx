import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

export const LoginScreen: React.FC = () => {
  const { accessStatus, authError, firebaseOnline, firebaseUser, signInWithGoogle, signOutUser } =
    useAuth();
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div id="login" className="login">
      <div className="login-bg-orb login-orb-1" />
      <div className="login-bg-orb login-orb-2" />
      <div className="login-bg-orb login-orb-3" />
      <div className="login-particles" aria-hidden="true">
        {Array.from({ length: 20 }).map((_, idx) => (
          <span key={idx} />
        ))}
      </div>

      <div className="loginbox">
        <div className="login-logo-wrap">
          <div className="login-logo-ring" />
          <img
            id="loginLogo"
            className="logo-login"
            src="/store-logo.jpg"
            alt="Ghani Online Store logo"
          />
        </div>

        <h2 className="login-title">Ghani Online Store</h2>
        <p className="muted login-sub">Official Business ERP • PKR</p>

        {!firebaseOnline && (
          <div
            className="form-note"
            style={{
              marginTop: 12,
              padding: 10,
              borderRadius: 10,
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#fcd34d',
              fontWeight: 600,
            }}
          >
            ⚠️ Cloud connection offline. Please check your internet connection.
          </div>
        )}

        {accessStatus === 'loading' && (
          <div style={{ marginTop: 24, padding: '14px 0' }}>
            <div className="muted" style={{ fontWeight: 600, color: '#818cf8' }}>
              ⏳ Verifying cloud session & permissions...
            </div>
          </div>
        )}

        {accessStatus === 'signed_out' && (
          <div style={{ marginTop: 18 }}>
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: 12,
                padding: '12px 14px',
                fontSize: 12.5,
                color: '#cbd5e1',
                lineHeight: 1.5,
                textAlign: 'left',
              }}
            >
              <strong style={{ color: '#f8fafc', display: 'block', marginBottom: 4 }}>
                🔐 Secure Cloud Login
              </strong>
              Sign in with your authorized Admin or Staff Google account to access real-time store
              inventory, POS, Shop Khata, and accounts.
            </div>

            <button
              className="btn login-btn-main"
              id="loginBtn"
              type="button"
              disabled={signingIn}
              onClick={handleSignIn}
            >
              <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <PWAInstallButton />
          </div>
        )}

        {accessStatus === 'unauthorized' && (
          <div style={{ marginTop: 18 }}>
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                color: '#fde68a',
                textAlign: 'left',
                lineHeight: 1.5,
              }}
            >
              <strong>Access Not Yet Authorized</strong>
              <div style={{ marginTop: 4 }}>
                Signed in as <b>{firebaseUser?.email}</b>, but no active Admin or Staff account is
                invited yet. Ask the Store Admin to add this email in Staff Management.
              </div>
            </div>
            <button
              type="button"
              className="btn light"
              style={{ width: '100%', marginTop: 12, borderRadius: 12, padding: 12 }}
              onClick={signOutUser}
            >
              ↪ Sign Out & Switch Account
            </button>
          </div>
        )}

        {accessStatus === 'deactivated' && (
          <div style={{ marginTop: 18 }}>
            <div
              style={{
                background: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                color: '#fda4af',
                textAlign: 'left',
                lineHeight: 1.5,
              }}
            >
              <strong>Account Deactivated</strong>
              <div style={{ marginTop: 4 }}>
                Access for <b>{firebaseUser?.email}</b> has been disabled by the Store Admin.
              </div>
            </div>
            <button
              type="button"
              className="btn light"
              style={{ width: '100%', marginTop: 12, borderRadius: 12, padding: 12 }}
              onClick={signOutUser}
            >
              ↪ Sign Out
            </button>
          </div>
        )}

        {authError && <div id="err" className="error">{authError}</div>}
      </div>
    </div>
  );
};
