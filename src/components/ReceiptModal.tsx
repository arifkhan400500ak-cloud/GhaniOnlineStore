import React, { useEffect, useRef } from 'react';
import { type PosReceiptData, useErpData } from '../contexts/ErpDataContext';
import { formatPKR } from '../utils/calculations';
import { escapeHtml } from '../utils/exportHelpers';

export function buildPOSReceiptHTML(
  r: PosReceiptData,
  mode: 'preview' | 'done' | 'old',
  paper: '58' | '80' | 'A4' = '58',
  storeName = 'Ghani Online Store'
): string {
  const isA4 = paper === 'A4';
  const pw = paper === '80' ? '72mm' : isA4 ? '190mm' : '50mm';
  const d = new Date(r.date);
  const dt = Number.isNaN(d.getTime())
    ? escapeHtml(r.date)
    : d.toLocaleString('en-PK', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  const rno = escapeHtml(String(r.id).replace(/\D/g, '').slice(-8) || String(r.id).slice(-8));
  const pay = r.payment || 'Cash';
  const payIcon = pay === 'Bank' ? '🏦' : pay === 'Credit' ? '📒' : '💵';
  const rows = (r.items || [])
    .map(
      (x) =>
        `<div class="it"><div class="in"><b>${escapeHtml(x.item)}</b>${
          x.imei ? `<small>IMEI: ${escapeHtml(x.imei)}</small>` : ''
        }<small>${x.q} × ${escapeHtml(formatPKR(x.actualPrice || 0))}</small></div><div class="ia">${escapeHtml(
          formatPKR(x.amount || 0)
        )}</div></div>`
    )
    .join('');

  const badge =
    mode === 'preview'
      ? '<div class="bd pv">👁 PREVIEW — not saved yet</div>'
      : mode === 'done'
        ? '<div class="bd ok">✓ Sale Completed</div>'
        : '';

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoSrc = `${origin}/store-logo.jpg`;
  const logoH = isA4 ? '90px' : '52px';

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receipt ${rno}</title><style>
*{box-sizing:border-box}
@page{size:${isA4 ? 'A4' : pw + ' auto'};margin:${isA4 ? '10mm' : '0'}}
body{margin:0;padding:14px;background:#eef2f9;font-family:'Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rc{max-width:${isA4 ? '560px' : '400px'};margin:0 auto;background:#fff;border-radius:18px;box-shadow:0 12px 35px rgba(15,23,42,.15);overflow:hidden;position:relative}
.top{background:linear-gradient(135deg,#1e3a8a,#2563eb 55%,#7c3aed);padding:18px 16px 40px;text-align:center;color:#fff}
.logo{background:#fff;display:inline-block;border-radius:14px;padding:8px 14px;box-shadow:0 6px 16px rgba(0,0,0,.2)}
.top h2{margin:10px 0 2px;font-size:17px;letter-spacing:.4px}.top p{margin:0;font-size:12px;opacity:.85}
.card{margin:-26px 12px 0;background:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 6px 18px rgba(15,23,42,.1);position:relative}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px}.meta div{font-size:11px;color:#64748b}.meta b{display:block;font-size:13px;color:#0f172a;margin-top:2px;word-break:break-word}
.bd{margin:12px 12px 0;padding:8px;border-radius:10px;text-align:center;font-weight:700;font-size:12.5px}.bd.pv{background:#fef3c7;color:#92400e}.bd.ok{background:#dcfce7;color:#166534}
.items{padding:14px 16px 4px}.items h4{margin:0 0 6px;font-size:11px;letter-spacing:1.2px;color:#64748b;text-transform:uppercase}
.it{display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px dashed #cbd5e1}.it:last-child{border-bottom:0}
.in b{display:block;font-size:13.5px}.in small{display:block;font-size:11px;color:#64748b;margin-top:2px}.ia{font-weight:700;font-size:13.5px;white-space:nowrap}
.sum{margin:6px 12px 0;background:linear-gradient(135deg,#f1f5f9,#e8eefc);border-radius:14px;padding:12px 14px}
.sr{display:flex;justify-content:space-between;font-size:13px;padding:3px 0;color:#475569}
.tot{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding-top:9px;border-top:2px solid #cbd5e1;font-weight:800}.tot span:first-child{font-size:13px;letter-spacing:1px}.tot span:last-child{font-size:22px;color:#1d4ed8}
.pay{display:inline-block;margin-top:8px;padding:4px 12px;border-radius:99px;background:#fff;border:1px solid #cbd5e1;font-size:12px;font-weight:700}
.thx{text-align:center;padding:16px 14px 4px;font-weight:700;font-size:14px;color:#1e3a8a}
.ft{padding:6px 16px 20px;text-align:center;font-size:11px;line-height:1.55;color:#475569}.ft b{color:#0f172a}
.ft>div{margin-top:8px}.ft>div:first-child{margin-top:0}
.zz{height:10px;background:radial-gradient(circle at 6px 0,transparent 6px,#eef2f9 7px) 0 0/12px 10px repeat-x}
@media print{
 body{background:#fff;padding:0}
 .rc{box-shadow:none;border-radius:0;max-width:${pw};width:${pw};margin:0 auto}
 .top{background:#fff!important;color:#000;padding:6px 4px 4px}.top h2,.top p{color:#000}.logo{box-shadow:none;padding:0}
 .card,.sum{box-shadow:none;margin:6px 4px;background:#fff!important;border-radius:0;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:6px 2px}
 .tot span:last-child{color:#000}.bd.pv{display:none}.zz{display:none}
 .it{border-color:#999}.pay{border:1px solid #000}
}
</style></head><body><div class="rc">
<div class="top"><div class="logo"><img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(storeName)}" style="height:${logoH};display:block;-webkit-print-color-adjust:exact;print-color-adjust:exact"></div><p>Thank you for shopping with us</p></div>
<div class="card"><div class="meta"><div>Receipt #<b>${rno}</b></div><div>Date<b>${dt}</b></div><div style="grid-column:1/-1">Customer<b>${escapeHtml(r.customer || 'Walk-in Customer')}</b></div></div></div>
${badge}
<div class="items"><h4>Items</h4>${rows}</div>
<div class="sum"><div class="sr"><span>Subtotal</span><span>${escapeHtml(formatPKR(r.subtotal || 0))}</span></div>${
    Number(r.discount)
      ? `<div class="sr"><span>Discount</span><span>- ${escapeHtml(formatPKR(r.discount))}</span></div>`
      : ''
  }<div class="tot"><span>TOTAL</span><span>${escapeHtml(formatPKR(r.total || 0))}</span></div><span class="pay">${payIcon} ${escapeHtml(pay)}</span></div>
<div class="thx">★ Thank you for your business! ★</div>
<div class="ft">
  <div><b>${escapeHtml(storeName)}</b><br>Shop No. 39/40, MZ Mobile Market, Metroville SITE, Karachi<br>03432012981</div>
  <div>Thank you for your business!</div>
</div>
<div class="zz"></div></div></body></html>`;
}

export const ReceiptModal: React.FC = () => {
  const {
    receiptModal,
    closeReceiptModal,
    settings,
    waOffer,
    sendWhatsAppForSales,
    showToast,
  } = useErpData();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const autoPrintDoneRef = useRef(false);

  useEffect(() => {
    autoPrintDoneRef.current = false;
  }, [receiptModal]);

  if (!receiptModal) return null;

  const { receipt, mode, autoPrint, hasPhone } = receiptModal;
  const html = buildPOSReceiptHTML(receipt, mode, settings.printerPaper, settings.storeName);

  const handlePrint = () => {
    const f = frameRef.current;
    if (!f?.contentWindow) return;
    try {
      f.contentWindow.focus();
      f.contentWindow.print();
    } catch {
      showToast('Printing is not available in this view. Please use Chrome / printer dialog.', false);
    }
  };

  const handleCompleteFromPreview = () => {
    closeReceiptModal();
    window.dispatchEvent(new CustomEvent('ghani-pos-complete-from-preview'));
  };

  return (
    <div
      id="posRcModal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15,23,42,.72)',
        display: 'flex',
        flexDirection: 'column',
        WebkitBackdropFilter: 'blur(3px)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 14px',
          color: '#fff',
          fontWeight: 700,
        }}
      >
        <span>🧾 Receipt ({settings.printerPaper === 'A4' ? 'A4' : `${settings.printerPaper}mm`})</span>
        <button
          type="button"
          onClick={closeReceiptModal}
          style={{
            background: '#ffffff26',
            border: 0,
            color: '#fff',
            borderRadius: '50%',
            width: 34,
            height: 34,
            fontSize: 16,
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>

      <div
        style={{
          flex: 1,
          overflow: 'auto',
          WebkitOverflowScrolling: 'touch',
          padding: '0 6px',
        }}
      >
        <iframe
          ref={frameRef}
          id="posRcFrame"
          title="Receipt Preview"
          srcDoc={html}
          onLoad={() => {
            const f = frameRef.current;
            if (f?.contentDocument?.documentElement) {
              try {
                const h = f.contentDocument.documentElement.scrollHeight;
                f.style.height = `${h + 16}px`;
              } catch {
                // ignore
              }
            }
            if (autoPrint && !autoPrintDoneRef.current) {
              autoPrintDoneRef.current = true;
              setTimeout(handlePrint, 350);
            }
          }}
          style={{
            width: '100%',
            border: 0,
            background: 'transparent',
            minHeight: 440,
            display: 'block',
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          gap: 8,
          padding: '10px 12px calc(10px + env(safe-area-inset-bottom))',
          background: '#fff',
          boxShadow: '0 -6px 20px #0003',
        }}
      >
        {mode === 'preview' ? (
          <>
            <button
              type="button"
              onClick={closeReceiptModal}
              style={{
                border: 0,
                borderRadius: 12,
                padding: '13px 10px',
                fontWeight: 700,
                fontSize: 14,
                color: '#fff',
                flex: 1,
                minWidth: 0,
                cursor: 'pointer',
                background: '#64748b',
              }}
            >
              ✕ Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              style={{
                border: 0,
                borderRadius: 12,
                padding: '13px 10px',
                fontWeight: 700,
                fontSize: 14,
                color: '#fff',
                flex: 1,
                minWidth: 0,
                cursor: 'pointer',
                background: 'linear-gradient(135deg,#2563eb,#7c3aed)',
              }}
            >
              🖨 Print
            </button>
            <button
              type="button"
              onClick={handleCompleteFromPreview}
              style={{
                border: 0,
                borderRadius: 12,
                padding: '13px 10px',
                fontWeight: 700,
                fontSize: 14,
                color: '#fff',
                flex: 1,
                minWidth: 0,
                cursor: 'pointer',
                background: 'linear-gradient(135deg,#16a34a,#15803d)',
              }}
            >
              ✓ Complete Sale
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handlePrint}
              style={{
                border: 0,
                borderRadius: 12,
                padding: '13px 10px',
                fontWeight: 700,
                fontSize: 14,
                color: '#fff',
                flex: 1,
                minWidth: 0,
                cursor: 'pointer',
                background: 'linear-gradient(135deg,#2563eb,#7c3aed)',
              }}
            >
              🖨 Print Receipt
            </button>
            {hasPhone && waOffer && (
              <button
                type="button"
                onClick={() => sendWhatsAppForSales(waOffer)}
                style={{
                  border: 0,
                  borderRadius: 12,
                  padding: '13px 10px',
                  fontWeight: 700,
                  fontSize: 14,
                  color: '#fff',
                  flex: 1,
                  minWidth: 0,
                  cursor: 'pointer',
                  background: '#25d366',
                }}
              >
                📲 WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={closeReceiptModal}
              style={{
                border: 0,
                borderRadius: 12,
                padding: '13px 10px',
                fontWeight: 700,
                fontSize: 14,
                color: '#fff',
                flex: 1,
                minWidth: 0,
                cursor: 'pointer',
                background: '#64748b',
              }}
            >
              {mode === 'done' ? '＋ New Sale' : '✕ Close'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

interface PrintPreviewModalProps {
  open: boolean;
  title: string;
  html: string;
  onClose: () => void;
  onExportPdf?: () => void;
  onExportExcel?: () => void;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  title,
  html,
  onClose,
  onExportPdf,
  onExportExcel,
}) => {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  if (!open) return null;

  const handlePrint = () => {
    try {
      frameRef.current?.contentWindow?.focus();
      frameRef.current?.contentWindow?.print();
    } catch {
      // ignore
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99998,
        background: 'rgba(15,23,42,.74)',
        display: 'flex',
        flexDirection: 'column',
        WebkitBackdropFilter: 'blur(3px)',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 14px',
          color: '#fff',
          fontWeight: 700,
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span>🖨 {title}</span>
        <div className="actions">
          <button type="button" className="btn blue btn-sm" onClick={handlePrint}>
            🖨 Print / Save PDF
          </button>
          {onExportPdf && (
            <button type="button" className="btn green btn-sm" onClick={onExportPdf}>
              📄 Download PDF
            </button>
          )}
          {onExportExcel && (
            <button type="button" className="btn light btn-sm" onClick={onExportExcel}>
              📊 Excel
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#ffffff26',
              border: 0,
              color: '#fff',
              borderRadius: '50%',
              width: 32,
              height: 32,
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '0 10px 14px' }}>
        <iframe
          ref={frameRef}
          title={title}
          srcDoc={html}
          style={{
            width: '100%',
            maxWidth: 1060,
            minHeight: '82vh',
            margin: '0 auto',
            display: 'block',
            border: 0,
            borderRadius: 12,
            background: '#fff',
          }}
        />
      </div>
    </div>
  );
};
