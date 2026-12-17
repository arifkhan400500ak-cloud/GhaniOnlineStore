import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import type { AccessoryItem, MobileDevice, MobileType, NavSectionId } from '../types/erp';
import { formatPKR, isValidImei } from '../utils/calculations';
import {
  buildPrintableReportHtml,
  escapeHtml,
  exportToExcel,
  exportToPdf,
} from '../utils/exportHelpers';
import { PrintPreviewModal } from './ReceiptModal';

type InvFilter = 'all' | 'iphone' | 'android' | 'keypad' | 'accessory';

interface InventoryPageProps {
  activeSection: NavSectionId;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({ activeSection }) => {
  const { isAdmin } = useAuth();
  const {
    settings,
    mobiles,
    accessories,
    saveMobile,
    deleteMobile,
    saveAccessory,
    deleteAccessory,
    showToast,
  } = useErpData();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InvFilter>('all');
  const [rateListMinimized, setRateListMinimized] = useState(false);

  // Sync section routing (e.g., iphone / android / keypad / accessories / rateList)
  useEffect(() => {
    if (activeSection === 'iphone') setFilter('iphone');
    else if (activeSection === 'android') setFilter('android');
    else if (activeSection === 'keypad') setFilter('keypad');
    else if (activeSection === 'accessories') setFilter('accessory');
    else if (activeSection === 'inventory') setFilter('all');
  }, [activeSection]);

  // Mobile modal state
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [editingMobile, setEditingMobile] = useState<MobileDevice | null>(null);
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState<MobileType>('iPhone');
  const [mBrand, setMBrand] = useState('');
  const [mRam, setMRam] = useState('');
  const [mStorage, setMStorage] = useState('');
  const [mImei, setMImei] = useState('');
  const [mBarcode, setMBarcode] = useState('');
  const [mCost, setMCost] = useState('');
  const [mMarket, setMMarket] = useState('');
  const [mSale, setMSale] = useState('');
  const [mQty, setMQty] = useState('1');
  const [savingMobile, setSavingMobile] = useState(false);

  // Accessory modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AccessoryItem | null>(null);
  const [iName, setIName] = useState('');
  const [iCat, setICat] = useState('');
  const [iBrand, setIBrand] = useState('');
  const [iBarcode, setIBarcode] = useState('');
  const [iCost, setICost] = useState('');
  const [iPrice, setIPrice] = useState('');
  const [iQty, setIQty] = useState('1');
  const [savingItem, setSavingItem] = useState(false);

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'mobile'; item: MobileDevice }
    | { kind: 'accessory'; item: AccessoryItem }
    | null
  >(null);

  // Print preview modal
  const [printModal, setPrintModal] = useState<{ title: string; html: string } | null>(null);

  const q = search.trim().toLowerCase();

  const filteredMobiles = useMemo(() => {
    return mobiles
      .filter(
        (m) =>
          !q ||
          [m.name, m.imei, m.brand, m.type, m.ram, m.storage, m.barcode]
            .join(' ')
            .toLowerCase()
            .includes(q)
      )
      .filter((m) => filter === 'all' || filter === String(m.type || 'Android').toLowerCase());
  }, [mobiles, q, filter]);

  const filteredItems = useMemo(() => {
    return accessories
      .filter(
        (i) =>
          !q ||
          [i.name, i.cat, i.brand, i.barcode].join(' ').toLowerCase().includes(q)
      )
      .filter(() => filter === 'all' || filter === 'accessory');
  }, [accessories, q, filter]);

  const iphoneList = useMemo(
    () => filteredMobiles.filter((m) => (m.type || 'Android').toLowerCase() === 'iphone'),
    [filteredMobiles]
  );
  const androidList = useMemo(
    () => filteredMobiles.filter((m) => (m.type || 'Android').toLowerCase() === 'android'),
    [filteredMobiles]
  );
  const keypadList = useMemo(
    () => filteredMobiles.filter((m) => (m.type || 'Android').toLowerCase() === 'keypad'),
    [filteredMobiles]
  );

