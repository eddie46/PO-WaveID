import React, { useState, useMemo, useEffect } from 'react';
import { 
  Package, 
  User, 
  Phone, 
  MapPin, 
  CheckSquare, 
  Square, 
  Settings, 
  AlertCircle,
  Plus,
  Minus,
  CheckCircle2,
  QrCode,
  Sliders,
  Copy,
  Check,
  ZoomIn,
  X,
  Box,
  Maximize2,
  Ruler,
  Search,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { formatSimpleOrderForWA } from '../utils/waHelper';
import { checkDuplicateOrder, normalizePhone, normalizeName, normalizeAddress } from '../utils/antiDuplicate';
import kaosWaveDesignImg from '../../public/assets/aistudio/1797393787163_e28737d1.jpg';
import kaosSizeChartImg from '../../public/assets/aistudio/UKURAN_KAOS_1ea0a507.jpeg';
import { ACRYLIC_3D_PREVIEW_URL } from '../services/storage';
import { getSizePrice, getProductPriceRange, formatProductPriceBadge } from '../utils/productPricing';
import { SimplePOOrder, SimplePOItem, WAConfig, AdminStoreConfig, ProductSetting, POScope } from '../types/po';

interface SimplePOFormProps {
  scope?: POScope;
  nextPoNumber: string;
  waConfig: WAConfig;
  adminConfig: AdminStoreConfig;
  existingOrders?: SimplePOOrder[];
  onOpenWASettings: () => void;
  onOpenAdminSettings: () => void;
  onSubmitOrder: (order: SimplePOOrder) => void;
}

interface ProductSelectionState {
  selected: boolean;
  quantity: number;
  activeSize?: string;
  sizeQuantities?: Record<string, number>;
}

export const SimplePOForm: React.FC<SimplePOFormProps> = ({
  scope = 'pcb',
  nextPoNumber,
  waConfig,
  adminConfig,
  existingOrders = [],
  onOpenWASettings,
  onOpenAdminSettings,
  onSubmitOrder,
}) => {
  const isMerch = scope === 'merch';

  // Map product ID -> { selected, quantity, activeSize, sizeQuantities }
  const [selections, setSelections] = useState<Record<string, ProductSelectionState>>({});
  const [productSearch, setProductSearch] = useState('');
  const [expandedProductIds, setExpandedProductIds] = useState<Record<string, boolean>>({});

  // Reset selections whenever switching between PO PCB and PO Merchandise
  useEffect(() => {
    setSelections({});
    setProductSearch('');
    setExpandedProductIds({});
    setValidationError(null);
  }, [scope]);

  // Sync selection state dynamically whenever adminConfig.products updates
  useEffect(() => {
    setSelections((prev) => {
      const next: Record<string, ProductSelectionState> = { ...prev };
      adminConfig.products.forEach((prod) => {
        const isAvailable = prod.isActive && prod.stock > 0;
        const maxQty = isAvailable ? Math.max(1, Math.min(prod.maxPerOrder, prod.stock)) : 0;
        const sizes = Array.isArray(prod.sizes) ? prod.sizes.filter(Boolean) : [];
        const hasSizes = sizes.length > 0;

        if (!(prod.id in next)) {
          next[prod.id] = {
            selected: false,
            quantity: 0,
            activeSize: hasSizes ? sizes[0] : undefined,
            sizeQuantities: hasSizes ? {} : undefined,
          };
        } else {
          const cur = next[prod.id];
          if (hasSizes) {
            const cleanedSizes: Record<string, number> = {};
            let running = 0;
            sizes.forEach((sz) => {
              const raw = Math.max(0, cur.sizeQuantities?.[sz] || 0);
              const allowed = Math.max(0, Math.min(raw, maxQty - running));
              if (allowed > 0) {
                cleanedSizes[sz] = allowed;
                running += allowed;
              }
            });
            const validActive = cur.activeSize && sizes.includes(cur.activeSize) ? cur.activeSize : sizes[0];
            next[prod.id] = {
              selected: isAvailable && running > 0,
              quantity: running,
              activeSize: validActive,
              sizeQuantities: cleanedSizes,
            };
          } else {
            const newQty = Math.min(Math.max(0, cur.quantity), maxQty);
            next[prod.id] = {
              selected: isAvailable && newQty > 0,
              quantity: newQty,
            };
          }
        }
      });
      return next;
    });
  }, [adminConfig.products]);

  // Data Pemesan
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copiedNextPo, setCopiedNextPo] = useState(false);
  const [previewModalProduct, setPreviewModalProduct] = useState<{ name: string; title?: string; imageUrl: string } | null>(null);
  const [preview3DModalProduct, setPreview3DModalProduct] = useState<{ name: string; url: string } | null>(null);

  const getProductPreviewImage = (prod: ProductSetting): string | undefined => {
    if (prod.imageUrl) return prod.imageUrl;
    if (isMerch && (prod.id === 'kaos_waveid' || (prod.name || '').toLowerCase().includes('kaos'))) {
      return kaosWaveDesignImg;
    }
    return undefined;
  };

  const getProductSizeChartImage = (prod: ProductSetting): string | undefined => {
    if (prod.sizeChartImageUrl) return prod.sizeChartImageUrl;
    if (
      isMerch &&
      (prod.id === 'kaos_waveid' || (prod.name || '').toLowerCase().includes('kaos'))
    ) {
      return kaosSizeChartImg;
    }
    return undefined;
  };

  const getProductPreview3DUrl = (prod: ProductSetting): string | undefined => {
    if (prod.preview3dUrl) return prod.preview3dUrl;
    const lowerName = (prod.name || '').toLowerCase();
    if (
      isMerch &&
      (prod.id === 'acrylic_box_wave' || lowerName.includes('acrylic') || lowerName.includes('akrilik'))
    ) {
      return ACRYLIC_3D_PREVIEW_URL;
    }
    return undefined;
  };

  // DETEKSI DUPLIKASI BERDASARKAN NAMA, NOMOR HP, DAN ALAMAT
  const duplicateCheck = useMemo(() => {
    return checkDuplicateOrder('', customerPhone, '', existingOrders);
  }, [customerPhone, existingOrders]);

  // Select active size pill for a product with size variants
  const handleSelectSize = (prod: ProductSetting, size: string) => {
    const isAvailable = prod.isActive && prod.stock > 0;
    if (!isAvailable) return;
    setValidationError(null);
    setSelections((prev) => {
      const cur = prev[prod.id] || { selected: false, quantity: 0, sizeQuantities: {} };
      return {
        ...prev,
        [prod.id]: {
          ...cur,
          activeSize: size,
        },
      };
    });
  };

  // Change quantity for a product (handles both simple products and size-variant products)
  const handleQtyChange = (prod: ProductSetting, newVal: number, targetSize?: string) => {
    const isAvailable = prod.isActive && prod.stock > 0;
    if (!isAvailable) return;
    const maxQty = Math.max(1, Math.min(prod.maxPerOrder, prod.stock));
    setValidationError(null);

    const sizes = Array.isArray(prod.sizes) ? prod.sizes.filter(Boolean) : [];
    if (sizes.length > 0) {
      setSelections((prev) => {
        const cur = prev[prod.id] || {
          selected: false,
          quantity: 0,
          activeSize: sizes[0],
          sizeQuantities: {},
        };
        const chosenSize = targetSize || (cur.activeSize && sizes.includes(cur.activeSize) ? cur.activeSize : sizes[0]);
        const currentMap: Record<string, number> = { ...(cur.sizeQuantities || {}) };
        const otherTotal = Object.entries(currentMap).reduce(
          (sum, [sz, q]) => (sz === chosenSize ? sum : sum + (q || 0)),
          0
        );
        const maxForThisSize = Math.max(0, maxQty - otherTotal);
        let desired = Math.max(0, newVal);
        if (desired > maxForThisSize) {
          setValidationError(`Maksimal pemesanan ${prod.name} adalah ${maxQty} unit total semua ukuran (sesuai batas/stok).`);
          desired = maxForThisSize;
        }
        if (desired > 0) {
          currentMap[chosenSize] = desired;
        } else {
          delete currentMap[chosenSize];
        }
        const totalQty = otherTotal + desired;
        return {
          ...prev,
          [prod.id]: {
            selected: totalQty > 0,
            quantity: totalQty,
            activeSize: chosenSize,
            sizeQuantities: currentMap,
          },
        };
      });
      return;
    }

    if (newVal > maxQty) {
      setValidationError(`Maksimal pemesanan ${prod.name} adalah ${maxQty} unit (sesuai batas/stok).`);
      newVal = maxQty;
    }
    const validQty = Math.max(0, newVal);

    setSelections((prev) => ({
      ...prev,
      [prod.id]: {
        selected: validQty > 0,
        quantity: validQty,
      },
    }));
  };

  // Kalkulasi Barang Aktif & Total Harga
  const activeItems: SimplePOItem[] = useMemo(() => {
    const list: SimplePOItem[] = [];
    adminConfig.products.forEach((prod) => {
      const isAvailable = prod.isActive && prod.stock > 0;
      const sel = selections[prod.id];
      if (!isAvailable || !sel || sel.quantity <= 0) return;

      const sizes = Array.isArray(prod.sizes) ? prod.sizes.filter(Boolean) : [];
      if (sizes.length > 0 && sel.sizeQuantities) {
        sizes.forEach((sz) => {
          const sq = sel.sizeQuantities?.[sz] || 0;
          if (sq > 0) {
            const sizeUnitPrice = getSizePrice(prod, sz);
            list.push({
              id: `item-${prod.id}-${sz}`,
              name: `${prod.name} (Ukuran: ${sz})`,
              size: sz,
              quantity: sq,
              unitPrice: sizeUnitPrice,
              subtotal: sq * sizeUnitPrice,
              notes: prod.description,
            });
          }
        });
      } else {
        list.push({
          id: `item-${prod.id}`,
          name: prod.name,
          quantity: sel.quantity,
          unitPrice: prod.price,
          subtotal: sel.quantity * prod.price,
          notes: prod.description,
        });
      }
    });
    return list;
  }, [adminConfig.products, selections]);

  const totalPrice = useMemo(() => {
    return activeItems.reduce((acc, it) => acc + (it.subtotal || 0), 0);
  }, [activeItems]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // 1. Validasi Anti-Duplikasi
    if (duplicateCheck.isDuplicate) {
      setValidationError('Pemesanan tidak dapat dilanjutkan. Data pemesanan Anda sudah pernah tercatat dalam sistem.');
      return;
    }

    // 2. Validasi Pemilihan Barang
    if (activeItems.length === 0) {
      setValidationError('Pilih minimal salah satu barang yang tersedia.');
      return;
    }

    // 3. Validasi Batas Maksimal
    for (const prod of adminConfig.products) {
      const sel = selections[prod.id];
      if (prod.isActive && prod.stock > 0 && sel && sel.selected) {
        const maxQty = Math.max(1, Math.min(prod.maxPerOrder, prod.stock));
        if (sel.quantity > maxQty) {
          setValidationError(`Maksimal pemesanan ${prod.name} adalah ${maxQty} unit.`);
          return;
        }
      }
    }

    // 4. Data Pemesan
    if (!customerName.trim()) {
      setValidationError('Silakan isi Nama Pemesan.');
      return;
    }

    if (!customerPhone.trim()) {
      setValidationError('Silakan isi Nomor Telepon / WhatsApp Pemesan.');
      return;
    }

    if (!customerAddress.trim()) {
      setValidationError('Silakan isi Alamat Lengkap Pengiriman.');
      return;
    }

    if (!confirmed) {
      setValidationError('Harap beri tanda centang pada kotak konfirmasi bahwa data sudah benar.');
      return;
    }

    const newOrder: SimplePOOrder = {
      id: `ord-${Date.now()}`,
      poNumber: nextPoNumber,
      createdAt: new Date().toISOString(),
      items: activeItems,
      totalPrice: totalPrice,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      confirmed: true,
      notes: notes.trim(),
      sentToWA: true,
      scope,
    };

    onSubmitOrder(newOrder);

    // Reset input fields setelah pesanan tersimpan
    setSelections({});
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setNotes('');
    setConfirmed(false);
  };

  return (
    <div className="max-w-4xl mx-auto pb-4 px-1 sm:px-0">
      {/* Main Order Card */}
      <div
        className={`bg-white dark:bg-slate-800 rounded-2xl border shadow-md overflow-hidden ${
          isMerch
            ? 'border-fuchsia-200 dark:border-fuchsia-800/70'
            : 'border-slate-200 dark:border-slate-700/80'
        }`}
      >
        <div className={`h-1.5 w-full ${isMerch ? 'bg-gradient-to-r from-fuchsia-500 via-pink-500 to-purple-500' : 'bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-500'}`} />
        {/* Form Title & PO Number */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2">
          <div>
            <div className={`text-[10px] sm:text-[11px] font-semibold font-mono uppercase tracking-wider ${isMerch ? 'text-fuchsia-600 dark:text-fuchsia-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
              {isMerch ? 'Purchase Order • Merchandise' : 'Purchase Order'}
            </div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 leading-tight">
              {isMerch ? 'Formulir Pemesanan Merchandise' : 'Formulir Pemesanan'}
            </h1>
          </div>

          <div className="text-right shrink-0">
            <span className="text-[9px] sm:text-[10px] text-slate-400 uppercase font-mono block">No. PO</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(nextPoNumber);
                setCopiedNextPo(true);
                setTimeout(() => setCopiedNextPo(false), 2000);
              }}
              className="font-mono font-bold text-xs sm:text-sm text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Klik untuk salin Nomor PO"
            >
              <span>{nextPoNumber}</span>
              {copiedNextPo ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3 text-indigo-500" />
              )}
            </button>
          </div>
        </div>

        {/* Form Elements */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 sm:space-y-6 text-xs">
          {/* Validation Warning Alert */}
          {validationError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 rounded-xl border border-rose-200 dark:border-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span className="leading-tight">{validationError}</span>
            </div>
          )}

          {/* SECTION 1: Pilihan Barang & Stok */}
          <div className="space-y-3">
            <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-1.5">
              <label className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Package className={`w-4 h-4 ${isMerch ? 'text-fuchsia-600' : 'text-indigo-600'}`} />
                <span>{isMerch ? '1. Pilihan Merchandise *' : '1. Pilihan Barang *'}</span>
              </label>

              <div className="flex items-center gap-1.5 flex-wrap self-start xs:self-auto">
                <span className="text-[10px] sm:text-[11px] text-slate-500 font-medium bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                  Katalog ({adminConfig.products.filter((p) => p.isActive && p.stock > 0).length} Tersedia)
                </span>
                {adminConfig.products.length >= 3 && (() => {
                  const allOpen = adminConfig.products.every((p, i) =>
                    p.id in expandedProductIds ? expandedProductIds[p.id] : i < 2
                  );
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = {};
                        adminConfig.products.forEach((p) => {
                          next[p.id] = !allOpen;
                        });
                        setExpandedProductIds(next);
                      }}
                      className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {allOpen ? (
                        <>
                          <ChevronUp className="w-3 h-3" />
                          <span>Ringkas</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" />
                          <span>Buka Semua</span>
                        </>
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>

            {adminConfig.products.length >= 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Cari produk..."
                  className="w-full pl-8 pr-8 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className={`grid grid-cols-1 ${adminConfig.products.length > 1 ? 'md:grid-cols-2' : ''} gap-3 items-stretch`}>
              {adminConfig.products.length === 0 ? (
                <div className="col-span-full p-4 text-center text-slate-500 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                  Belum ada produk di katalog. Silakan tambahkan produk baru di Panel Admin.
                </div>
              ) : (
                adminConfig.products
                  .map((prod, idx) => ({ prod, idx }))
                  .filter(({ prod }) => {
                    const q = productSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      (prod.name || '').toLowerCase().includes(q) ||
                      (prod.description || '').toLowerCase().includes(q)
                    );
                  })
                  .map(({ prod, idx }) => {
                  const isAvailable = prod.isActive && prod.stock > 0;
                  const maxQty = isAvailable ? Math.max(1, Math.min(prod.maxPerOrder, prod.stock)) : 0;
                  const sizes = Array.isArray(prod.sizes) ? prod.sizes.filter(Boolean) : [];
                  const hasSizes = sizes.length > 0;
                  const sel = selections[prod.id] || {
                    selected: false,
                    quantity: 0,
                    activeSize: hasSizes ? sizes[0] : undefined,
                    sizeQuantities: hasSizes ? {} : undefined,
                  };
                  const qty = isAvailable ? (sel.quantity || 0) : 0;
                  const activeSize = hasSizes
                    ? (sel.activeSize && sizes.includes(sel.activeSize) ? sel.activeSize : sizes[0])
                    : undefined;
                  const activeSizeQty = hasSizes && activeSize ? (sel.sizeQuantities?.[activeSize] || 0) : qty;
                  const isSelected = qty > 0;
                  const priceRange = getProductPriceRange(prod);
                  const activeSizePrice = getSizePrice(prod, activeSize);
                  const subtotal = hasSizes
                    ? sizes.reduce(
                        (acc, sz) => acc + (sel.sizeQuantities?.[sz] || 0) * getSizePrice(prod, sz),
                        0
                      )
                    : qty * prod.price;
                  const selectedSizeEntries = hasSizes
                    ? sizes.filter((sz) => (sel.sizeQuantities?.[sz] || 0) > 0)
                    : [];
                  const isCollapsible = adminConfig.products.length >= 3;
                  const isCardExpanded = !isCollapsible
                    ? true
                    : prod.id in expandedProductIds
                    ? expandedProductIds[prod.id]
                    : idx < 2;
                  const previewThumb = getProductPreviewImage(prod);

                  const themeColors = [
                    { borderSelected: 'border-indigo-400 dark:border-indigo-500/80', bgSelected: 'bg-indigo-50/70 dark:bg-indigo-950/40', badgeBg: 'bg-indigo-600', subtotalColor: 'text-indigo-700 dark:text-indigo-300' },
                    { borderSelected: 'border-amber-400 dark:border-amber-500/80', bgSelected: 'bg-amber-50/70 dark:bg-amber-950/40', badgeBg: 'bg-amber-600', subtotalColor: 'text-amber-700 dark:text-amber-300' },
                    { borderSelected: 'border-emerald-400 dark:border-emerald-500/80', bgSelected: 'bg-emerald-50/70 dark:bg-emerald-950/40', badgeBg: 'bg-emerald-600', subtotalColor: 'text-emerald-700 dark:text-emerald-300' },
                    { borderSelected: 'border-blue-400 dark:border-blue-500/80', bgSelected: 'bg-blue-50/70 dark:bg-blue-950/40', badgeBg: 'bg-blue-600', subtotalColor: 'text-blue-700 dark:text-blue-300' },
                  ];
                  const theme = themeColors[idx % themeColors.length];

                  return (
                    <div
                      key={prod.id}
                      className={`h-full p-3 sm:p-3.5 rounded-xl border transition-all flex flex-col gap-2.5 ${
                        !isAvailable
                          ? 'bg-slate-100/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? `${theme.bgSelected} ${theme.borderSelected} shadow-sm ring-1 ring-inset ${theme.borderSelected}`
                          : 'bg-slate-50/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div
                        onClick={() => {
                          if (!isCollapsible) return;
                          setExpandedProductIds((prev) => ({
                            ...prev,
                            [prod.id]: !isCardExpanded,
                          }));
                        }}
                        className={`flex items-start gap-2.5 select-none ${isCollapsible ? 'cursor-pointer' : ''}`}
                      >
                        {isCollapsible && !isCardExpanded && previewThumb && (
                          <img
                            src={previewThumb}
                            alt={prod.name}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-slate-900 dark:text-white tracking-wide">
                              {prod.name}
                            </span>
                            <span className={`px-1.5 py-0.5 text-[10px] font-mono font-bold ${theme.badgeBg} text-white rounded-md shadow-2xs whitespace-nowrap`}>
                              {formatProductPriceBadge(prod)}
                            </span>
                            
                            {/* Stok Badge */}
                            {prod.stock === 0 ? (
                              <span className="px-1 py-0.2 text-[9px] font-mono font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 rounded border border-rose-200 dark:border-rose-800 whitespace-nowrap">
                                Habis
                              </span>
                            ) : (
                              <span className="px-1 py-0.2 text-[9px] font-mono font-semibold bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 rounded border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                                Stok: {prod.stock}
                              </span>
                            )}

                            {!isCardExpanded && isSelected && (
                              <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-emerald-600 text-white rounded whitespace-nowrap">
                                {qty}× • Rp {subtotal.toLocaleString('id-ID')}
                              </span>
                            )}
                          </div>
                          {prod.description && (
                            <p className={`text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-tight ${isCardExpanded ? 'line-clamp-2' : 'line-clamp-1'}`}>
                              {prod.description}
                            </p>
                          )}
                        </div>
                        {isCollapsible && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedProductIds((prev) => ({
                                ...prev,
                                [prod.id]: !isCardExpanded,
                              }));
                            }}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <span>{isCardExpanded ? 'Tutup' : isSelected ? 'Ubah' : 'Pilih'}</span>
                            {isCardExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>

                      {isCardExpanded && (
                      <>
                      {/* Preview Gambar Desain Produk (klik untuk perbesar) */}
                      {(() => {
                        const previewImg = getProductPreviewImage(prod);
                        if (!previewImg) return null;
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewModalProduct({ name: prod.name, imageUrl: previewImg });
                            }}
                            className="relative w-full h-44 sm:h-48 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-[#111318] flex items-center justify-center group cursor-pointer focus:outline-none focus:ring-2 focus:ring-fuchsia-500 shrink-0"
                            title="Klik untuk memperbesar gambar desain"
                          >
                            <img
                              src={previewImg}
                              alt={`Desain ${prod.name}`}
                              className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[10px] font-bold backdrop-blur-xs border border-white/15 shadow-sm">
                              <ZoomIn className="w-3 h-3 text-fuchsia-400" />
                              <span>Perbesar</span>
                            </span>
                          </button>
                        );
                      })()}

                      {/* Preview 3D Interaktif Produk (misal Acrylic Box Wave) */}
                      {(() => {
                        const preview3d = getProductPreview3DUrl(prod);
                        if (!preview3d) return null;
                        const embedSrc = `${preview3d}${preview3d.includes('?') ? '&' : '?'}embed=1`;
                        return (
                          <div className="relative w-full h-44 sm:h-48 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-[#0f172a] shrink-0">
                            <div className="absolute top-2 left-2 z-10 pointer-events-none inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900/85 text-sky-300 text-[10px] font-bold backdrop-blur-xs border border-sky-500/30 shadow-sm">
                              <Box className="w-3 h-3 text-sky-400" />
                              <span>Preview 3D • 360°</span>
                            </div>
                            <iframe
                              src={embedSrc}
                              title={`Preview 3D ${prod.name}`}
                              className="w-full h-full border-0 block"
                              loading="lazy"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreview3DModalProduct({ name: prod.name, url: preview3d });
                              }}
                              className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold shadow-md border border-sky-400/40 cursor-pointer transition-colors"
                              title="Buka Preview 3D Penuh dengan kontrol bongkar rangka & warna"
                            >
                              <Maximize2 className="w-3 h-3" />
                              <span>3D Penuh</span>
                            </button>
                          </div>
                        );
                      })()}

                      {/* Varian Ukuran (jika produk memiliki pilihan ukuran, misal Kaos S-XXL) */}
                      {hasSizes && (() => {
                        const sizeChartImg = getProductSizeChartImage(prod);
                        return (
                          <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-slate-700/70">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                  Pilih Ukuran:
                                </span>
                                {sizeChartImg && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPreviewModalProduct({
                                        name: prod.name,
                                        title: `Panduan Ukuran — ${prod.name}`,
                                        imageUrl: sizeChartImg,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                                    title="Lihat tabel ukuran Lebar x Panjang"
                                  >
                                    <Ruler className="w-3 h-3" />
                                    <span>Panduan Ukuran</span>
                                  </button>
                                )}
                              </div>
                              {selectedSizeEntries.length > 0 && (
                                <span className="text-[10px] font-mono font-bold text-fuchsia-700 dark:text-fuchsia-300">
                                  Dipilih: {selectedSizeEntries.map((sz) => `${sz} ×${sel.sizeQuantities?.[sz]}`).join(', ')}
                                </span>
                              )}
                            </div>
                          <div className="flex flex-wrap items-center gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                            {sizes.map((sz) => {
                              const szQty = sel.sizeQuantities?.[sz] || 0;
                              const isCurrent = activeSize === sz;
                              const szPrice = getSizePrice(prod, sz);
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  disabled={!isAvailable}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectSize(prod, sz);
                                  }}
                                  className={`max-w-full px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer border inline-flex flex-col items-center justify-center text-center leading-tight disabled:cursor-not-allowed ${
                                    isCurrent
                                      ? 'bg-fuchsia-600 text-white border-fuchsia-600 shadow-xs ring-2 ring-fuchsia-400/40'
                                      : szQty > 0
                                      ? 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-300 dark:border-fuchsia-700'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-fuchsia-400'
                                  }`}
                                >
                                  <span className="inline-flex items-center justify-center gap-1 flex-wrap break-words max-w-full">
                                    <span className="break-words">{sz}</span>
                                    {szQty > 0 && (
                                      <span className={`text-[9px] px-1 rounded shrink-0 ${isCurrent ? 'bg-white/20 text-white' : 'bg-fuchsia-600 text-white'}`}>
                                        ×{szQty}
                                      </span>
                                    )}
                                  </span>
                                  {priceRange.hasVariantPrices && (
                                    <span className={`text-[9px] font-normal mt-0.5 whitespace-nowrap ${isCurrent ? 'text-fuchsia-100' : 'text-slate-500 dark:text-slate-400'}`}>
                                      Rp {szPrice.toLocaleString('id-ID')}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        );
                      })()}

                      {/* Stepper Jumlah & Subtotal */}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/60 dark:border-slate-700/80">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span className="text-slate-500 dark:text-slate-400 font-semibold text-[11px] break-words">
                            {hasSizes && activeSize ? (
                              <>
                                Jumlah ({activeSize})
                                {priceRange.hasVariantPrices && (
                                  <span className="ml-1 font-mono text-[10px] text-fuchsia-600 dark:text-fuchsia-400 whitespace-nowrap">
                                    @ Rp {activeSizePrice.toLocaleString('id-ID')}
                                  </span>
                                )}
                                :
                              </>
                            ) : (
                              'Jumlah:'
                            )}
                          </span>
                          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden shadow-2xs shrink-0">
                            <button
                              type="button"
                              disabled={!isAvailable || activeSizeQty <= 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQtyChange(prod, activeSizeQty - 1, activeSize);
                              }}
                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-700 dark:text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                              title="Kurangi Jumlah"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className={`w-8 text-center font-mono font-bold text-xs ${activeSizeQty > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'}`}>
                              {activeSizeQty}
                            </span>
                            <button
                              type="button"
                              disabled={!isAvailable || qty >= maxQty}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQtyChange(prod, activeSizeQty + 1, activeSize);
                              }}
                              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-700 dark:text-slate-200 cursor-pointer disabled:cursor-not-allowed"
                              title="Tambah Jumlah"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="text-right shrink-0 ml-auto">
                          <span className="text-[9px] text-slate-400 dark:text-slate-500 uppercase block leading-none mb-0.5">Subtotal</span>
                          <span className={`font-mono font-bold text-xs ${qty > 0 ? theme.subtotalColor : 'text-slate-400 dark:text-slate-500'}`}>
                            Rp {subtotal.toLocaleString('id-ID')}
                          </span>
                        </div>
                      </div>
                      </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Total Pembayaran Banner */}
            <div className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700/80 flex flex-col gap-2">
              <div className="flex items-start gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                <span className="font-bold shrink-0">Rincian:</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {activeItems.length > 0
                    ? activeItems.map((it) => `${it.name} (${it.quantity}x)`).join(' + ')
                    : 'Belum ada barang dipilih'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">Total Pembayaran</span>
                <span className="font-mono font-bold text-sm sm:text-base text-emerald-700 dark:text-emerald-400">
                  {(() => {
                    const poDigits = parseInt(nextPoNumber.replace(/\D/g, '').slice(-3) || '1', 10);
                    const finalSum = totalPrice + poDigits;
                    return `Rp ${finalSum.toLocaleString('id-ID')}`;
                  })()}
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 2: Data Pemesan */}
          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-700/80">
            <label className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <User className="w-4 h-4 text-indigo-600" />
              <span>2. Data Pemesan *</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {/* Nama Pemesan */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Nama Lengkap Pemesan
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setValidationError(null);
                    }}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-[11px] sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Nomor Telepon / WA */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Nomor HP / WhatsApp
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      setValidationError(null);
                    }}
                    placeholder="Contoh: 081234567890"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono text-[11px] sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>

            {/* Alamat Lengkap Pengiriman */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Alamat Lengkap Pengiriman
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <textarea
                  rows={3}
                  required
                  value={customerAddress}
                  onChange={(e) => {
                    setCustomerAddress(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder="Masukkan jalan, nomor rumah, RT/RW, kelurahan, kecamatan, kota/kabupaten..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-none text-[11px] sm:text-xs leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Catatan Tambahan (Opsional) */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Kirim saat jam kerja..."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-[11px] sm:text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* SECTION 3: Konfirmasi Kebenaran Data */}
          <div className="pt-1">
            <div
              onClick={() => setConfirmed(!confirmed)}
              className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer select-none transition-all ${
                confirmed
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700'
                  : 'bg-slate-50 dark:bg-slate-900/80 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <div className="mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0">
                {confirmed ? (
                  <CheckSquare className="w-4 h-4" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-bold text-slate-900 dark:text-white text-[11px] sm:text-xs block">
                  Konfirmasi Kebenaran Data
                </span>
                <p className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5 leading-tight">
                  Saya menyatakan data di atas sudah <strong>BENAR</strong> dan sesuai.
                </p>
              </div>
            </div>
          </div>

          {/* Submit Action Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!confirmed || activeItems.length === 0 || duplicateCheck.isDuplicate}
              className={`w-full py-3.5 px-4 rounded-2xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-2.5 transition-all shadow-lg active:scale-95 btn-gradient ${
                confirmed && activeItems.length > 0 && !duplicateCheck.isDuplicate
                  ? 'cursor-pointer'
                  : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <QrCode className="w-5 h-5 shrink-0" />
              <span className="truncate">
                <span className="hidden xs:inline">PESAN SEKARANG • </span>
                <span className="xs:hidden">PESAN • </span>
                {(() => {
                  const poDigits = parseInt(nextPoNumber.replace(/\D/g, '').slice(-3) || '1', 10);
                  const finalSum = totalPrice + poDigits;
                  return `RP ${finalSum.toLocaleString('id-ID')}`;
                })()}
              </span>
            </button>

            {/* Helper status text under button */}
            <div className="text-center text-[10px] mt-2.5 px-2">
              {duplicateCheck.isDuplicate ? (
                <span className="text-rose-600 font-bold">
                  ⛔ Data pemesanan ini sudah tercatat sebelumnya.
                </span>
              ) : activeItems.length === 0 ? (
                <span className="text-amber-600 font-medium">
                  * Harap pilih minimal 1 barang.
                </span>
              ) : !confirmed ? (
                <span className="text-amber-600 font-medium">
                  * Centang konfirmasi untuk mengaktifkan tombol.
                </span>
              ) : (
                <span className="text-emerald-600 font-medium opacity-80">
                  ✓ Klik untuk proses &amp; tampilkan QRIS DANA ({adminConfig.danaPhone})
                </span>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Lightbox Modal Preview Desain Penuh */}
      {previewModalProduct && (
        <div
          onClick={() => setPreviewModalProduct(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-bold text-xs sm:text-sm text-white truncate">
                {previewModalProduct.title || `Desain ${previewModalProduct.name}`}
              </span>
              <button
                type="button"
                onClick={() => setPreviewModalProduct(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 sm:p-4 bg-[#101217] flex items-center justify-center max-h-[82vh] overflow-auto">
              <img
                src={previewModalProduct.imageUrl}
                alt={previewModalProduct.title || `Desain ${previewModalProduct.name}`}
                className="max-h-[76vh] w-auto max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
      {/* Fullscreen Interactive 3D Preview Modal */}
      {preview3DModalProduct && (
        <div
          onClick={() => setPreview3DModalProduct(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full h-[88vh] bg-[#0b1120] rounded-2xl border border-slate-700 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Box className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="font-bold text-xs sm:text-sm text-white truncate">
                  Preview 3D Interaktif — {preview3DModalProduct.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreview3DModalProduct(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer transition-colors shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              src={preview3DModalProduct.url}
              title={`Preview 3D Penuh ${preview3DModalProduct.name}`}
              className="w-full flex-1 border-0 block"
            />
          </div>
        </div>
      )}
    </div>
  );
};
