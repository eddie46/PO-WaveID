import { SimplePOOrder, OperationalExpense, ProductSetting, AdminStoreConfig, WAConfig, POScope } from '../types/po';

const STORAGE_KEY_GS_URL = 'po_waveid_gs_url_v5';

export function getGoogleSheetsUrl(): string {
  if (typeof window === 'undefined') return '';
  const stored = localStorage.getItem(STORAGE_KEY_GS_URL);
  if (stored) return stored;

  // URL restored for convenience, but be aware this is now public.
  return 'https://script.google.com/macros/s/AKfycbwQWNmB5T9OrxotJuZHzYtZMYpx2lzFCtA3Xc12u9XdPPhyWaGtFaDVI1edPeY2v2OGCw/exec';
}

export function saveGoogleSheetsUrl(url: string): void {
  localStorage.setItem(STORAGE_KEY_GS_URL, url.trim());
  // Re-evaluate merch scope support whenever URL changes
  merchScopeSupported = null;
}

let writeQueue: Promise<any> = Promise.resolve();
// null = not checked yet, true = deployed Apps Script supports scope=merch, false = legacy Apps Script
let merchScopeSupported: boolean | null = null;

export function getMerchScopeSupportStatus(): boolean | null {
  return merchScopeSupported;
}

async function executePost(url: string, action: string, data: any, scope: POScope = 'pcb') {
  const payload = JSON.stringify({ action, scope, data, ...data });
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    redirect: 'follow',
    body: payload,
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: res.ok, raw: text };
  }
}

async function callGsAction(action: string, data?: any, scope: POScope = 'pcb') {
  const url = getGoogleSheetsUrl();
  if (!url) return null;

  try {
    // For POST (writing) - serialize writes via queue to prevent concurrent appendRow race conditions in Google Sheets
    if (data) {
      // Protect PCB tabs: if writing to 'merch' scope, ensure the live Apps Script actually supports scope='merch'
      if (scope === 'merch') {
        if (merchScopeSupported === null) {
          await fetchAllDataFromSheets('merch');
        }
        if (merchScopeSupported !== true) {
          console.warn(`Skipping Sheets POST (${action}) for merch scope because Apps Script does not support scope=merch yet.`);
          return { success: false, scopeUnsupported: true };
        }
      }

      const nextWrite = writeQueue.then(
        () => executePost(url, action, data, scope),
        () => executePost(url, action, data, scope)
      );
      writeQueue = nextWrite.catch(() => {});
      return await nextWrite;
    }

    // For GET (reading)
    const scopeParam = scope === 'merch' ? '&scope=merch' : '&scope=pcb';
    const getUrl = `${url}${url.includes('?') ? '&' : '?'}action=${action}${scopeParam}&t=${Date.now()}`;
    const res = await fetch(getUrl, { redirect: 'follow' });
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (action === 'getData' && scope === 'merch') {
        if (parsed && parsed.scope === 'merch') {
          merchScopeSupported = true;
          return parsed;
        }
        // Legacy Apps Script returned PCB data instead of Merch tabs -> do not leak PCB data into Merch!
        merchScopeSupported = false;
        return { scopeUnsupported: true };
      }
      return parsed;
    } catch {
      // Self-heal if Google Sheet has an accidental duplicate header row ('id' / 'items_json')
      if (action === 'getData' && text.includes('items_json')) {
        console.warn('Detected duplicate header row in Orders sheet, auto-cleaning...');
        await executePost(url, 'deleteOrder', { id: 'id' }, scope);
        const retryRes = await fetch(
          `${url}${url.includes('?') ? '&' : '?'}action=${action}${scopeParam}&t=${Date.now()}`,
          { redirect: 'follow' }
        );
        const retryText = await retryRes.text();
        try {
          const retryParsed = JSON.parse(retryText);
          if (scope === 'merch') {
            if (retryParsed && retryParsed.scope === 'merch') {
              merchScopeSupported = true;
              return retryParsed;
            }
            merchScopeSupported = false;
            return { scopeUnsupported: true };
          }
          return retryParsed;
        } catch {
          return null;
        }
      }
      console.warn(`Google Sheets returned non-JSON for (${action}, scope=${scope})`);
      return null;
    }
  } catch (err) {
    console.warn(`Google Sheets Action Failed (${action}, scope=${scope}):`, err);
    return null;
  }
}

