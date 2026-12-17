import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';
import { type PosCartItem, useErpData } from '../contexts/ErpDataContext';
import type { PaymentMethod } from '../types/erp';
import {
  formatPKR,
  generateIdempotencyKey,
  normalizeName,
  nowFormatted,
  posClean,
  posKey,
} from '../utils/calculations';

function playPosBeep(ok = true) {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = ok ? 920 : 260;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close().catch(() => {});
    }, ok ? 90 : 180);
  } catch {
    // ignore audio block
  }
}

function makeZxReader() {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.QR_CODE,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

function decodeCanvasWithZXing(reader: MultiFormatReader, canvas: HTMLCanvasElement): string {
  try {
    const lum = new HTMLCanvasElementLuminanceSource(canvas);
    const bmp = new BinaryBitmap(new HybridBinarizer(lum));
    return reader.decode(bmp).getText();
  } catch {
    return '';
  }
}

export const PosPage: React.FC = () => {
  const {
    settings,
    mobiles,
    accessories,
    phoneLookup,
    lastReceipt,
    checkoutPOS,
    openReceiptModal,
    showToast,
  } = useErpData();

  const [barcodeInput, setBarcodeInput] = useState('');
  const [scanMsg, setScanMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | 'mobile' | 'accessory'>('all');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [payment, setPayment] = useState<PaymentMethod>('Cash');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  // Camera scanner state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState('Starting camera...');

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const cameraActiveRef = useRef(false);
  const idempotencyRef = useRef<string>(generateIdempotencyKey('pos'));

  const catalog = useMemo(() => {
    const mobItems = mobiles
      .filter((m) => (Number(m.good) || 0) > 0)
      .map((m) => ({
        kind: 'Mobile' as const,
        id: m.id,
        name: `${m.name}${m.storage ? ` ${m.storage}` : ''}`,
        imei: m.imei || '',
        barcode: m.barcode || '',
        cost: Number(m.cost) || 0,
        price: Number(m.salePrice) || 0,
        stock: Number(m.good) || 0,
      }));
    const accItems = accessories
      .filter((a) => (Number(a.good) || 0) > 0)
      .map((a) => ({
        kind: 'Accessory' as const,
        id: a.id,
        name: a.name,
        imei: '',
        barcode: a.barcode || '',
        cost: Number(a.cost) || 0,
        price: Number(a.price) || 0,
        stock: Number(a.good) || 0,
      }));
    return [...mobItems, ...accItems];
  }, [mobiles, accessories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter(
        (x) =>
          (category === 'all' ||
            (category === 'mobile' && x.kind === 'Mobile') ||
            (category === 'accessory' && x.kind === 'Accessory')) &&
          (!q ||
            `${x.name} ${x.imei} ${x.barcode}`.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [catalog, search, category]);

  const addItemToCart = useCallback(
    (entry: (typeof catalog)[number]) => {
      if (entry.stock < 1) {
        setScanMsg({ text: `Out of stock: ${entry.name}`, ok: false });
        playPosBeep(false);
        return;
      }

      setCart((prev) => {
        if (entry.kind === 'Mobile') {
          if (prev.some((c) => c.kind === 'Mobile' && c.id === entry.id)) {
            setScanMsg({ text: `Already in cart: ${entry.name}`, ok: false });
            playPosBeep(false);
            return prev;
          }
          playPosBeep(true);
          setScanMsg({ text: `Added: ${entry.name}`, ok: true });
          return [
            ...prev,
            {
              kind: 'Mobile',
              id: entry.id,
              name: entry.name,
              imei: entry.imei,
              barcode: entry.barcode,
              cost: entry.cost,
              origPrice: entry.price,
              price: entry.price,
              stock: entry.stock,
              qty: 1,
            },
          ];
        }

        const existing = prev.find((c) => c.kind === 'Accessory' && c.id === entry.id);
        if (existing) {
          if (existing.qty >= entry.stock) {
            setScanMsg({ text: `Max stock reached for ${entry.name}`, ok: false });
            playPosBeep(false);
            return prev;
          }
          playPosBeep(true);
          setScanMsg({ text: `Added: ${entry.name} (${existing.qty + 1})`, ok: true });
          return prev.map((c) =>
            c.kind === 'Accessory' && c.id === entry.id ? { ...c, qty: c.qty + 1 } : c
          );
        }

        playPosBeep(true);
        setScanMsg({ text: `Added: ${entry.name}`, ok: true });
        return [
          ...prev,
          {
            kind: 'Accessory',
            id: entry.id,
            name: entry.name,
            imei: '',
            barcode: entry.barcode,
            cost: entry.cost,
            origPrice: entry.price,
            price: entry.price,
            stock: entry.stock,
            qty: 1,
          },
        ];
      });
    },
    []
  );

  const handleScanCode = useCallback(
    (explicitCode?: string) => {
      const raw = posClean(explicitCode !== undefined ? explicitCode : barcodeInput);
      if (!raw) return;
      const key = posKey(raw);
      setBarcodeInput('');

      // Exact match on barcode or IMEI first
      let match = catalog.find(
        (x) =>
          (x.barcode && posKey(x.barcode) === key) ||
          (x.imei && posKey(x.imei) === key)
      );
      if (!match) {
        match = catalog.find(
          (x) =>
            posKey(x.name) === key ||
            x.name.toLowerCase().includes(raw.toLowerCase()) ||
            (x.imei && x.imei.includes(raw))
        );
      }

      if (!match) {
        playPosBeep(false);
        setScanMsg({ text: `No matching product found for "${raw}"`, ok: false });
        return;
      }

      addItemToCart(match);
    },
    [barcodeInput, catalog, addItemToCart]
  );

  // USB / Bluetooth hardware scanner support even if input is not focused
  useEffect(() => {
    let buf = '';
    let lastT = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (cameraOpen) return;
      if (document.querySelector('.modal.open') || document.getElementById('posRcModal')) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const n = Date.now();
      if (e.key === 'Enter') {
        if (buf.length >= 3 && n - lastT < 300) {
          e.preventDefault();
          e.stopPropagation();
          const code = buf;
          buf = '';
          handleScanCode(code);
        } else {
          buf = '';
        }
        return;
      }
      if (e.key && e.key.length === 1) {
        if (n - lastT > 100) buf = '';
        buf += e.key;
        lastT = n;
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [cameraOpen, handleScanCode]);

  const stopCameraScanner = useCallback(() => {
    cameraActiveRef.current = false;
    if (scanTimerRef.current) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, [stopCameraScanner]);

  const startCameraScanner = async () => {
    setCameraOpen(true);
    setCameraStatus('Starting camera...');

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus(
        '❌ Camera requires HTTPS / Chrome. Use 📸 Scan from Photo below.'
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        if (
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'SecurityError')
        ) {
          throw err;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = stream;
      cameraActiveRef.current = true;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
        detect: (src: HTMLVideoElement | HTMLCanvasElement) => Promise<{ rawValue?: string }[]>;
      };
      const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor & { getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;

      let detector: InstanceType<BarcodeDetectorCtor> | null = null;
      if (BD) {
        try {
          let fmts = ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'itf'];
          if (BD.getSupportedFormats) {
            const sup = await BD.getSupportedFormats();
            fmts = fmts.filter((f) => sup.includes(f));
          }
          if (fmts.length) detector = new BD({ formats: fmts });
        } catch {
          detector = null;
        }
      }

      const zxReader = detector ? null : makeZxReader();
      const canvas = document.createElement('canvas');
      let nativeFails = 0;
      let fallbackReader = zxReader;

      setCameraStatus('✅ Camera ready — point at barcode or IMEI');

      const loop = async () => {
        if (!cameraActiveRef.current) return;
        const vid = videoRef.current;
        if (vid && vid.readyState >= 2 && vid.videoWidth) {
          try {
            if (detector) {
              try {
                const codes = await detector.detect(vid);
                nativeFails = 0;
                const val = codes?.[0]?.rawValue || '';
                if (val) {
                  stopCameraScanner();
                  setTimeout(() => handleScanCode(val), 100);
                  return;
                }
              } catch {
                nativeFails++;
                if (nativeFails >= 5) {
                  detector = null;
                  fallbackReader = makeZxReader();
                }
              }
            } else if (fallbackReader) {
              const w = Math.min(vid.videoWidth, 960);
              const h = Math.round(vid.videoHeight * (w / vid.videoWidth));
              canvas.width = w;
              canvas.height = h;
              canvas.getContext('2d', { willReadFrequently: true })?.drawImage(vid, 0, 0, w, h);
              const v = decodeCanvasWithZXing(fallbackReader, canvas);
              if (v) {
                stopCameraScanner();
                setTimeout(() => handleScanCode(v), 100);
                return;
              }
            }
          } catch {
            // continue scanning
          }
        }
        scanTimerRef.current = window.setTimeout(loop, detector ? 180 : 250);
      };

      loop();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const msg =
        name === 'NotAllowedError'
          ? 'Camera permission denied. Allow Camera from address bar.'
          : name === 'NotFoundError'
            ? 'No camera found on this device.'
            : 'Could not open camera. Use 📸 Scan from Photo below.';
      setCameraStatus(`❌ ${msg}`);
    }
  };

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setCameraStatus('Scanning photo...');
    try {
      const bmp = await createImageBitmap(f);
      const sc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * sc);
      c.height = Math.round(bmp.height * sc);
      c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);

      let v = '';
      type BarcodeDetectorCtor = new () => {
        detect: (src: HTMLCanvasElement) => Promise<{ rawValue?: string }[]>;
      };
      const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (BD) {
        try {
          const d = new BD();
          const res = await d.detect(c);
          if (res?.[0]?.rawValue) v = res[0].rawValue;
        } catch {
          // fallback to zxing
        }
      }
      if (!v) {
        const reader = makeZxReader();
        v = decodeCanvasWithZXing(reader, c);
      }
      if (v) {
        stopCameraScanner();
        setTimeout(() => handleScanCode(v), 100);
      } else {
        setCameraStatus('❌ No barcode found in photo. Take a closer, clearer shot.');
      }
    } catch {
      setCameraStatus('❌ Photo scan failed.');
    }
  };

  const handleCustomerChange = (val: string) => {
    setCustomer(val);
    if (!phone) {
      const found = phoneLookup[normalizeName(val)];
      if (found) setPhone(found);
    }
  };

  const subtotal = useMemo(
    () => cart.reduce((a, x) => a + x.price * x.qty, 0),
    [cart]
  );

  const handlePriceEdit = (idx: number, raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return;
    setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, price: n } : c)));
  };

  const handleQtyChange = (idx: number, delta: number) => {
    setCart((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        if (c.kind === 'Mobile') return c;
        if (delta > 0 && c.qty >= c.stock) {
          showToast('Not enough stock.', false);
          return c;
        }
        return { ...c, qty: Math.max(1, c.qty + delta) };
      })
    );
  };

  const handlePreviewReceipt = () => {
    if (cart.length === 0) return showToast('Cart is empty.', false);
    openReceiptModal(
      {
        id: String(Date.now()),
        date: nowFormatted(),
        customer: customer.trim() || 'Walk-in Customer',
        payment,
        subtotal,
        discount: 0,
        total: subtotal,
        items: cart.map((x) => ({
          item: x.name,
          imei: x.imei,
          q: x.qty,
          actualPrice: x.price,
          amount: x.price * x.qty,
        })),
      },
      { mode: 'preview' }
    );
  };

  const handleCheckout = useCallback(
    async (doPrint: boolean) => {
      if (cart.length === 0) return showToast('Cart is empty.', false);
      const custName = customer.trim() || 'Walk-in Customer';
      if (payment === 'Credit' && custName === 'Walk-in Customer') {
        return showToast('For Credit sale, please enter customer name.', false);
      }
      if (submitting) return;
      setSubmitting(true);
      try {
        const shouldAutoPrint = doPrint || settings.autoPrint;
        const receipt = await checkoutPOS({
          cart,
          payment,
          customer: custName,
          phone,
          wDays: Number(warrantyDays) || 0,
          autoPrint: shouldAutoPrint,
          idempotencyKey: idempotencyRef.current,
        });
        idempotencyRef.current = generateIdempotencyKey('pos');
        const hadPhone = Boolean(phone.trim());
        setCart([]);
        setCustomer('');
        setPhone('');
        setScanMsg({ text: `✓ Sale completed (${formatPKR(receipt.total)})`, ok: true });
        openReceiptModal(receipt, {
          mode: 'done',
          autoPrint: shouldAutoPrint,
          hasPhone: hadPhone,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Checkout failed.', false);
      } finally {
        setSubmitting(false);
      }
    },
    [
      cart,
      customer,
      payment,
      phone,
      warrantyDays,
      submitting,
      settings.autoPrint,
      checkoutPOS,
      openReceiptModal,
      showToast,
    ]
  );

  // Listen to ReceiptModal "Complete Sale" action
  useEffect(() => {
    const handler = () => {
      handleCheckout(false);
    };
    window.addEventListener('ghani-pos-complete-from-preview', handler);
    return () => window.removeEventListener('ghani-pos-complete-from-preview', handler);
  }, [handleCheckout]);

  const openLastReceipt = () => {
    if (!lastReceipt) return showToast('No previous receipt found.', false);
    openReceiptModal(lastReceipt, { mode: 'old' });
  };

  return (
    <section id="pos">
      <div className="page-title">
        <h2>🛒 POS — Point of Sale</h2>
        <span className="muted">Barcode Scanner • Cart • Payment • Thermal Receipt</span>
      </div>

      <div className="pos-layout">
        <div>
          <div className="panel">
            <div className="pos-scan">
              <span style={{ fontSize: 25 }}>▣</span>
              <input
                ref={scanInputRef}
                id="posBarcode"
                autoComplete="off"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleScanCode();
                  }
                }}
                placeholder="Scan barcode / IMEI and press Enter"
              />
              <button
                type="button"
                className="btn blue"
                onClick={() => handleScanCode()}
              >
                🔎 Scan
              </button>
              <button
                type="button"
                className="btn green"
                onClick={startCameraScanner}
              >
                📷 Camera Scan
              </button>
            </div>

            <div
              id="posScanMsg"
              style={{
                minHeight: 22,
                marginTop: 6,
                fontSize: 14,
                fontWeight: 600,
                color: scanMsg ? (scanMsg.ok ? 'var(--green)' : 'var(--red)') : 'inherit',
              }}
            >
              {scanMsg?.text || ''}
            </div>

            <div className="form-note">
              USB/Bluetooth barcode scanners normally type into this box automatically. You can also
              enter barcode, IMEI or product name manually.
            </div>

            <div className="filterbar" style={{ marginTop: 10 }}>
              <input
                id="posSearch"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product / model / barcode"
              />
              <select
                id="posCategory"
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | 'mobile' | 'accessory')}
              >
                <option value="all">All Products</option>
                <option value="mobile">Mobiles</option>
                <option value="accessory">Accessories</option>
              </select>
            </div>

            <div id="posProducts" className="pos-product-grid">
              {filteredProducts.length === 0 ? (
                <div className="muted" style={{ gridColumn: '1/-1', padding: 12 }}>
                  No available products in stock.
                </div>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={`${p.kind}-${p.id}`}
                    type="button"
                    className="pos-product"
                    onClick={() => addItemToCart(p)}
                  >
                    <b>{p.name}</b>
                    <small>
                      {p.kind} • Stock: {p.stock}
                      {p.imei ? ` • ${p.imei.slice(-6)}` : ''}
                    </small>
                    <div style={{ marginTop: 4, fontWeight: 700, color: 'var(--accent)' }}>
                      {formatPKR(p.price)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="panel pos-cart">
            <div className="section-label">
              <h3 style={{ margin: 0 }}>🧾 Cart</h3>
              <button
                type="button"
                className="btn red btn-sm"
                onClick={() => {
                  setCart([]);
                  scanInputRef.current?.focus();
                }}
              >
                Clear Cart
              </button>
            </div>

            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>IMEI</th>
                    <th>Price</th>
                    <th>Qty</th>
                    <th>Total</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody id="posCart">
                  {cart.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="pos-empty">
                        Scan or select an item to start the sale.
                      </td>
                    </tr>
                  ) : (
                    cart.map((x, idx) => (
                      <tr key={`${x.kind}-${x.id}`}>
                        <td>
                          <b>{x.name}</b>
                          <br />
                          <small>{x.kind}</small>
                        </td>
                        <td>{x.imei || '-'}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={x.price}
                            onChange={(e) => handlePriceEdit(idx, e.target.value)}
                            style={{ width: 100, minWidth: 80 }}
                          />
                        </td>
                        <td>
                          <div className="pos-qty">
                            <button type="button" onClick={() => handleQtyChange(idx, -1)}>
                              −
                            </button>
                            <b>{x.qty}</b>
                            <button type="button" onClick={() => handleQtyChange(idx, 1)}>
                              +
                            </button>
                          </div>
                        </td>
                        <td>
                          <b>{formatPKR(x.price * x.qty)}</b>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn red btn-sm"
                            onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            🗑
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="panel" style={{ position: 'sticky', top: 145 }}>
          <h3>Payment</h3>
          <div className="row" style={{ marginTop: 10 }}>
            <input
              id="posCustomer"
              value={customer}
              onChange={(e) => handleCustomerChange(e.target.value)}
              placeholder="Customer / Walk-in Customer"
            />
            <input
              id="posPhone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Customer WhatsApp number (optional)"
            />
            <select
              id="posWarranty"
              title="Warranty"
              value={warrantyDays}
              onChange={(e) => setWarrantyDays(e.target.value)}
            >
              <option value="0">🛡️ No warranty</option>
              <option value="7">7 days warranty</option>
              <option value="15">15 days warranty</option>
              <option value="30">1 month warranty</option>
              <option value="90">3 months warranty</option>
              <option value="180">6 months warranty</option>
              <option value="365">1 year warranty</option>
            </select>
          </div>

          <div className="pos-payment" style={{ marginTop: 10 }}>
            <button
              type="button"
              id="posPayCash"
              className={payment === 'Cash' ? 'active' : undefined}
              onClick={() => setPayment('Cash')}
            >
              💵 Cash
            </button>
            <button
              type="button"
              id="posPayBank"
              className={payment === 'Bank' ? 'active' : undefined}
              onClick={() => setPayment('Bank')}
            >
              🏦 Bank
            </button>
            <button
              type="button"
              id="posPayCredit"
              className={payment === 'Credit' ? 'active' : undefined}
              onClick={() => setPayment('Credit')}
            >
              📒 Credit
            </button>
            <button
              type="button"
              onClick={handlePreviewReceipt}
              style={{ gridColumn: '1/-1' }}
            >
              👁 Preview Receipt
            </button>
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="row">
              <div>
                <small className="muted">Subtotal</small>
                <strong id="posSubtotal" style={{ display: 'block', fontSize: 18 }}>
                  {formatPKR(subtotal)}
                </strong>
              </div>
            </div>
            <div style={{ marginTop: 15 }}>
              <small className="muted">Grand Total</small>
              <div id="posGrandTotal" className="pos-total">
                {formatPKR(subtotal)}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn green"
            style={{ width: '100%', marginTop: 18, padding: 14, fontSize: 16 }}
            disabled={submitting}
            onClick={() => handleCheckout(false)}
          >
            {submitting ? 'Processing...' : '✓ COMPLETE SALE'}
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn blue"
              style={{ padding: 13 }}
              disabled={submitting}
              onClick={() => handleCheckout(true)}
            >
              🖨 Complete &amp; Print
            </button>
            <button
              type="button"
              className="btn light"
              style={{ padding: 13 }}
              onClick={openLastReceipt}
            >
              🧾 Last Receipt
            </button>
          </div>

          <button
            type="button"
            className="btn light"
            style={{ width: '100%', marginTop: 8 }}
            onClick={() => scanInputRef.current?.focus()}
          >
            ⌨ Focus Scanner
          </button>

          <div className="form-note" style={{ marginTop: 12 }}>
            Receipt size follows Settings: 58mm, 80mm or A4. The POS sale also updates stock, sales
            history, profit and accounts.
          </div>
        </div>
      </div>

      {/* Camera Barcode Scanner Modal */}
      {cameraOpen && (
        <div id="cameraScanModal" className="camera-scan-modal" style={{ display: 'flex' }}>
          <div className="camera-scan-box">
            <div className="camera-scan-head">
              <h3 style={{ margin: 0 }}>📷 Scan Barcode</h3>
              <button type="button" className="camera-close" onClick={stopCameraScanner}>
                ×
              </button>
            </div>
            <div className="camera-video-wrap">
              <video ref={videoRef} id="cameraScanVideo" playsInline autoPlay muted />
              <div className="camera-frame" />
            </div>
            <div id="cameraScanStatus" className="camera-status">
              {cameraStatus}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <label id="cameraPhotoBtn" className="btn light" style={{ cursor: 'pointer' }}>
                📸 Scan from Photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={handlePhotoScan}
                />
              </label>
              <button type="button" className="btn red" onClick={stopCameraScanner}>
                Close Camera
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