  const kpis = useMemo(() => {
    const iphoneCount = mobiles
      .filter((m) => (m.type || 'Android').toLowerCase() === 'iphone')
      .reduce((a, m) => a + (Number(m.good) || 0), 0);
    const androidCount = mobiles
      .filter((m) => (m.type || 'Android').toLowerCase() === 'android')
      .reduce((a, m) => a + (Number(m.good) || 0), 0);
    const keypadCount = mobiles
      .filter((m) => (m.type || 'Android').toLowerCase() === 'keypad')
      .reduce((a, m) => a + (Number(m.good) || 0), 0);
    const accessoryCount = accessories.reduce((a, i) => a + (Number(i.good) || 0), 0);
    const stockValue =
      accessories.reduce((a, i) => a + (Number(i.good) || 0) * (Number(i.cost) || 0), 0) +
      mobiles.reduce((a, m) => a + (Number(m.good) || 0) * (Number(m.cost) || 0), 0);
    return { iphoneCount, androidCount, keypadCount, accessoryCount, stockValue };
  }, [mobiles, accessories]);

  const rateListRows = useMemo(() => {
    return mobiles
      .slice()
      .sort(
        (a, b) =>
          String(a.brand || '').localeCompare(String(b.brand || '')) ||
          String(a.name || '').localeCompare(String(b.name || ''))
      );
  }, [mobiles]);

  const rateTotals = useMemo(() => {
    const totalCount = mobiles.reduce((a, m) => a + (Number(m.good) || 0), 0);
    const totalSale = mobiles.reduce(
      (a, m) => a + (Number(m.good) || 0) * (Number(m.salePrice) || 0),
      0
    );
    const totalMarket = mobiles.reduce(
      (a, m) => a + (Number(m.good) || 0) * (Number(m.marketPrice) || 0),
      0
    );
    return { totalCount, totalSale, totalMarket };
  }, [mobiles]);

  const openMobileForm = (mobile?: MobileDevice, presetType?: MobileType) => {
    if (mobile) {
      setEditingMobile(mobile);
      setMName(mobile.name || '');
      setMType(mobile.type || 'Android');
      setMBrand(mobile.brand || '');
      setMRam(mobile.ram || '');
      setMStorage(mobile.storage || '');
      setMImei(mobile.imei || '');
      setMBarcode(mobile.barcode || '');
      setMCost(String(mobile.cost ?? ''));
      setMMarket(String(mobile.marketPrice ?? ''));
      setMSale(String(mobile.salePrice ?? ''));
      setMQty(String(mobile.good ?? 0));
    } else {
      const t = presetType || 'iPhone';
      setEditingMobile(null);
      setMName('');
      setMType(t);
      setMBrand(t === 'iPhone' ? 'Apple' : '');
      setMRam('');
      setMStorage('');
      setMImei('');
      setMBarcode('');
      setMCost('');
      setMMarket('');
      setMSale('');
      setMQty('1');
    }
    setMobileModalOpen(true);
  };

  const handleSaveMobile = async () => {
    const cleanName = mName.trim();
    const cleanImei = mImei.trim();
    const cost = Number(mCost);
    const market = Number(mMarket || 0);
    const sale = Number(mSale);
    const qty = Number(mQty);

    if (!cleanName) return showToast('Mobile name / model is required.', false);
    if (!isValidImei(cleanImei)) return showToast('IMEI must be 4–15 digits.', false);
    if (
      cleanImei &&
      mobiles.some((m) => m.id !== editingMobile?.id && m.imei.trim() === cleanImei)
    ) {
      return showToast('This IMEI already exists in inventory.', false);
    }
    if (!Number.isFinite(cost) || cost < 0) return showToast('Enter a valid purchase price.', false);
    if (!Number.isFinite(sale) || sale < 0) return showToast('Enter a valid default sale price.', false);
    if (!Number.isFinite(qty) || qty < 0) return showToast('Enter a valid stock quantity.', false);

    setSavingMobile(true);
    try {
      await saveMobile({
        id: editingMobile?.id,
        name: cleanName,
        type: mType,
        brand: mBrand.trim() || (mType === 'iPhone' ? 'Apple' : ''),
        ram: mRam.trim(),
        storage: mStorage.trim(),
        imei: cleanImei,
        barcode: mBarcode.trim(),
        cost,
        marketPrice: Number.isFinite(market) && market >= 0 ? market : 0,
        salePrice: sale,
        good: Math.floor(qty),
      });
      setMobileModalOpen(false);
      showToast(editingMobile ? 'Mobile updated.' : 'Mobile added to inventory.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save mobile.', false);
    } finally {
      setSavingMobile(false);
    }
  };