function normalizePaymentStatus(rawStatus: any): 'PAID' | 'PENDING' {
  const val = String(rawStatus ?? '').trim().toUpperCase();
  if (
    val === 'PAID' ||
    val === 'LUNAS' ||
    val === 'SUDAH LUNAS' ||
    val === 'SUDAH BAYAR' ||
    val === 'TERVERIFIKASI' ||
    val === 'DONE' ||
    val === 'TRUE' ||
    val === '1'
  ) {
    return 'PAID';
  }
  return 'PENDING';
}

export function normalizeOrderFromSheets(raw: any, scope: POScope = 'pcb'): SimplePOOrder {
  const statusCandidate =
    raw?.paymentStatus ?? raw?.payment_status ?? raw?.status ?? raw?.statusPembayaran ?? 'PENDING';
  const normalizedStatus = normalizePaymentStatus(statusCandidate);
  return {
    ...raw,
    scope: raw?.scope || scope,
    customerPhone: String(raw?.customerPhone ?? raw?.customer_phone ?? '').replace(/^'+/, ''),
    paymentStatus: normalizedStatus,
    paidAt:
      normalizedStatus === 'PAID'
        ? raw?.paidAt || raw?.createdAt || new Date().toISOString()
        : undefined,
  };
}

export async function fetchAllDataFromSheets(scope: POScope = 'pcb') {
  const res = await callGsAction('getData', undefined, scope);
  if (!res || res.scopeUnsupported) return res;

  if (Array.isArray(res.orders)) {
    const normalized = res.orders
      .filter((r: any) => r && r.id && String(r.id).toLowerCase() !== 'id')
      .map((r: any) => normalizeOrderFromSheets(r, scope));

    // Deduplicate by order.id (if any concurrent write ever duplicated rows in the sheet)
    const byId = new Map<string, SimplePOOrder>();
    for (const ord of normalized) {
      const existing = byId.get(ord.id);
      if (!existing) {
        byId.set(ord.id, ord);
      } else {
        const isPaid = existing.paymentStatus === 'PAID' || ord.paymentStatus === 'PAID';
        byId.set(ord.id, {
          ...existing,
          ...ord,
          paymentStatus: isPaid ? 'PAID' : 'PENDING',
          paidAt: isPaid ? (ord.paidAt || existing.paidAt || new Date().toISOString()) : undefined,
        });
      }
    }
    res.orders = Array.from(byId.values());
  }

  // Hydrate product imageUrl, sizeChartImageUrl & sizePrices from per-product Settings keys
  if (Array.isArray(res.products) && res.settings && typeof res.settings === 'object') {
    const adminProds: ProductSetting[] = Array.isArray(res.settings.adminConfig?.products)
      ? res.settings.adminConfig.products
      : [];
    const adminProdById = new Map<string, ProductSetting>();
    adminProds.forEach((ap) => {
      if (ap && ap.id) adminProdById.set(ap.id, ap);
    });

    res.products = res.products.map((prod: ProductSetting) => {
      if (!prod || !prod.id) return prod;
      const settingImg = res.settings[`product_img_${prod.id}`];
      const effectiveImg =
        prod.imageUrl && String(prod.imageUrl).trim()
          ? String(prod.imageUrl)
          : typeof settingImg === 'string' && settingImg.trim()
          ? settingImg
          : prod.imageUrl;

      const settingSizeChart = res.settings[`product_sizechart_${prod.id}`];
      const effectiveSizeChart =
        prod.sizeChartImageUrl && String(prod.sizeChartImageUrl).trim()
          ? String(prod.sizeChartImageUrl)
          : typeof settingSizeChart === 'string' && settingSizeChart.trim()
          ? settingSizeChart
          : prod.sizeChartImageUrl;

      const settingSizePrices = res.settings[`product_sizeprices_${prod.id}`];
      const fallbackSizePrices = adminProdById.get(prod.id)?.sizePrices;
      const rawSizePrices =
        prod.sizePrices && typeof prod.sizePrices === 'object' && Object.keys(prod.sizePrices).length > 0
          ? prod.sizePrices
          : settingSizePrices && typeof settingSizePrices === 'object' && !Array.isArray(settingSizePrices)
          ? settingSizePrices
          : fallbackSizePrices && typeof fallbackSizePrices === 'object'
          ? fallbackSizePrices
          : undefined;
      const effectiveSizePrices =
        rawSizePrices && Object.keys(rawSizePrices).length > 0 ? rawSizePrices : undefined;

      return {
        ...prod,
        ...(effectiveImg ? { imageUrl: effectiveImg } : {}),
        ...(effectiveSizeChart ? { sizeChartImageUrl: effectiveSizeChart } : {}),
        ...(effectiveSizePrices ? { sizePrices: effectiveSizePrices } : {}),
      };
    });
  }

  return res;
}

export async function upsertOrderToSheets(order: SimplePOOrder, scope: POScope = 'pcb') {
  return await callGsAction('upsertOrder', { data: { ...order, scope } }, scope);
}

export async function deleteOrderFromSheets(id: string, scope: POScope = 'pcb') {
  return await callGsAction('deleteOrder', { id }, scope);
}

export async function upsertExpenseToSheets(expense: OperationalExpense, scope: POScope = 'pcb') {
  return await callGsAction('upsertExpense', { data: expense }, scope);
}

export async function deleteExpenseFromSheets(id: string, scope: POScope = 'pcb') {
  return await callGsAction('deleteExpense', { id }, scope);
}

export async function saveProductsToSheets(products: ProductSetting[], scope: POScope = 'pcb') {
  const sanitized = (products || []).map((p) => ({
    ...p,
    imageUrl: p.imageUrl && p.imageUrl.length <= 45000 ? p.imageUrl : '',
  }));
  return await callGsAction('saveProducts', { data: sanitized }, scope);
}

export async function saveDanaConfigToSheets(config: AdminStoreConfig, scope: POScope = 'pcb') {
  return await callGsAction(
    'saveDanaConfig',
    {
      data: {
        danaPhone: config.danaPhone || '',
        danaAccountName: config.danaAccountName || '',
        autoDeductStock: config.autoDeductStock !== false,
        qrisImageUrl:
          config.qrisImageUrl && config.qrisImageUrl.length <= 45000 ? config.qrisImageUrl : '',
        qrisPayload: config.qrisPayload ? String(config.qrisPayload).trim() : '',
      },
    },
    scope
  );
}

export async function saveWAConfigToSheets(config: WAConfig, scope: POScope = 'pcb') {
  return await callGsAction(
    'saveWAConfig',
    {
      data: {
        mode: config.mode || 'group_link',
        phoneNumber: config.phoneNumber || '',
        groupLink: config.groupLink || '',
        groupName: config.groupName || '',
        paidGroupLink: config.paidGroupLink || '',
        paidGroupName: config.paidGroupName || '',
      },
    },
    scope
  );
}

export async function saveSettingToSheets(key: string, value: any, scope: POScope = 'pcb') {
  return await callGsAction('saveSetting', { key, value }, scope);
}

export async function saveAllOrdersToSheets(orders: SimplePOOrder[], scope: POScope = 'pcb') {
  return await callGsAction('saveAllOrders', { data: orders }, scope);
}

export async function saveAllExpensesToSheets(expenses: OperationalExpense[], scope: POScope = 'pcb') {
  return await callGsAction('saveAllExpenses', { data: expenses }, scope);
}

/**
 * Server-side Admin Authentication backed by Google Sheets (AdminUsers tab)
 */
export interface AdminAuthStatusResult {
  supported: boolean;
  configured: boolean;
  scope: POScope;
  error?: string;
}

export interface AdminAuthActionResult {
  success: boolean;
  authenticated?: boolean;
  needsSetup?: boolean;
  alreadyConfigured?: boolean;
  rateLimited?: boolean;
  unsupported?: boolean;
  username?: string;
  token?: string;
  welcomeMessage?: string;
  message?: string;
}

export async function checkAdminAuthStatusFromSheets(
  scope: POScope = 'pcb'
): Promise<AdminAuthStatusResult> {
  const url = getGoogleSheetsUrl();
  if (!url) {
    return {
      supported: false,
      configured: false,
      scope,
      error: 'URL Server Online belum terhubung.',
    };
  }
  try {
    const scopeParam = scope === 'merch' ? '&scope=merch' : '&scope=pcb';
    const getUrl = `${url}${url.includes('?') ? '&' : '?'}action=checkAdminAuth${scopeParam}&t=${Date.now()}`;
    const res = await fetch(getUrl, { redirect: 'follow' });
    const text = await res.text();
    const parsed = JSON.parse(text);
    if (parsed && parsed.authSupported === true) {
      return {
        supported: true,
        configured: Boolean(parsed.configured),
        scope,
      };
    }
    return {
      supported: false,
      configured: false,
      scope,
      error:
        'Skrip Server Online Anda masih versi lama dan belum mendukung login admin versi terbaru.',
    };
  } catch {
    return {
      supported: false,
      configured: false,
      scope,
      error: 'Gagal menghubungi Server Online. Periksa koneksi internet atau URL server.',
    };
  }
}

export async function verifyAdminLoginInSheets(
  scope: POScope,
  username: string,
  password: string
): Promise<AdminAuthActionResult> {
  const url = getGoogleSheetsUrl();
  if (!url) {
    return { success: false, message: 'URL Server Online belum terhubung.' };
  }
  try {
    const res = await executePost(url, 'verifyAdminLogin', { username, password }, scope);
    if (res && typeof res.success === 'boolean' && (res.authenticated || res.message || res.needsSetup)) {
      return res as AdminAuthActionResult;
    }
    return {
      success: false,
      unsupported: true,
      message:
        'Server Online belum mendukung login admin versi terbaru. Silakan perbarui skrip server lalu Deploy New version.',
    };
  } catch {
    return { success: false, message: 'Gagal memverifikasi login ke Server Online. Periksa koneksi Anda.' };
  }
}

export async function updateAdminCredentialsInSheets(
  scope: POScope,
  token: string,
  currentPassword: string,
  newUsername: string,
  newPassword: string
): Promise<AdminAuthActionResult> {
  const url = getGoogleSheetsUrl();
  if (!url) {
    return { success: false, message: 'URL Server Online belum terhubung.' };
  }
  try {
    const res = await executePost(
      url,
      'updateAdminCredentials',
      { token, currentPassword, newUsername, newPassword },
      scope
    );
    if (res && typeof res.success === 'boolean') {
      return res as AdminAuthActionResult;
    }
    return {
      success: false,
      message: 'Gagal memperbarui akun admin. Pastikan Server Online sudah versi terbaru.',
    };
  } catch {
    return { success: false, message: 'Gagal terhubung ke Server Online saat mengubah akun admin.' };
  }
}

const STORAGE_KEY_VISITOR_COUNT = 'po_waveid_visitor_count_v2';
const STORAGE_KEY_LAST_VISIT_TS = 'po_waveid_last_visit_ts_v2';
const VISIT_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes per browser visit

const visitorCountListeners = new Set<(count: number) => void>();

function extractVisitorCountFromPayload(data: any): number {
  if (!data || typeof data !== 'object') return 0;
  if (typeof data.visitorCount === 'number' && data.visitorCount > 0) {
    return Math.floor(data.visitorCount);
  }
  const rawSetting = data.settings?.web_visitor_count;
  if (typeof rawSetting === 'number' && rawSetting > 0) {
    return Math.floor(rawSetting);
  }
  if (rawSetting && typeof rawSetting === 'object' && typeof rawSetting.count === 'number' && rawSetting.count > 0) {
    return Math.floor(rawSetting.count);
  }
  return 0;
}

function updateCachedVisitorCount(nextCount: number) {
  if (!nextCount || nextCount < 1) return;
  const safe = Math.floor(nextCount);
  try {
    localStorage.setItem(STORAGE_KEY_VISITOR_COUNT, String(safe));
  } catch {}
  visitorCountListeners.forEach((cb) => {
    try {
      cb(safe);
    } catch {}
  });
}

export function subscribeToVisitorCount(listener: (count: number) => void): () => void {
  visitorCountListeners.add(listener);
  return () => {
    visitorCountListeners.delete(listener);
  };
}

export function getCachedVisitorCount(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY_VISITOR_COUNT) || '0');
    return isNaN(raw) || raw < 1 ? 1 : Math.floor(raw);
  } catch {
    return 1;
  }
}

