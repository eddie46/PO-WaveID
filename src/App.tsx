// Version 1.0.3 - Cache Invalidation and Stability Fixes (Git Fix)
import React, { useState, useEffect, useCallback } from 'react';
import clsx from 'clsx';
import { SimplePOForm } from './components/SimplePOForm';
import { SimpleOrderHistory } from './components/SimpleOrderHistory';
import { AdminPanelView } from './components/AdminPanelView';
import { WASettingsModal } from './components/WASettingsModal';
import { OrderSuccessModal } from './components/OrderSuccessModal';
import { POCopyModal } from './components/POCopyModal';
import { GitHubGuideModal } from './components/GitHubGuideModal';
import { simpleStorage, INITIAL_SIMPLE_ORDERS } from './services/storage';
import { openWhatsAppWithOrder, formatSimpleOrderForWA } from './utils/waHelper';
import { SimplePOOrder, WAConfig, AdminStoreConfig, ShippingStatus, POScope } from './types/po';
import { Package, CheckCircle2, Sliders, Cloud, SearchCheck, Moon, Sun, FileSpreadsheet, Cpu, ShoppingBag, Sparkles, Users } from 'lucide-react';
import logoSvg from '../public/assets/aistudio/icon_3eb33ab9.svg';
import {
  subscribeToOrders,
  saveOrderCloud,
  updateOrderPaymentStatusCloud,
  updateOrderShippingCloud,
  saveAdminConfigCloud,
  saveWAConfigCloud,
  deductStockCloud,
  deleteOrderCloud,
  resequenceOrdersCloud,
  deleteAllOrdersCloud,
} from './services/googleCloudSync';
import {
  getGoogleSheetsUrl,
  saveGoogleSheetsUrl,
  fetchAllDataFromSheets,
  getCachedVisitorCount,
  recordWebVisitInSheets,
  subscribeToVisitorCount,
} from './services/googleSheetsSync';