  const openItemForm = (item?: AccessoryItem) => {
    if (item) {
      setEditingItem(item);
      setIName(item.name || '');
      setICat(item.cat || '');
      setIBrand(item.brand || '');
      setIBarcode(item.barcode || '');
      setICost(String(item.cost ?? ''));
      setIPrice(String(item.price ?? ''));
      setIQty(String(item.good ?? 0));
    } else {
      setEditingItem(null);
      setIName('');
      setICat('');
      setIBrand('');
      setIBarcode('');
      setICost('');
      setIPrice('');
      setIQty('1');
    }
    setItemModalOpen(true);
  };

  const handleSaveAccessory = async () => {
    const cleanName = iName.trim();
    const cost = Number(iCost);
    const price = Number(iPrice);
    const qty = Number(iQty);

    if (!cleanName) return showToast('Item name is required.', false);
    if (!Number.isFinite(cost) || cost < 0) return showToast('Enter a valid purchase price.', false);
    if (!Number.isFinite(price) || price < 0) return showToast('Enter a valid sale price.', false);
    if (!Number.isFinite(qty) || qty < 0) return showToast('Enter a valid quantity.', false);

    setSavingItem(true);
    try {
      await saveAccessory({
        id: editingItem?.id,
        name: cleanName,
        cat: iCat.trim(),
        brand: iBrand.trim(),
        barcode: iBarcode.trim(),
        cost,
        price,
        good: Math.floor(qty),
      });
      setItemModalOpen(false);
      showToast(editingItem ? 'Accessory updated.' : 'Accessory added to inventory.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save accessory.', false);
    } finally {
      setSavingItem(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'mobile') {
        await deleteMobile(confirmDelete.item);
        showToast('Mobile removed.');
      } else {
        await deleteAccessory(confirmDelete.item);
        showToast('Accessory removed.');
      }
      setConfirmDelete(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', false);
    }
  };

  const openRateListPrint = () => {
    const bodyRows = rateListRows
      .map(
        (m) =>
          `<tr><td>${escapeHtml(m.brand || '-')}</td><td><b>${escapeHtml(
            m.name || '-'
          )}</b></td><td>${escapeHtml(m.type || '-')}</td><td>${escapeHtml(
            m.ram || '-'
          )}</td><td>${escapeHtml(m.storage || '-')}</td><td>${escapeHtml(
            formatPKR(m.cost || 0)
          )}</td><td>${escapeHtml(formatPKR(m.marketPrice || 0))}</td><td><b>${escapeHtml(
            formatPKR(m.salePrice || 0)
          )}</b></td><td>${Number(m.good) || 0}</td></tr>`
      )
      .join('');
    const html = buildPrintableReportHtml(
      'Mobile Rate List',
      `<h3>Mobile Rate List</h3>
      <div class="summary">
        <div class="box">Total Mobile<b>${rateTotals.totalCount} pcs</b></div>
        <div class="box">Total Sale Rate Value<b>${escapeHtml(formatPKR(rateTotals.totalSale))}</b></div>
        <div class="box">Total Market Rate Value<b>${escapeHtml(formatPKR(rateTotals.totalMarket))}</b></div>
      </div>
      <table><thead><tr><th>Brand</th><th>Model</th><th>Type</th><th>RAM</th><th>Storage</th><th>Purchase Price</th><th>Market Rate</th><th>Sale Rate</th><th>Stock</th></tr></thead><tbody>${
        bodyRows || '<tr><td colspan="9">No mobile records.</td></tr>'
      }</tbody></table>`,
      settings.storeName
    );
    setPrintModal({ title: 'Mobile Rate List', html });
  };

  const downloadRateListPdf = () => {
    exportToPdf(
      `ghani-mobile-rate-list-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Mobile Rate List',
      ['Brand', 'Model', 'Type', 'RAM', 'Storage', 'Purchase', 'Market Rate', 'Sale Rate', 'Stock'],
      rateListRows.map((m) => [
        m.brand || '-',
        m.name || '-',
        m.type || '-',
        m.ram || '-',
        m.storage || '-',
        formatPKR(m.cost || 0),
        formatPKR(m.marketPrice || 0),
        formatPKR(m.salePrice || 0),
        Number(m.good) || 0,
      ]),
      [
        { label: 'Total Mobile', value: `${rateTotals.totalCount} pcs` },
        { label: 'Sale Rate Value', value: formatPKR(rateTotals.totalSale) },
        { label: 'Market Rate Value', value: formatPKR(rateTotals.totalMarket) },
      ],
      settings.storeName
    );
  };

  const downloadRateListExcel = () => {
    exportToExcel(
      `ghani-mobile-rate-list-${new Date().toISOString().slice(0, 10)}.xlsx`,
      'Mobile Rate List',
      ['Brand', 'Model', 'Type', 'RAM', 'Storage', 'IMEI', 'Purchase Price', 'Market Rate', 'Sale Rate', 'Stock'],
      rateListRows.map((m) => [
        m.brand || '-',
        m.name || '-',
        m.type || '-',
        m.ram || '-',
        m.storage || '-',
        m.imei || '-',
        Number(m.cost) || 0,
        Number(m.marketPrice) || 0,
        Number(m.salePrice) || 0,
        Number(m.good) || 0,
      ])
    );
  };

  const renderMobileTable = (rows: MobileDevice[], emptyText: string) => (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Model</th>
            <th>Type</th>
            <th>Brand</th>
            <th>RAM</th>
            <th>Storage</th>
            <th>IMEI</th>
            <th>Purchase</th>
            <th>Market</th>
            <th>Sale</th>
            <th>Good</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={11} className="muted">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((m) => (
              <tr key={m.id}>
                <td>
                  <b>{m.name}</b>
                </td>
                <td>
                  <span className="badge-type">{m.type || 'Android'}</span>
                </td>
                <td>{m.brand || '-'}</td>
                <td>{m.ram || '-'}</td>
                <td>{m.storage || '-'}</td>
                <td>{m.imei || '-'}</td>
                <td>{formatPKR(m.cost)}</td>
                <td>{formatPKR(m.marketPrice)}</td>
                <td>{formatPKR(m.salePrice)}</td>
                <td>{m.good}</td>
                <td className="action-cell">
                  <button
                    type="button"
                    className="btn light btn-sm"
                    onClick={() => openMobileForm(m)}
                  >
                    ✏️ Edit
                  </button>{' '}
                  {isAdmin && (
                    <button
                      type="button"
                      className="btn red btn-sm"
                      onClick={() => setConfirmDelete({ kind: 'mobile', item: m })}
                    >
                      🗑 Delete
                    </button>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  const showRateListOnly = activeSection === 'rateList';

  return (
    <section id="inventory">
      <div className="page-title">
        <h2>{showRateListOnly ? '💰 Mobile Rate List' : 'Inventory'}</h2>
        <span className="muted">
          {showRateListOnly
            ? 'Sorted mobile pricing & stock valuation'
            : 'Professional stock control'}
        </span>
      </div>

      {!showRateListOnly && (
        <>
          <div className="panel">
            <div className="section-label">
              <div>
                <h3 style={{ margin: 0 }}>📦 Stock Overview</h3>
                <div className="form-note">Search by model, IMEI, brand or category.</div>
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className="btn green"
                  onClick={() => openMobileForm(undefined, 'iPhone')}
                >
                  + Add iPhone
                </button>
                <button
                  type="button"
                  className="btn blue"
                  onClick={() => openMobileForm(undefined, 'Android')}
                >
                  + Add Android Phone
                </button>
                <button
                  type="button"
                  className="btn light"
                  onClick={() => openMobileForm(undefined, 'Keypad')}
                >
                  + Add Keypad Mobile
                </button>
              </div>
            </div>

            <div className="stock-kpis">
              <div className="stock-kpi">
                <small>iPhone Stock</small>
                <strong id="iPhoneStockKpi">{kpis.iphoneCount} pcs</strong>
              </div>
              <div className="stock-kpi">
                <small>Android Stock</small>
                <strong id="androidStockKpi">{kpis.androidCount} pcs</strong>
              </div>
              <div className="stock-kpi">
                <small>Keypad Mobile Stock</small>
                <strong id="keypadStockKpi">{kpis.keypadCount} pcs</strong>
              </div>
              <div className="stock-kpi">
                <small>Accessories Stock</small>
                <strong id="accessoryStockKpi">{kpis.accessoryCount} pcs</strong>
              </div>
              <div className="stock-kpi">
                <small>Total Stock Value</small>
                <strong id="inventoryValueKpi">{formatPKR(kpis.stockValue)}</strong>
              </div>
            </div>

            <div className="inventory-toolbar">
              <input
                id="inventorySearch"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="🔎 Search mobile, IMEI, brand, category or accessory..."
              />
              <div className="segmented">
                {(
                  [
                    ['all', 'All'],
                    ['iphone', 'iPhone'],
                    ['android', 'Android'],
                    ['keypad', 'Keypad'],
                    ['accessory', 'Accessories'],
                  ] as [InvFilter, string][]
                ).map(([fKey, label]) => (
                  <button
                    key={fKey}
                    type="button"
                    className={filter === fKey ? 'active' : undefined}
                    onClick={() => setFilter(fKey)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {(filter === 'all' || filter === 'iphone') && (
            <div className="panel">
              <div className="section-label">
                <h3 style={{ margin: 0 }}>🍎 iPhone Inventory</h3>
                <button
                  type="button"
                  className="btn green"
                  onClick={() => openMobileForm(undefined, 'iPhone')}
                >
                  + Add iPhone
                </button>
              </div>
              {renderMobileTable(iphoneList, 'No matching iPhone stock.')}
            </div>
          )}

          {(filter === 'all' || filter === 'android') && (
            <div className="panel">
              <div className="section-label">
                <h3 style={{ margin: 0 }}>🤖 Android Inventory</h3>
                <button
                  type="button"
                  className="btn blue"
                  onClick={() => openMobileForm(undefined, 'Android')}
                >
                  + Add Android Phone
                </button>
              </div>
              {renderMobileTable(androidList, 'No matching Android stock.')}
            </div>
          )}

          {(filter === 'all' || filter === 'keypad') && (
            <div className="panel">
              <div className="section-label">
                <h3 style={{ margin: 0 }}>🔢 Keypad Mobile Inventory</h3>
                <button
                  type="button"
                  className="btn light"
                  onClick={() => openMobileForm(undefined, 'Keypad')}
                >
                  + Add Keypad Mobile
                </button>
              </div>
              {renderMobileTable(keypadList, 'No matching Keypad Mobile stock.')}
            </div>
          )}

          {(filter === 'all' || filter === 'accessory') && (
            <div className="panel">
              <div className="section-label">
                <h3 style={{ margin: 0 }}>🎧 Accessories Inventory</h3>
                <button type="button" className="btn" onClick={() => openItemForm()}>
                  + Add Accessory
                </button>
              </div>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Category</th>
                      <th>Brand</th>
                      <th>Cost</th>
                      <th>Sale</th>
                      <th>Good</th>
                      <th>Damage</th>
                      <th>Value</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="muted">
                          No matching accessories.
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((i) => (
                        <tr key={i.id}>
                          <td>{i.name}</td>
                          <td>{i.cat || '-'}</td>
                          <td>{i.brand || '-'}</td>
                          <td>{formatPKR(i.cost)}</td>
                          <td>{formatPKR(i.price)}</td>
                          <td>{i.good}</td>
                          <td className="danger">{i.damage || 0}</td>
                          <td>{formatPKR((Number(i.good) || 0) * (Number(i.cost) || 0))}</td>
                          <td className="action-cell">
                            <button
                              type="button"
                              className="btn light btn-sm"
                              onClick={() => openItemForm(i)}
                            >
                              ✏️ Edit
                            </button>{' '}
                            {isAdmin && (
                              <button
                                type="button"
                                className="btn red btn-sm"
                                onClick={() => setConfirmDelete({ kind: 'accessory', item: i })}
                              >
                                🗑 Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Mobile Rate List Panel */}
      <div className={`panel collapsible-panel${rateListMinimized ? ' is-minimized' : ''}`}>
        <div className="section-label">
          <h3 style={{ margin: 0 }}>💰 Mobile Rate List</h3>
          <div className="panel-actions">
            {!showRateListOnly && (
              <button
                type="button"
                className="btn light btn-sm"
                onClick={() => setRateListMinimized((v) => !v)}
              >
                {rateListMinimized ? '➕ Expand' : '➖ Minimize'}
              </button>
            )}
            <button type="button" className="btn blue btn-sm" onClick={openRateListPrint}>
              🖨 Print Rate List PDF
            </button>
            <button type="button" className="btn green btn-sm" onClick={downloadRateListPdf}>
              📄 PDF
            </button>
            <button type="button" className="btn light btn-sm" onClick={downloadRateListExcel}>
              📊 Excel
            </button>
          </div>
        </div>

        <div className="stock-kpis mobile-rate-kpis">
          <div className="stock-kpi">
            <small>Total Mobile</small>
            <strong id="mobileRateCount">{rateTotals.totalCount} pcs</strong>
          </div>
          <div className="stock-kpi">
            <small>Total Sale Rate Value</small>
            <strong id="mobileRateSaleTotal">{formatPKR(rateTotals.totalSale)}</strong>
          </div>
          <div className="stock-kpi">
            <small>Total Market Rate Value</small>
            <strong id="mobileRateMarketTotal">{formatPKR(rateTotals.totalMarket)}</strong>
          </div>
        </div>

        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Brand</th>
                <th>Model</th>
                <th>Type</th>
                <th>RAM</th>
                <th>Storage</th>
                <th>Purchase Price</th>
                <th>Market Rate</th>
                <th>Sale Rate</th>
                <th>Stock</th>
              </tr>
            </thead>
            <tbody>
              {rateListRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="muted">
                    No mobile rate list records.
                  </td>
                </tr>
              ) : (
                rateListRows.map((m) => (
                  <tr key={m.id}>
                    <td>{m.brand || '-'}</td>
                    <td>
                      <b>{m.name || '-'}</b>
                    </td>
                    <td>{m.type || '-'}</td>
                    <td>{m.ram || '-'}</td>
                    <td>{m.storage || '-'}</td>
                    <td>{formatPKR(m.cost || 0)}</td>
                    <td>{formatPKR(m.marketPrice || 0)}</td>
                    <td>
                      <b>{formatPKR(m.salePrice || 0)}</b>
                    </td>
                    <td>{Number(m.good) || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Accessory Modal */}
      {itemModalOpen && (
        <div className="modal open" onClick={() => setItemModalOpen(false)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>{editingItem ? 'Edit Accessory' : 'Add Accessory'}</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setItemModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="row">
              <div>
                <label>Item Name</label>
                <input
                  value={iName}
                  onChange={(e) => setIName(e.target.value)}
                  placeholder="e.g. Type-C Cable"
                />
              </div>
              <div>
                <label>Category</label>
                <input
                  value={iCat}
                  onChange={(e) => setICat(e.target.value)}
                  placeholder="Category"
                />
              </div>
              <div>
                <label>Brand</label>
                <input
                  value={iBrand}
                  onChange={(e) => setIBrand(e.target.value)}
                  placeholder="Brand"
                />
              </div>
              <div>
                <label>🏷 Barcode</label>
                <input
                  value={iBarcode}
                  onChange={(e) => setIBarcode(e.target.value)}
                  placeholder="Scan / enter barcode"
                />
              </div>
              <div>
                <label>Purchase Price</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={iCost}
                  onChange={(e) => setICost(e.target.value)}
                  placeholder="Purchase price"
                />
              </div>
              <div>
                <label>Default Sale Price</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={iPrice}
                  onChange={(e) => setIPrice(e.target.value)}
                  placeholder="Normal sale price"
                />
              </div>
              <div>
                <label>Quantity / Stock</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={iQty}
                  onChange={(e) => setIQty(e.target.value)}
                  placeholder="Quantity"
                />
              </div>
            </div>
            <button
              type="button"
              className="btn green"
              style={{ marginTop: 12 }}
              disabled={savingItem}
              onClick={handleSaveAccessory}
            >
              {savingItem ? 'Saving...' : 'Save Accessory'}
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Mobile Modal */}
      {mobileModalOpen && (
        <div className="modal open" onClick={() => setMobileModalOpen(false)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>{editingMobile ? 'Edit Mobile' : `Add ${mType}`}</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setMobileModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="row">
              <div>
                <label>📱 Mobile Name / Model</label>
                <input
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="e.g. iPhone 15 Pro"
                />
              </div>
              <div>
                <label>Type</label>
                <select
                  value={mType}
                  onChange={(e) => setMType(e.target.value as MobileType)}
                >
                  <option value="iPhone">iPhone</option>
                  <option value="Android">Android</option>
                  <option value="Keypad">Keypad Mobile</option>
                </select>
              </div>
              <div>
                <label>Brand</label>
                <input
                  value={mBrand}
                  onChange={(e) => setMBrand(e.target.value)}
                  placeholder="e.g. Apple, Samsung, Xiaomi"
                />
              </div>
              <div>
                <label>RAM</label>
                <input
                  value={mRam}
                  onChange={(e) => setMRam(e.target.value)}
                  placeholder="e.g. 4GB"
                />
              </div>
              <div>
                <label>Storage</label>
                <input
                  value={mStorage}
                  onChange={(e) => setMStorage(e.target.value)}
                  placeholder="e.g. 128GB"
                />
              </div>
              <div>
                <label>🔢 IMEI</label>
                <input
                  value={mImei}
                  onChange={(e) => setMImei(e.target.value)}
                  placeholder="IMEI number"
                />
              </div>
              <div>
                <label>🏷 Barcode</label>
                <input
                  value={mBarcode}
                  onChange={(e) => setMBarcode(e.target.value)}
                  placeholder="Scan / enter barcode"
                />
              </div>
              <div>
                <label>💰 Purchase Price</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={mCost}
                  onChange={(e) => setMCost(e.target.value)}
                  placeholder="Purchase price"
                />
              </div>
              <div>
                <label>💵 Market Price</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={mMarket}
                  onChange={(e) => setMMarket(e.target.value)}
                  placeholder="Current market price"
                />
              </div>
              <div>
                <label>💵 Default Sale Price</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={mSale}
                  onChange={(e) => setMSale(e.target.value)}
                  placeholder="Normal sale price"
                />
              </div>
              <div>
                <label>📦 Quantity / Stock</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={mQty}
                  onChange={(e) => setMQty(e.target.value)}
                  placeholder="Quantity"
                />
              </div>
            </div>
            <button
              type="button"
              className="btn green"
              style={{ marginTop: 12 }}
              disabled={savingMobile}
              onClick={handleSaveMobile}
            >
              {savingMobile ? 'Saving...' : 'Save Mobile'}
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="modal open" onClick={() => setConfirmDelete(null)}>
          <div className="modalbox" onClick={(e) => e.stopPropagation()}>
            <div className="modalhead">
              <h3>Confirm Delete</h3>
              <button
                type="button"
                className="xbtn"
                onClick={() => setConfirmDelete(null)}
              >
                ×
              </button>
            </div>
            <p>
              Delete <b>{confirmDelete.item.name}</b> from inventory?
            </p>
            <div className="actions">
              <button type="button" className="btn red" onClick={handleConfirmDelete}>
                🗑 Delete
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {printModal && (
        <PrintPreviewModal
          open={Boolean(printModal)}
          title={printModal.title}
          html={printModal.html}
          onClose={() => setPrintModal(null)}
          onExportPdf={downloadRateListPdf}
          onExportExcel={downloadRateListExcel}
        />
      )}
    </section>
  );
};
