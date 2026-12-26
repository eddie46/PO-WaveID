import React, { useState, useEffect } from 'react';
import {
  Package,
  MessageSquare,
  Copy,
  Check,
  Trash2,
  Calendar,
  MapPin,
  User,
  Phone,
  QrCode,
  CheckCircle2,
  Clock,
  Search,
  X,
  SearchCheck,
  Truck,
  CheckCheck,
  AlertCircle,
  Eye,
} from 'lucide-react';
import { SimplePOOrder, WAConfig, ShippingStatus, POScope } from '../types/po';
import { formatSimpleOrderForWA, openWhatsAppWithOrder } from '../utils/waHelper';

interface SimpleOrderHistoryProps {
  scope?: POScope;
  orders: SimplePOOrder[];
  config: WAConfig;
  danaPhone?: string;
  initialFilter?: {
    poNumber?: string;
    customerName?: string;
    customerPhone?: string;
  };
  onDeleteOrder: (id: string) => void;
  onClearAll?: () => void;
  onResetSamples?: () => void;
  onViewQRIS?: (order: SimplePOOrder) => void;
  onUpdateOrderShipping?: (
    orderId: string,
    courier: string,
    trackingNumber: string,
    shippingStatus: ShippingStatus
  ) => void;
}

export const SimpleOrderHistory: React.FC<SimpleOrderHistoryProps> = ({
  scope = 'pcb',
  orders,
  config,
  danaPhone,
  initialFilter,
  onDeleteOrder,
  onClearAll,
  onResetSamples,
  onViewQRIS,
  onUpdateOrderShipping,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedPOId, setCopiedPOId] = useState<string | null>(null);
  const [copiedTrackingId, setCopiedTrackingId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<SimplePOOrder | null>(null);
  const [copiedDetailField, setCopiedDetailField] = useState<string | null>(null);

  const handleCopyDetailField = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedDetailField(key);
    setTimeout(() => setCopiedDetailField(null), 2000);
  };

  // Search states for Cek Status
  const [searchPO, setSearchPO] = useState(initialFilter?.poNumber || '');
  const [searchName, setSearchName] = useState(initialFilter?.customerName || '');
  const [searchPhone, setSearchPhone] = useState(initialFilter?.customerPhone || '');

  useEffect(() => {
    if (initialFilter) {
      if (initialFilter.poNumber !== undefined) setSearchPO(initialFilter.poNumber);
      if (initialFilter.customerName !== undefined) setSearchName(initialFilter.customerName);
      if (initialFilter.customerPhone !== undefined) setSearchPhone(initialFilter.customerPhone);
    }
  }, [initialFilter]);

  // Confirmation modal state for "Selesai"
  const [confirmOrderComplete, setConfirmOrderComplete] = useState<SimplePOOrder | null>(null);

  const handleCopy = (order: SimplePOOrder) => {
    const text = formatSimpleOrderForWA(order, danaPhone);
    navigator.clipboard.writeText(text);
    setCopiedId(order.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSendWA = (order: SimplePOOrder) => {
    const text = formatSimpleOrderForWA(order, danaPhone);
    navigator.clipboard.writeText(text);
    const route = openWhatsAppWithOrder(order, config, danaPhone);
    window.open(route.url, '_blank');
  };

  const handleConfirmComplete = () => {
    if (!confirmOrderComplete || !onUpdateOrderShipping) return;
    onUpdateOrderShipping(
      confirmOrderComplete.id,
      confirmOrderComplete.courier || 'J&T Express',
      confirmOrderComplete.trackingNumber || '',
      'DELIVERED'
    );
    setConfirmOrderComplete(null);
  };

  // Dual-Column Verification Rules: requires BOTH No. PO AND Nomor HP to unlock and display order status
  const rawPOSearch = searchPO.trim().toUpperCase();
  const cleanPOSearch = rawPOSearch.replace(/^POM?-?/i, '');
  const cleanPhoneSearch = searchPhone.trim().replace(/\D/g, '');
  const trimmedNameSearch = searchName.trim().toLowerCase();

  const isPOFilled = cleanPOSearch.length >= 2 || rawPOSearch.length >= 6;
  const isPhoneFilled = cleanPhoneSearch.length >= 4;
  const isNameFilled = trimmedNameSearch.length >= 3;

  const hasAnyInput = Boolean(searchPO.trim() || searchName.trim() || searchPhone.trim());
  
  // Requires at least 2 matching verification factors (e.g. PO + Phone, or PO + Name)
  const isDualVerified = (isPOFilled && isPhoneFilled) || (isPOFilled && isNameFilled) || (isPhoneFilled && isNameFilled);
  const searchFilterActive = isDualVerified;

  const filteredOrders = orders.filter((order) => {
    if (!order) return false;
    const poNum = (order.poNumber || '').toUpperCase().trim();
    const custName = (order.customerName || '').toLowerCase().trim();
    const custPhone = (order.customerPhone || '').replace(/\D/g, '');

    // Match PO
    let matchPO = true;
    if (isPOFilled) {
      if (rawPOSearch.startsWith('PO-') || rawPOSearch.startsWith('POM-')) {
        matchPO = poNum === rawPOSearch || poNum.endsWith(cleanPOSearch);
      } else {
        matchPO =
          poNum === `PO-${rawPOSearch}` ||
          poNum === `POM-${rawPOSearch}` ||
          poNum.endsWith(`-${cleanPOSearch}`) ||
          poNum === cleanPOSearch;
      }
    }

    // Match Phone
    let matchPhone = true;
    if (isPhoneFilled) {
      const normalizedSearchPhone = cleanPhoneSearch.startsWith('0') ? '62' + cleanPhoneSearch.slice(1) : cleanPhoneSearch;
      const normalizedCustPhone = custPhone.startsWith('0') ? '62' + custPhone.slice(1) : custPhone;
      matchPhone = normalizedCustPhone.includes(normalizedSearchPhone) || custPhone.endsWith(cleanPhoneSearch);
    }

    // Match Name
    let matchName = true;
    if (isNameFilled) {
      matchName = custName.includes(trimmedNameSearch);
    }

    return matchPO && matchPhone && matchName;
  });

  const isMerch = scope === 'merch';

  return (
    <div className="max-w-4xl mx-auto py-1 sm:py-2 space-y-4">
      {/* Header & Search Card (Proportional full width matching Form PO) */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700/80 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 ${
                isMerch
                  ? 'bg-fuchsia-100 dark:bg-fuchsia-950/80 text-fuchsia-600 dark:text-fuchsia-400'
                  : 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400'
              }`}
            >
              <SearchCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                {isMerch ? 'Cek Status Pemesanan PO Merchandise' : 'Cek Status Pemesanan PO PCB'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Masukkan minimal 2 data Anda di bawah untuk melihat status pembayaran, resi pengiriman, dan konfirmasi penerimaan barang.
              </p>
            </div>
          </div>

          {hasAnyInput && (
            <button
              type="button"
              onClick={() => {
                setSearchPO('');
                setSearchName('');
                setSearchPhone('');
              }}
              className="self-start sm:self-center inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* 3 Proportional Search Input Fields: No PO, Nama Pemesan, Nomor HP */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              No. PO
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchPO}
                onChange={(e) => setSearchPO(e.target.value)}
                placeholder={isMerch ? 'POM-202612-001 atau 001' : 'PO-202611-001 atau 001'}
                className={`w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:outline-none font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                  isMerch ? 'focus:ring-fuchsia-500' : 'focus:ring-indigo-500'
                }`}
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              {searchPO && (
                <button
                  type="button"
                  onClick={() => setSearchPO('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nama Pemesan
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
                placeholder="Masukkan nama pemesan"
                className={`w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:outline-none text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                  isMerch ? 'focus:ring-fuchsia-500' : 'focus:ring-indigo-500'
                }`}
              />
              <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              {searchName && (
                <button
                  type="button"
                  onClick={() => setSearchName('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nomor HP / WA
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchPhone}
                onChange={(e) => setSearchPhone(e.target.value)}
                placeholder="Masukkan No. HP lengkap"
                className={`w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs focus:ring-2 focus:outline-none font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                  isMerch ? 'focus:ring-fuchsia-500' : 'focus:ring-indigo-500'
                }`}
              />
              <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              {searchPhone && (
                <button
                  type="button"
                  onClick={() => setSearchPhone('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compact Privacy Notice */}
        <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2">
          <span className="shrink-0">🔒</span>
          <span>
            <strong className="text-slate-800 dark:text-slate-200">Verifikasi 2 Kolom:</strong> Lengkapi minimal 2 kolom di atas (misalnya <strong>No. PO + Nomor HP</strong>) untuk melindungi privasi pesanan Anda.
          </span>
        </div>
      </div>

      {/* Orders List / Cards */}
      <div className="space-y-3">
        {!searchFilterActive ? (
          <div className="py-8 px-6 text-center text-slate-500 text-xs bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 shadow-2xs space-y-2.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center mx-auto ${
                isMerch
                  ? 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-600 dark:text-fuchsia-400'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
              }`}
            >
              <Search className="w-5 h-5" />
            </div>
            {hasAnyInput ? (
              <div className="space-y-1 max-w-md mx-auto">
                <p className="font-bold text-sm text-amber-600 dark:text-amber-400">
                  Lengkapi Minimal 2 Kolom Verifikasi
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Mohon isi 1 kolom tambahan (misal kombinasi <strong className="text-slate-800 dark:text-slate-200">No. PO</strong> dan <strong className="text-slate-800 dark:text-slate-200">Nomor HP</strong>) untuk menampilkan status pesanan Anda.
                </p>
              </div>
            ) : (
              <div className="space-y-1 max-w-md mx-auto">
                <p className="font-bold text-sm text-slate-800 dark:text-slate-200">
                  Cek Status Pesanan Anda
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Masukkan kombinasi 2 data pesanan Anda pada kolom di atas untuk melihat status pembayaran dan pengiriman.
                </p>
              </div>
            )}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-8 px-6 text-center text-slate-500 text-xs bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-1.5">
            <Search className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="font-bold text-sm text-slate-700 dark:text-slate-300">Pesanan tidak ditemukan</p>
            <p className="text-xs text-slate-400">Periksa kembali No. PO, Nama Pemesan, atau Nomor HP yang Anda masukkan.</p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            let dateStr = '-';
            try {
              if (order.createdAt) {
                const d = new Date(order.createdAt);
                if (!isNaN(d.getTime())) {
                  dateStr = new Intl.DateTimeFormat('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(d);
                }
              }
            } catch {
              dateStr = '-';
            }

            const isShipped = order.shippingStatus === 'SHIPPED';
            const isDelivered = order.shippingStatus === 'DELIVERED';

            return (
              <div
                key={order.id}
                className="gradient-border-box bg-white dark:bg-slate-800 p-4 shadow-xs space-y-3 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {order.poNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (order.poNumber) {
                          navigator.clipboard.writeText(order.poNumber);
                          setCopiedPOId(order.id);
                          setTimeout(() => setCopiedPOId(null), 2000);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 font-sans cursor-pointer transition-colors"
                      title="Salin Nomor PO"
                    >
                      {copiedPOId === order.id ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" />
                          <span>Salin No. PO</span>
                        </>
                      )}
                    </button>
                    {order.paymentStatus === 'PAID' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        LUNAS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                        <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        MENUNGGU PEMBAYARAN
                      </span>
                    )}


                    <span className="text-slate-400">·</span>
                    <span className="text-[11px] text-slate-500 font-mono">{dateStr} WIB</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto pt-1 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => setDetailOrder(order)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-all cursor-pointer"
                      title="Lihat Rincian Nama, Nomor HP, dan Alamat Pemesan"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Rincian</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(order)}
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-emerald-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      title="Salin Rincian Chat WA"
                    >
                      {copiedId === order.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {onViewQRIS && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onViewQRIS(order);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white rounded-lg transition-all cursor-pointer btn-gradient"
                        title="Lihat QRIS & Pembayaran DANA"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QRIS DANA</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSendWA(order)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white rounded-lg transition-all cursor-pointer btn-gradient"
                      title="Kirim Ulang ke WhatsApp"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Kirim ke WA</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteOrder(order.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      title="Hapus Catatan PO"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Proportional 2-Column Body: Shipping & Tracking | Items & Total */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Shipping & Tracking Status Box */}
                  <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 rounded-xl border border-blue-200/80 dark:border-blue-900/60 flex flex-col justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{order.courier || 'J&T Express'}</span>
                          {isDelivered ? (
                            <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded-full">
                              ✅ Selesai / Terkirim
                            </span>
                          ) : isShipped ? (
                            <span className="text-[10px] font-extrabold text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-950 px-2 py-0.5 rounded-full">
                              🚚 Dalam Pengiriman
                            </span>
                          ) : (
                            <span className="text-[10px] font-extrabold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950 px-2 py-0.5 rounded-full">
                              ⏳ Belum Dikirim
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono break-all">
                          Resi:{' '}
                          <strong className="text-blue-700 dark:text-blue-400 select-all">
                            {order.trackingNumber || 'Belum di-input admin'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {(order.trackingNumber || (!isDelivered && (isShipped || Boolean(order.trackingNumber && order.trackingNumber.trim())) && onUpdateOrderShipping)) && (
                      <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-blue-200/50 dark:border-blue-900/50">
                        {order.trackingNumber && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(order.trackingNumber || '');
                              setCopiedTrackingId(order.id);
                              setTimeout(() => setCopiedTrackingId(null), 2000);
                            }}
                            className="px-2.5 py-1 text-[11px] font-bold text-white rounded-lg cursor-pointer btn-gradient inline-flex items-center gap-1"
                          >
                            {copiedTrackingId === order.id ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Resi Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin Resi</span>
                              </>
                            )}
                          </button>
                        )}

                        {!isDelivered && (isShipped || Boolean(order.trackingNumber && order.trackingNumber.trim())) && onUpdateOrderShipping && (
                          <button
                            type="button"
                            onClick={() => setConfirmOrderComplete(order)}
                            className="px-3 py-1 text-[11px] font-extrabold text-white rounded-lg transition-all shadow-2xs inline-flex items-center gap-1 cursor-pointer bg-emerald-600 hover:bg-emerald-700"
                            title="Konfirmasi bahwa barang sudah diterima"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Selesai (Barang Diterima)</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Items summary & Total */}
                  <div className="bg-slate-50 dark:bg-slate-900/70 p-3 rounded-xl border border-slate-200/60 dark:border-slate-700/80 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Rincian Pesanan
                      </span>
                      <div className="font-semibold text-slate-900 dark:text-white leading-relaxed">
                        {(order.items && order.items.length > 0)
                          ? order.items.map((i) => {
                              const price = i.unitPrice ?? 100;
                              const sub = i.subtotal ?? (price * (i.quantity || 1));
                              return `${i.name || 'Barang'} (${i.quantity || 1}x @ Rp ${price.toLocaleString('id-ID')} = Rp ${sub.toLocaleString('id-ID')})`;
                            }).join(', ')
                          : 'Pesanan PO'}
                      </div>
                      {order.notes && (
                        <div className="text-[11px] text-slate-500 italic">
                          Catatan: {order.notes}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                      <span className="text-[10px] text-slate-400 uppercase font-mono font-bold">Total Transfer</span>
                      <span className="font-mono font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
                        {(() => {
                          const items = order.items || [];
                          const basePrice = order.totalPrice ?? items.reduce((acc, it) => acc + (it.subtotal || (100 * (it.quantity || 1))), 0);
                          const poDigits = parseInt((order.poNumber || '001').replace(/\D/g, '').slice(-3) || '1', 10);
                          const finalSum = basePrice + poDigits;
                          return `Rp ${finalSum.toLocaleString('id-ID')}`;
                        })()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Customer details */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-slate-600 dark:text-slate-300 text-[11px] pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{order.customerName || 'Pembeli'} ({order.customerPhone || '-'})</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{order.customerAddress || '-'}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailOrder(order)}
                    className="self-start sm:self-center inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Lihat Rincian Pemesan</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* MODAL RINCIAN DATA PEMESAN (NAMA, NOMOR HP, ALAMAT) */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                    Rincian Data Pemesan
                  </h3>
                  <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {detailOrder.poNumber}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Nama Pemesan */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <User className="w-3 h-3 text-indigo-500" />
                    Nama Pemesan
                  </span>
                  <p className="font-bold text-sm text-slate-900 dark:text-white break-words">
                    {detailOrder.customerName || '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyDetailField('name', detailOrder.customerName || '')}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedDetailField === 'name' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedDetailField === 'name' ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>

              {/* Nomor HP */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-emerald-500" />
                    Nomor HP / WhatsApp
                  </span>
                  <p className="font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400">
                    {detailOrder.customerPhone || '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyDetailField('phone', detailOrder.customerPhone || '')}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedDetailField === 'phone' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedDetailField === 'phone' ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>

              {/* Alamat Lengkap */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-start justify-between gap-2">
                <div className="space-y-1 flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-rose-500" />
                    Alamat Lengkap Pengiriman
                  </span>
                  <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {detailOrder.customerAddress || '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyDetailField('address', detailOrder.customerAddress || '')}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedDetailField === 'address' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedDetailField === 'address' ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  handleCopyDetailField(
                    'all',
                    `No. PO: ${detailOrder.poNumber}\nNama: ${detailOrder.customerName || '-'}\nNo. HP: ${detailOrder.customerPhone || '-'}\nAlamat: ${detailOrder.customerAddress || '-'}`
                  )
                }
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/80 hover:bg-indigo-100 border border-indigo-200 dark:border-indigo-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedDetailField === 'all' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedDetailField === 'all' ? 'Semua Data Tersalin!' : 'Salin Semua Data'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="px-4 py-2 text-xs font-extrabold text-white bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WARNING / CONFIRMATION DIALOG MODAL: BUTTON Selesai */}
      {confirmOrderComplete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                  Konfirmasi Barang Diterima (Selesai)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Apakah Anda yakin barang pesanan dengan nomor PO{' '}
                  <strong className="text-indigo-600 dark:text-indigo-400 font-mono">
                    {confirmOrderComplete.poNumber}
                  </strong>{' '}
                  sudah diterima dengan baik dan lengkap?
                </p>
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300 mt-2">
                  📌 Status pengiriman akan otomatis diperbarui menjadi <strong>SELESAI / TERKIRIM</strong> di sistem cloud real-time.
                </div>
              </div>
            </div>

            {/* Modal Buttons: Oke and Kembali */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmOrderComplete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={handleConfirmComplete}
                className="px-5 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                Oke, Barang Sudah Diterima
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