export default function App() {
  const [poScope, setPoScope] = useState<POScope>('pcb');
  const [isMerchSheetUnsupported, setIsMerchSheetUnsupported] = useState(false);
  const [orders, setOrders] = useState<SimplePOOrder[]>(() => simpleStorage.getOrders('pcb'));
  const [waConfig, setWAConfig] = useState<WAConfig>(() => simpleStorage.getWAConfig('pcb'));
  const [adminConfig, setAdminConfig] = useState<AdminStoreConfig>(() => simpleStorage.getAdminConfig('pcb'));
  const [activeTab, setActiveTab] = useState<'form' | 'history' | 'admin'>('form');
  const [isAppLoading, setIsAppLoading] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [visitorCount, setVisitorCount] = useState<number>(() => getCachedVisitorCount());

  useEffect(() => {
    let active = true;
    const unsub = subscribeToVisitorCount((count) => {
      if (active && count > 0) {
        setVisitorCount(count);
      }
    });
    recordWebVisitInSheets().then((count) => {
      if (active && count > 0) {
        setVisitorCount(count);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const [latestCreatedOrder, setLatestCreatedOrder] = useState<SimplePOOrder | null>(null);
  const [isPOCopyModalOpen, setIsPOCopyModalOpen] = useState(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<{
    poNumber?: string;
    customerName?: string;
    customerPhone?: string;
  } | undefined>(undefined);

  // Handle Google Sheets URL from URL parameters for easy setup
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gsUrl = params.get('gs_url');
    if (gsUrl) {
      saveGoogleSheetsUrl(gsUrl);
      window.history.replaceState({}, '', window.location.pathname);
      showNotification('Google Sheets Terhubung!');
    }
  }, []);

  // Main Cloud Sync Effect (Google Sheets) per PO Scope with Splash Screen handling
  useEffect(() => {
    let firstLoadReceived = false;

    // Hydrate immediately from localStorage for the active scope
    setOrders(simpleStorage.getOrders(poScope));
    setWAConfig(simpleStorage.getWAConfig(poScope));
    setAdminConfig(simpleStorage.getAdminConfig(poScope));
    setStatusFilter(undefined);
    setIsMerchSheetUnsupported(false);

    const unsub = subscribeToOrders(
      (cloudOrders) => {
        setOrders(cloudOrders);
        if (!firstLoadReceived) {
          firstLoadReceived = true;
          setIsAppLoading(false);
        }
      },
      (cloudAdmin) => {
        setAdminConfig(cloudAdmin);
        if (!firstLoadReceived) {
          firstLoadReceived = true;
          setIsAppLoading(false);
        }
      },
      (cloudWA) => {
        setWAConfig(cloudWA);
      },
      poScope,
      () => {
        setIsMerchSheetUnsupported(true);
        if (!firstLoadReceived) {
          firstLoadReceived = true;
          setIsAppLoading(false);
        }
      }
    );

    // Security Timeout: Stop loading after 5s even if fetch fails to keep app usable
    const timer = setTimeout(() => {
      setIsAppLoading(false);
    }, 5000);

    return () => {
      unsub();
      clearTimeout(timer);
    };
  }, [poScope]);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleUpdateWAConfig = (newConfig: WAConfig) => {
    setWAConfig(newConfig);
    saveWAConfigCloud(newConfig, poScope);
    showNotification('Tujuan WhatsApp berhasil diperbarui & disinkron ke Cloud!');
  };

  const handleUpdateAdminConfig = (newConfig: AdminStoreConfig) => {
    setAdminConfig(newConfig);
    saveAdminConfigCloud(newConfig, poScope);
    showNotification('Pengaturan Harga, Stok, dan Toko berhasil disimpan ke Cloud!');
  };

  const handleSubmitOrder = async (incomingOrder: SimplePOOrder) => {
    showNotification('Menghubungkan ke server...');
    
    let currentOrders = orders;
    
    // 1. Fetch latest data from Google Sheets immediately to get the absolute latest PO count & payment/WA config
    let latestDanaPhone = adminConfig.danaPhone;
    try {
      const cloudData = await fetchAllDataFromSheets(poScope);
      if (cloudData && !cloudData.scopeUnsupported) {
        if (cloudData.orders) {
          currentOrders = cloudData.orders;
          setOrders(cloudData.orders);
        }
        const cloudAdmin = cloudData.danaConfig || cloudData.settings?.danaConfig_v2 || cloudData.settings?.adminConfig;
        if (cloudAdmin || cloudData.products) {
          const currentAdmin = simpleStorage.getAdminConfig(poScope);
          const updatedAdmin: AdminStoreConfig = {
            ...currentAdmin,
            ...(cloudAdmin || {}),
            danaPhone:
              cloudAdmin?.danaPhone !== undefined && cloudAdmin.danaPhone !== ''
                ? String(cloudAdmin.danaPhone).replace(/^'+/, '')
                : currentAdmin.danaPhone,
            danaAccountName:
              cloudAdmin?.danaAccountName !== undefined && cloudAdmin.danaAccountName !== ''
                ? String(cloudAdmin.danaAccountName)
                : currentAdmin.danaAccountName,
            qrisImageUrl:
              cloudAdmin?.qrisImageUrl !== undefined && cloudAdmin.qrisImageUrl !== ''
                ? String(cloudAdmin.qrisImageUrl)
                : cloudData.settings?.danaConfig_v2?.qrisImageUrl ||
                  cloudData.settings?.adminConfig?.qrisImageUrl ||
                  currentAdmin.qrisImageUrl ||
                  '',
            qrisPayload:
              cloudAdmin?.qrisPayload !== undefined && cloudAdmin.qrisPayload !== ''
                ? String(cloudAdmin.qrisPayload)
                : cloudData.settings?.danaConfig_v2?.qrisPayload ||
                  cloudData.settings?.adminConfig?.qrisPayload ||
                  currentAdmin.qrisPayload ||
                  '',
            products:
              Array.isArray(cloudData.products) && cloudData.products.length > 0
                ? cloudData.products
                : currentAdmin.products,
          };
          latestDanaPhone = updatedAdmin.danaPhone;
          simpleStorage.saveAdminConfig(updatedAdmin, poScope);
          setAdminConfig(updatedAdmin);
        }
        const cloudWA = cloudData.waConfig || cloudData.settings?.waConfig_v2 || cloudData.settings?.waConfig;
        if (cloudWA) {
          const currentWA = simpleStorage.getWAConfig(poScope);
          const updatedWA: WAConfig = {
            ...currentWA,
            ...cloudWA,
            phoneNumber:
              cloudWA.phoneNumber !== undefined && cloudWA.phoneNumber !== ''
                ? String(cloudWA.phoneNumber).replace(/^'+/, '')
                : currentWA.phoneNumber,
          };
          simpleStorage.saveWAConfig(updatedWA, poScope);
          setWAConfig(updatedWA);
        }
      }
    } catch (err) {
      console.warn('Pre-submit sync failed, using local data as fallback');
    }

    // 2. Generate the final unique PO Number based on the absolute latest data
    const finalPoNumber = simpleStorage.generatePONumber(currentOrders, poScope);
    const newOrder: SimplePOOrder = { ...incomingOrder, poNumber: finalPoNumber, scope: poScope };

    // 3. Save order to Cloud (Google Sheets)
    await saveOrderCloud(newOrder, poScope);

    // 4. Auto deduct stock if configured
    if (adminConfig.autoDeductStock) {
      const updatedConfig = await deductStockCloud(newOrder.items, poScope);
      setAdminConfig(updatedConfig);
    }

    // 5. Copy formatted text to clipboard automatically
    const text = formatSimpleOrderForWA(newOrder, latestDanaPhone);
    try {
      navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard error
    }

    // Set status filter and view
    setStatusFilter({
      poNumber: newOrder.poNumber,
      customerName: '',
      customerPhone: '',
    });
    setActiveTab('history');

    // Set order data and trigger success modals
    setLatestCreatedOrder(newOrder);
    setIsPOCopyModalOpen(true);
    setIsSuccessModalOpen(false);
    showNotification(`Pesanan ${newOrder.poNumber} BERHASIL DISIMPAN!`);
  };

  const handleDeleteOrder = async (id: string, shouldResequence = true) => {
    const remaining = orders.filter((o) => o.id !== id);
    setOrders(remaining);
    await deleteOrderCloud(id, poScope);

    if (shouldResequence && remaining.length > 0) {
      const { orders: resequenced, changedCount } = await resequenceOrdersCloud(remaining, poScope);
      setOrders(resequenced);
      showNotification(
        changedCount > 0
          ? `Pesanan dihapus & ${changedCount} nomor PO otomatis diurutkan ulang (001 s/d ${String(resequenced.length).padStart(3, '0')}).`
          : 'Pesanan berhasil dihapus dari Cloud & penyimpanan.'
      );
    } else {
      showNotification('Pesanan berhasil dihapus dari Cloud & penyimpanan.');
    }
  };

  const handleClearAllOrders = async () => {
    setOrders([]);
    await deleteAllOrdersCloud(poScope);
    showNotification('Semua riwayat pemesanan telah dikosongkan.');
  };

  const handleResetSampleOrders = () => {
    setOrders(INITIAL_SIMPLE_ORDERS);
    simpleStorage.saveOrders(INITIAL_SIMPLE_ORDERS, poScope);
    showNotification('Data contoh berhasil dimuat ulang!');
  };

  const handleUpdatePaymentStatus = async (orderId: string, status: 'PENDING' | 'PAID') => {
    // Real-time Cloud update (syncs instantaneously across all admin HP & Laptops)
    const updated = await updateOrderPaymentStatusCloud(orderId, status, poScope);
    setOrders(updated);
    const order = updated.find((o) => o.id === orderId);

    if (status === 'PAID') {
      showNotification(`Pesanan ${order?.poNumber || ''} (${order?.customerName || ''}) LUNAS! Undangan WA terkirim.`);
    } else {
      showNotification(`Status pesanan ${order?.poNumber || ''} diubah menjadi Belum Lunas.`);
    }
  };

  const handleUpdateOrderShipping = async (
    orderId: string,
    courier: string,
    trackingNumber: string,
    shippingStatus: ShippingStatus
  ) => {
    const updated = await updateOrderShippingCloud(orderId, courier, trackingNumber, shippingStatus, poScope);
    setOrders(updated);
    showNotification('Status pengiriman & nomor resi berhasil diperbarui!');
  };

  const handleUpdateOrder = async (updatedOrder: SimplePOOrder) => {
    await saveOrderCloud(updatedOrder, poScope);
    const updatedList = orders.map((o) => (o.id === updatedOrder.id ? updatedOrder : o));
    setOrders(updatedList);
    simpleStorage.saveOrders(updatedList, poScope);

    showNotification(`Data pesanan ${updatedOrder.poNumber} (${updatedOrder.customerName}) berhasil diperbarui!`);
  };

  const handleFixDuplicatePONumbers = async () => {
    const { orders: resequenced, changedCount } = await resequenceOrdersCloud(orders, poScope);
    setOrders(resequenced);
    if (changedCount === 0) {
      showNotification('Seluruh nomor PO sudah berurutan rapi (001 s/d ' + String(orders.length).padStart(3, '0') + ').');
    } else {
      showNotification(
        `Berhasil mengurutkan ulang ${changedCount} nomor PO secara berurutan (001 s/d ${String(resequenced.length).padStart(3, '0')})!`
      );
    }
  };

  const handleOpenAdminTab = () => {
    setActiveTab('admin');
  };

  const nextPoNumber = simpleStorage.generatePONumber(orders, poScope);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 flex flex-col antialiased">
      {/* Full Screen Splash Loader */}
      {isAppLoading && (
        <div className="fixed inset-0 z-100 bg-slate-50 dark:bg-slate-900 flex flex-col items-center justify-center animate-in fade-in duration-300">
          <div className="relative">
            {/* Spinning Ring */}
            <div className="w-20 h-20 rounded-full border-4 border-slate-200 dark:border-slate-800 border-t-indigo-600 dark:border-t-indigo-500 animate-spin"></div>
            {/* Center Icon */}
            <div className="absolute inset-0 flex items-center justify-center">
              <Package className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
            </div>
          </div>
          
          <div className="mt-8 text-center space-y-2">
            <h1 className="text-xl font-black tracking-tighter text-slate-900 dark:text-white">
              PO-WaveID
            </h1>
            <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900">
              <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse"></div>
              <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-widest">
                Menyinkronkan Database...
              </span>
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
              Mohon tunggu sebentar, sedang mengambil data dari Google Sheets.
            </p>
          </div>

          {/* Bottom Branding */}
          <div className="absolute bottom-10 text-[10px] font-bold text-slate-300 dark:text-slate-700 uppercase tracking-[0.2em]">
            Delta Center Cloud
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {notification && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white dark:bg-white dark:text-slate-900 px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Clean Top Navigation Bar - Responsif Otomatis Android (HP) & PC */}
      <header className="sticky top-0 z-30 bg-blue-900 text-white backdrop-blur-sm border-b border-blue-800">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand & Realtime Indicator */}
          <div 
            onClick={() => setActiveTab('form')}
            className="flex items-center gap-2 sm:gap-2.5 cursor-pointer select-none min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-xs shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0 overflow-hidden">
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-bold tracking-tight text-white block leading-tight truncate">
                  PO-WaveID
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[9px] text-indigo-700 dark:text-indigo-400 font-medium whitespace-nowrap">
                  <FileSpreadsheet className="w-2 h-2 text-indigo-500" />
                  <span>Server Online</span>
                </span>
              </div>
              <span className="hidden sm:block text-[10px] text-blue-200 font-mono truncate">
                Web Form &amp; Admin Real-time
              </span>
            </div>
          </div>

          {/* Right side: Theme Toggle & Tabs */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-1.5 sm:p-2 rounded-xl bg-blue-800 text-blue-100 hover:bg-blue-700 transition-all cursor-pointer border border-blue-700"
              title={isDarkMode ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-300" />}
            </button>

            {/* Center Tabs: Form, Cek Status, and dedicated Panel Admin */}
            <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-blue-800/50 rounded-xl text-[10px] sm:text-xs font-medium shrink-0 border border-blue-700">
              <button
                onClick={() => setActiveTab('form')}
                className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg transition-all ${
                  activeTab === 'form'
                    ? 'bg-white text-blue-900 shadow-2xs font-bold'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                Form PO
              </button>
              <button
                onClick={() => setActiveTab('history')}
                className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg transition-all flex items-center gap-1 sm:gap-1.5 ${
                  activeTab === 'history'
                    ? 'bg-white text-blue-900 shadow-2xs font-bold'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                Status
              </button>
              <button
                onClick={handleOpenAdminTab}
                className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg transition-all flex items-center gap-1 sm:gap-1.5 ${
                  activeTab === 'admin'
                    ? 'bg-amber-500 text-white shadow-xs font-bold'
                    : 'text-amber-400 hover:bg-white/10 font-semibold'
                }`}
              >
                Admin
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container - Renders Form, History/Cek Status, or full Admin Panel Page */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {/* Prominent Brand Hero + 2-Card Category Picker for Buyers (Visible Immediately Above the Fold) */}
        {activeTab !== 'admin' && (
          <div className="max-w-4xl mx-auto mb-4 sm:mb-5 px-1 sm:px-0 space-y-3 sm:space-y-4">
            {/* Brand Header: Ukuran penuh seperti semula */}
            <div className="flex flex-col items-center justify-center gap-2 text-center">
              <img
                src={logoSvg}
                alt="WaveID Logo"
                className="h-24 xs:h-32 sm:h-48 md:h-60 lg:h-64 w-auto max-w-full object-contain drop-shadow-sm transition-all duration-300"
              />
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 tracking-wide text-center">
                WaveID Official
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Pilih kategori Pre-Order di bawah ini
              </p>
            </div>

            {/* 2-Card Prominent Category Selector */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
              {/* Card 1: PO PCB / Komponen */}
              <button
                type="button"
                onClick={() => setPoScope('pcb')}
                className={`relative text-left p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col gap-2 ${
                  poScope === 'pcb'
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-500 dark:border-indigo-400 shadow-lg shadow-indigo-500/15 ring-2 ring-indigo-500/20'
                    : 'bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      poScope === 'pcb'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    <Cpu className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  {poScope === 'pcb' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold bg-indigo-600 text-white">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Dipilih</span>
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white leading-snug">
                    PO PCB / Komponen
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                    PCB Gen 3 &amp; komponen elektronik
                  </p>
                </div>
              </button>

              {/* Card 2: PO Merchandise */}
              <button
                type="button"
                onClick={() => setPoScope('merch')}
                className={`relative text-left p-3 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col gap-2 ${
                  poScope === 'merch'
                    ? 'bg-fuchsia-50/90 dark:bg-fuchsia-950/60 border-fuchsia-500 dark:border-fuchsia-400 shadow-lg shadow-fuchsia-500/15 ring-2 ring-fuchsia-500/20'
                    : 'bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 hover:border-fuchsia-300 dark:hover:border-fuchsia-700 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      poScope === 'merch'
                        ? 'bg-fuchsia-600 text-white shadow-sm'
                        : 'bg-fuchsia-100 dark:bg-fuchsia-950 text-fuchsia-600 dark:text-fuchsia-400'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  {poScope === 'merch' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold bg-fuchsia-600 text-white">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Dipilih</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950 dark:text-fuchsia-300 border border-fuchsia-200 dark:border-fuchsia-800">
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>BARU</span>
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white leading-snug">
                    PO Merchandise
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                    Kaos (S–XXL) &amp; Acrylic Box Wave
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'form' ? (
          <SimplePOForm
            scope={poScope}
            nextPoNumber={nextPoNumber}
            waConfig={waConfig}
            adminConfig={adminConfig}
            existingOrders={orders}
            onOpenWASettings={() => {}}
            onOpenAdminSettings={handleOpenAdminTab}
            onSubmitOrder={handleSubmitOrder}
          />
        ) : activeTab === 'history' ? (
          <SimpleOrderHistory
            scope={poScope}
            orders={orders}
            config={waConfig}
            danaPhone={adminConfig.danaPhone}
            initialFilter={statusFilter}
            onDeleteOrder={handleDeleteOrder}
            onClearAll={handleClearAllOrders}
            onResetSamples={handleResetSampleOrders}
            onViewQRIS={(order) => {
              setLatestCreatedOrder(order);
              setIsSuccessModalOpen(true);
            }}
            onUpdateOrderShipping={handleUpdateOrderShipping}
          />
        ) : (
          <div className="admin-panel space-y-6">
            <AdminPanelView
              scope={poScope}
              onAdminScopeChange={setPoScope}
              isMerchSheetUnsupported={isMerchSheetUnsupported}
              config={adminConfig}
              waConfig={waConfig}
              orders={orders}
              onSaveConfig={handleUpdateAdminConfig}
              onSaveWAConfig={handleUpdateWAConfig}
              onNavigateToForm={() => setActiveTab('form')}
              onUpdatePaymentStatus={handleUpdatePaymentStatus}
              onUpdateOrderShipping={handleUpdateOrderShipping}
              onUpdateOrder={handleUpdateOrder}
              onFixDuplicatePONumbers={handleFixDuplicatePONumbers}
              onDeleteOrder={handleDeleteOrder}
              onClearAllOrders={handleClearAllOrders}
              onOrdersImported={(importedOrders) => {
                setOrders(importedOrders);
                showNotification(`Database berhasil diimpor (${importedOrders.length} pesanan aktif)!`);
              }}
              isSynced={!isAppLoading}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">Created by Delta Center</span>
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            title="Total pengunjung website"
          >
            <Users className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
            <span>Pengunjung:</span>
            <span className="font-mono font-bold text-slate-900 dark:text-white">
              {visitorCount.toLocaleString('id-ID')}
            </span>
          </div>
        </div>
      </footer>

      {/* Popup Salin Nomor PO saat Memilih Pesan */}
      <POCopyModal
        isOpen={isPOCopyModalOpen}
        onClose={() => setIsPOCopyModalOpen(false)}
        order={latestCreatedOrder}
        danaPhone={adminConfig.danaPhone}
        onProceedToPayment={() => {
          setIsPOCopyModalOpen(false);
          setIsSuccessModalOpen(true);
        }}
      />

      {/* QRIS DANA & Order Success Modal */}
      <OrderSuccessModal
        isOpen={isSuccessModalOpen}
        onClose={() => setIsSuccessModalOpen(false)}
        order={latestCreatedOrder}
        config={waConfig}
        danaPhone={adminConfig.danaPhone}
        danaAccountName={adminConfig.danaAccountName}
        qrisImageUrl={adminConfig.qrisImageUrl}
        qrisPayload={adminConfig.qrisPayload}
        onNewOrder={() => {
          setIsSuccessModalOpen(false);
          setActiveTab('form');
        }}
      />
    </div>
  );
}