export async function recordWebVisitInSheets(): Promise<number> {
  const cached = getCachedVisitorCount();
  if (typeof window === 'undefined') return cached;

  const now = Date.now();
  let lastVisit = 0;
  try {
    lastVisit = Number(localStorage.getItem(STORAGE_KEY_LAST_VISIT_TS) || '0') || 0;
  } catch {
    lastVisit = 0;
  }
  const shouldIncrement = !lastVisit || now - lastVisit >= VISIT_COOLDOWN_MS;
  const url = getGoogleSheetsUrl();

  if (!url) {
    const nextLocal = shouldIncrement ? cached + 1 : cached;
    updateCachedVisitorCount(nextLocal);
    if (shouldIncrement) {
      try {
        localStorage.setItem(STORAGE_KEY_LAST_VISIT_TS, String(now));
      } catch {}
    }
    return nextLocal;
  }

  try {
    // Path 1: Dedicated atomic recordWebVisit endpoint (latest google-apps-script.gs)
    if (shouldIncrement) {
      const res = await executePost(url, 'recordWebVisit', { ts: now }, 'pcb');
      if (res && res.success && typeof res.count === 'number' && res.count > 0) {
        const serverCount = Math.floor(res.count);
        updateCachedVisitorCount(serverCount);
        try {
          localStorage.setItem(STORAGE_KEY_LAST_VISIT_TS, String(now));
        } catch {}
        return serverCount;
      }
    } else {
      const getUrl = `${url}${url.includes('?') ? '&' : '?'}action=getVisitorCount&t=${now}`;
      const res = await fetch(getUrl, { redirect: 'follow' });
      const text = await res.text();
      const parsed = JSON.parse(text);
      if (parsed && parsed.success && typeof parsed.count === 'number' && parsed.count > 0) {
        const serverCount = Math.floor(parsed.count);
        updateCachedVisitorCount(serverCount);
        return serverCount;
      }
    }

    // Path 2: Compatible fallback using existing Settings sheet (getData + saveSetting)
    // Works immediately even before google-apps-script.gs is redeployed!
    const existingData = await fetchAllDataFromSheets('pcb');
    const serverCurrent = extractVisitorCountFromPayload(existingData);

    if (shouldIncrement) {
      const nextGlobalCount = Math.max(serverCurrent, 0) + 1;
      const saveRes = await executePost(
        url,
        'saveSetting',
        {
          key: 'web_visitor_count',
          value: { count: nextGlobalCount, updatedAt: new Date(now).toISOString() },
        },
        'pcb'
      );
      if (saveRes && saveRes.success) {
        updateCachedVisitorCount(nextGlobalCount);
        try {
          localStorage.setItem(STORAGE_KEY_LAST_VISIT_TS, String(now));
        } catch {}
        return nextGlobalCount;
      }
    }

    if (serverCurrent > 0) {
      updateCachedVisitorCount(serverCurrent);
      return serverCurrent;
    }
  } catch {
    // Offline fallback
  }

  return cached;
}

