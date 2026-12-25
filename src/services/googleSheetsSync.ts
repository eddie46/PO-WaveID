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

  // Hydrate product imageUrl & sizeChartImageUrl from per-product Settings keys
  if (Array.isArray(res.products) && res.settings && typeof res.settings === 'object') {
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

      return {
        ...prod,
        ...(effectiveImg ? { imageUrl: effectiveImg } : {}),
        ...(effectiveSizeChart ? { sizeChartImageUrl: effectiveSizeChart } : {}),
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
