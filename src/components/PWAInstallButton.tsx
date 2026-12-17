import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={compact ? 'btn green btn-sm' : 'btn green'}
        style={compact ? undefined : { width: '100%', marginTop: 10, borderRadius: 12, padding: 13, fontWeight: 700 }}
      >
        📲 Install Android App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={compact ? 'btn light btn-sm' : 'btn light'}
          style={compact ? undefined : { width: '100%', marginTop: 10, borderRadius: 12, padding: 12, fontWeight: 600 }}
        >
          📲 Install on iPhone / iPad
        </button>
        {showIOSGuide && (
          <div className="modal open" role="dialog" aria-modal="true">
            <div className="modalbox" style={{ maxWidth: 400, textAlign: 'left' }}>
              <div className="modalhead">
                <h3>Install on iPhone / iPad</h3>
                <button type="button" className="xbtn" onClick={() => setShowIOSGuide(false)}>
                  ×
                </button>
              </div>
              <p className="muted" style={{ fontSize: 14, lineHeight: 1.6, color: '#334155' }}>
                1. Tap the <strong>Share</strong> button in Safari toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                className="btn green"
                style={{ width: '100%', marginTop: 12 }}
                onClick={() => setShowIOSGuide(false)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