/**
 * Real-time polling for Google Sheets (Polite Polling + Instant Tab-Focus Sync)
 */
export function subscribeToSheetsRealtime(
  onData: (data: {
    orders?: SimplePOOrder[];
    products?: ProductSetting[];
    danaConfig?: Partial<AdminStoreConfig> | null;
    waConfig?: Partial<WAConfig> | null;
    expenses?: OperationalExpense[];
    settings?: any;
    scopeUnsupported?: boolean;
  }) => void,
  scope: POScope = 'pcb'
): () => void {
  let isCancelled = false;
  let isPolling = false;

  const poll = async () => {
    if (isCancelled || isPolling || !getGoogleSheetsUrl()) return;
    isPolling = true;
    try {
      const data = await fetchAllDataFromSheets(scope);
      if (data && !isCancelled) {
        const syncedVisitorCount = extractVisitorCountFromPayload(data);
        if (syncedVisitorCount > 0) {
          updateCachedVisitorCount(syncedVisitorCount);
        }
        onData(data);
      }
    } finally {
      isPolling = false;
    }
  };

  const handleVisibilityOrFocus = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    poll();
  };

  poll();
  const interval = setInterval(poll, 10000); // 10s polling + instant sync on tab focus

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  }

  return () => {
    isCancelled = true;
    clearInterval(interval);
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    }
  };
}
