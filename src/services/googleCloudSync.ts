import { SimplePOOrder, WAConfig, AdminStoreConfig, ShippingStatus, OperationalExpense, ProductSetting, POScope } from '../types/po';
import { simpleStorage } from './storage';
import {
  getGoogleSheetsUrl,
  upsertOrderToSheets,
  deleteOrderFromSheets,
  upsertExpenseToSheets,
  deleteExpenseFromSheets,
  saveProductsToSheets,
  saveDanaConfigToSheets,
  saveWAConfigToSheets,
  saveSettingToSheets,
  saveAllOrdersToSheets,
  saveAllExpensesToSheets,
  subscribeToSheetsRealtime,
} from './googleSheetsSync';

/**
 * PURE GOOGLE SHEETS DISPATCHER
 * Supports separate scopes: 'pcb' (PO PCB & Komponen) and 'merch' (PO Merchandise).
 * Every local change is synced to the matching tabs in Google Sheets.
 */

function isSheetsActive(): boolean {
  return !!getGoogleSheetsUrl();
}

const isSavingByScope: Record<POScope, boolean> = { pcb: false, merch: false };
const lastSavedAtByScope: Record<POScope, number> = { pcb: 0, merch: 0 };

/**
 * Subscribe to all data from Google Sheets for the given scope
 */
export function subscribeToOrders(
  onData: (orders: SimplePOOrder[]) => void,
  onAdminConfig?: (cfg: AdminStoreConfig) => void,
  onWAConfig?: (cfg: WAConfig) => void,
  scope: POScope = 'pcb',
  onScopeUnsupported?: () => void
): () => void {
  return subscribeToSheetsRealtime((data) => {
    if (data.scopeUnsupported) {
      if (onScopeUnsupported) onScopeUnsupported();
      return;
    }

    // Skip overwriting orders, settings & products if a save/resequence is currently in-flight or just completed (< 8s ago)
    if (isSavingByScope[scope] || Date.now() - lastSavedAtByScope[scope] < 8000) {
      return;
    }

    // 1. Sync Orders (Allow empty array)
    if (Array.isArray(data.orders)) {
      simpleStorage.saveOrders(data.orders, scope);
      onData(data.orders);
    }

    // 2. Sync Admin Config (from DanaConfig table, danaConfig_v2, or Settings fallback) & Products (from Products table)
    const cloudAdmin = data.danaConfig || data.settings?.danaConfig_v2 || data.settings?.adminConfig;
    if (onAdminConfig && (cloudAdmin || Array.isArray(data.products))) {
      const currentAdmin = simpleStorage.getAdminConfig(scope);

      let mergedProducts = currentAdmin.products;
      if (Array.isArray(data.products) && data.products.length > 0) {
        const uniqueProds: ProductSetting[] = [];
        const seenIds = new Set<string>();
        for (const p of data.products) {
          if (p && p.id && !seenIds.has(p.id)) {
            uniqueProds.push(p);
            seenIds.add(p.id);
          }
        }
        mergedProducts = uniqueProds;
      } else if (Array.isArray((cloudAdmin as any)?.products) && (cloudAdmin as any).products.length > 0) {
        mergedProducts = (cloudAdmin as any).products;
      }

      const updatedAdmin: AdminStoreConfig = {
        ...currentAdmin,
        ...(cloudAdmin && typeof cloudAdmin === 'object' ? cloudAdmin : {}),
        danaPhone:
          cloudAdmin?.danaPhone !== undefined && cloudAdmin.danaPhone !== ''
            ? String(cloudAdmin.danaPhone).replace(/^'+/, '')
            : currentAdmin.danaPhone || cloudAdmin?.danaPhone || '',
        danaAccountName:
          cloudAdmin?.danaAccountName !== undefined && cloudAdmin.danaAccountName !== ''
            ? String(cloudAdmin.danaAccountName)
            : currentAdmin.danaAccountName || cloudAdmin?.danaAccountName || '',
        qrisImageUrl:
          cloudAdmin?.qrisImageUrl !== undefined && cloudAdmin.qrisImageUrl !== ''
            ? String(cloudAdmin.qrisImageUrl)
            : currentAdmin.qrisImageUrl || cloudAdmin?.qrisImageUrl || '',
        qrisPayload:
          cloudAdmin?.qrisPayload !== undefined && cloudAdmin.qrisPayload !== ''
            ? String(cloudAdmin.qrisPayload)
            : data.settings?.danaConfig_v2?.qrisPayload ||
              data.settings?.adminConfig?.qrisPayload ||
              currentAdmin.qrisPayload ||
              '',
        autoDeductStock:
          cloudAdmin?.autoDeductStock !== undefined
            ? Boolean(cloudAdmin.autoDeductStock)
            : currentAdmin.autoDeductStock,
        products: mergedProducts,
      };

      simpleStorage.saveAdminConfig(updatedAdmin, scope);
      onAdminConfig(updatedAdmin);
    }

    // 3. Sync WA Config (from WhatsAppConfig table, waConfig_v2, or Settings fallback)
    const cloudWA = data.waConfig || data.settings?.waConfig_v2 || data.settings?.waConfig;
    if (cloudWA && onWAConfig && typeof cloudWA === 'object') {
      const currentWA = simpleStorage.getWAConfig(scope);
      const updatedWA: WAConfig = {
        ...currentWA,
        ...cloudWA,
        mode: cloudWA.mode || currentWA.mode || 'group_link',
        phoneNumber:
          cloudWA.phoneNumber !== undefined && cloudWA.phoneNumber !== ''
            ? String(cloudWA.phoneNumber).replace(/^'+/, '')
            : currentWA.phoneNumber || cloudWA.phoneNumber || '',
        groupLink:
          cloudWA.groupLink !== undefined && cloudWA.groupLink !== ''
            ? String(cloudWA.groupLink)
            : currentWA.groupLink || cloudWA.groupLink || '',
        groupName:
          cloudWA.groupName !== undefined && cloudWA.groupName !== ''
            ? String(cloudWA.groupName)
            : currentWA.groupName || cloudWA.groupName || '',
        paidGroupLink:
          cloudWA.paidGroupLink !== undefined && cloudWA.paidGroupLink !== ''
            ? String(cloudWA.paidGroupLink)
            : currentWA.paidGroupLink || cloudWA.paidGroupLink || '',
        paidGroupName:
          cloudWA.paidGroupName !== undefined && cloudWA.paidGroupName !== ''
            ? String(cloudWA.paidGroupName)
            : currentWA.paidGroupName || cloudWA.paidGroupName || '',
      };
      simpleStorage.saveWAConfig(updatedWA, scope);
      onWAConfig(updatedWA);
    }
  }, scope);
}

/**
 * Save or update an order
 */
export async function saveOrderCloud(order: SimplePOOrder, scope: POScope = 'pcb'): Promise<void> {
  const scopedOrder: SimplePOOrder = { ...order, scope };
  const local = simpleStorage.getOrders(scope);
  const idx = local.findIndex((o) => o.id === scopedOrder.id);
  if (idx >= 0) {
    local[idx] = scopedOrder;
  } else {
    local.unshift(scopedOrder);
  }
  simpleStorage.saveOrders(local, scope);

  if (isSheetsActive()) {
    upsertOrderToSheets(scopedOrder, scope).catch((e) => console.warn('Sheets sync failed', e));
  }
}

/**
 * Delete an order
 */
export async function deleteOrderCloud(orderId: string, scope: POScope = 'pcb'): Promise<void> {
  const local = simpleStorage.getOrders(scope).filter((o) => o.id !== orderId);
  simpleStorage.saveOrders(local, scope);

  if (isSheetsActive()) {
    deleteOrderFromSheets(orderId, scope).catch((e) => console.warn('Sheets delete failed', e));
  }
}

/**
 * Save Admin Store Config (saves to DanaConfig table, Products table, danaConfig_v2, and Settings fallback)
 */
export async function saveAdminConfigCloud(
  config: AdminStoreConfig,
  scope: POScope = 'pcb'
): Promise<AdminStoreConfig> {
  const prevLocal = simpleStorage.getAdminConfig(scope);
  const prevImgById = new Map<string, string>();
  const prevChartById = new Map<string, string>();
  const prevSizePricesById = new Map<string, Record<string, number>>();
  (prevLocal.products || []).forEach((p) => {
    if (p?.id && p.imageUrl) prevImgById.set(p.id, p.imageUrl);
    if (p?.id && p.sizeChartImageUrl) prevChartById.set(p.id, p.sizeChartImageUrl);
    if (p?.id && p.sizePrices && Object.keys(p.sizePrices).length > 0) {
      prevSizePricesById.set(p.id, p.sizePrices);
    }
  });

  isSavingByScope[scope] = true;
  lastSavedAtByScope[scope] = Date.now();
  simpleStorage.saveAdminConfig(config, scope);
  try {
    if (isSheetsActive()) {
      // Keep combined adminConfig JSON safely under Google Sheets 50,000-char cell limit by stripping base64 product images here
      const lightweightProducts = (config.products || []).map((p) => ({
        ...p,
        imageUrl: p.imageUrl && p.imageUrl.startsWith('data:image/') ? '' : p.imageUrl || '',
        sizeChartImageUrl:
          p.sizeChartImageUrl && p.sizeChartImageUrl.startsWith('data:image/')
            ? ''
            : p.sizeChartImageUrl || '',
      }));
      const safeSheetConfig: AdminStoreConfig = {
        ...config,
        products: lightweightProducts,
        qrisImageUrl:
          config.qrisImageUrl && config.qrisImageUrl.length > 45000 ? '' : config.qrisImageUrl,
      };
      await saveDanaConfigToSheets(safeSheetConfig, scope);
      await saveSettingToSheets(
        'danaConfig_v2',
        {
          danaPhone: safeSheetConfig.danaPhone || '',
          danaAccountName: safeSheetConfig.danaAccountName || '',
          autoDeductStock: safeSheetConfig.autoDeductStock !== false,
          qrisImageUrl: safeSheetConfig.qrisImageUrl || '',
          qrisPayload: safeSheetConfig.qrisPayload || '',
        },
        scope
      );
      await saveSettingToSheets('adminConfig', safeSheetConfig, scope);
      if (config.products) {
        await saveProductsToSheets(config.products, scope);
        // Also persist each uploaded/custom product image & size chart in its own Settings cell
        for (const p of config.products) {
          if (!p?.id) continue;
          const img = p.imageUrl || '';
          const isCustomCloudImg =
            (img.startsWith('data:image/') || img.startsWith('http://') || img.startsWith('https://')) &&
            img.length <= 45000;
          const prevImg = prevImgById.get(p.id) || '';
          const hadCustomCloudImg =
            prevImg.startsWith('data:image/') || prevImg.startsWith('http://') || prevImg.startsWith('https://');
          if (isCustomCloudImg) {
            await saveSettingToSheets(`product_img_${p.id}`, img, scope);
          } else if (!img && hadCustomCloudImg) {
            await saveSettingToSheets(`product_img_${p.id}`, '', scope);
          }

          const chart = p.sizeChartImageUrl || '';
          const isCustomCloudChart =
            (chart.startsWith('data:image/') || chart.startsWith('http://') || chart.startsWith('https://')) &&
            chart.length <= 45000;
          const prevChart = prevChartById.get(p.id) || '';
          const hadCustomCloudChart =
            prevChart.startsWith('data:image/') ||
            prevChart.startsWith('http://') ||
            prevChart.startsWith('https://');
          if (isCustomCloudChart) {
            await saveSettingToSheets(`product_sizechart_${p.id}`, chart, scope);
          } else if (!chart && hadCustomCloudChart) {
            await saveSettingToSheets(`product_sizechart_${p.id}`, '', scope);
          }

          const hasSizePrices = Boolean(
            p.sizePrices && typeof p.sizePrices === 'object' && Object.keys(p.sizePrices).length > 0
          );
          const hadSizePrices = prevSizePricesById.has(p.id);
          if (hasSizePrices) {
            await saveSettingToSheets(`product_sizeprices_${p.id}`, p.sizePrices, scope);
          } else if (hadSizePrices) {
            await saveSettingToSheets(`product_sizeprices_${p.id}`, {}, scope);
          }
        }
      }
    }
  } finally {
    lastSavedAtByScope[scope] = Date.now();
    isSavingByScope[scope] = false;
  }
  return config;
}

/**
 * Save WA Config (saves to WhatsAppConfig table, waConfig_v2, and Settings fallback)
 */
export async function saveWAConfigCloud(config: WAConfig, scope: POScope = 'pcb'): Promise<WAConfig> {
  isSavingByScope[scope] = true;
  lastSavedAtByScope[scope] = Date.now();
  simpleStorage.saveWAConfig(config, scope);
  try {
    if (isSheetsActive()) {
      await saveWAConfigToSheets(config, scope);
      await saveSettingToSheets('waConfig_v2', config, scope);
      await saveSettingToSheets('waConfig', config, scope);
    }
  } finally {
    lastSavedAtByScope[scope] = Date.now();
    isSavingByScope[scope] = false;
  }
  return config;
}

/**
 * Expenses
 */
export async function saveExpenseCloud(expense: OperationalExpense, scope: POScope = 'pcb'): Promise<void> {
  const local = simpleStorage.getExpenses(scope);
  const idx = local.findIndex((e) => e.id === expense.id);
  if (idx >= 0) local[idx] = expense;
  else local.unshift(expense);
  simpleStorage.saveExpenses(local, scope);

  if (isSheetsActive()) {
    upsertExpenseToSheets(expense, scope);
  }
}

export async function deleteExpenseCloud(id: string, scope: POScope = 'pcb'): Promise<void> {
  const local = simpleStorage.getExpenses(scope).filter((e) => e.id !== id);
  simpleStorage.saveExpenses(local, scope);

  if (isSheetsActive()) {
    deleteExpenseFromSheets(id, scope);
  }
}

export async function updateOrderPaymentStatusCloud(
  orderId: string,
  status: 'PENDING' | 'PAID',
  scope: POScope = 'pcb'
): Promise<SimplePOOrder[]> {
  const updated = simpleStorage.updateOrderPaymentStatus(orderId, status, scope);
  const order = updated.find((o) => o.id === orderId);
  if (order && isSheetsActive()) {
    upsertOrderToSheets(order, scope);
  }
  return updated;
}

export async function updateOrderShippingCloud(
  orderId: string,
  courier: string,
  trackingNumber: string,
  shippingStatus: ShippingStatus,
  scope: POScope = 'pcb'
): Promise<SimplePOOrder[]> {
  const updated = simpleStorage.updateOrderShipping(orderId, courier, trackingNumber, shippingStatus, scope);
  const order = updated.find((o) => o.id === orderId);
  if (order && isSheetsActive()) {
    upsertOrderToSheets(order, scope);
  }
  return updated;
}

export async function deductStockCloud(
  items: { name: string; quantity: number }[],
  scope: POScope = 'pcb'
): Promise<AdminStoreConfig> {
  const updatedConfig = simpleStorage.deductStock(items, scope);
  if (isSheetsActive()) {
    saveProductsToSheets(updatedConfig.products, scope);
  }
  return updatedConfig;
}

export async function resequenceOrdersCloud(
  sourceOrders?: SimplePOOrder[],
  scope: POScope = 'pcb'
): Promise<{ orders: SimplePOOrder[]; changedCount: number }> {
  const current = [...(sourceOrders || simpleStorage.getOrders(scope))];
  if (current.length === 0) {
    return { orders: [], changedCount: 0 };
  }

  // Sort orders chronologically by createdAt (oldest first gets 001, newest gets N)
  const chronological = [...current].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const now = new Date();
  const baseTag = scope === 'merch' ? 'POM' : 'PO';
  const fallbackPrefix = `${baseTag}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-`;

  let changedCount = 0;
  const newPoById = new Map<string, string>();

  chronological.forEach((order, idx) => {
    const seqStr = String(idx + 1).padStart(3, '0');
    let prefix = fallbackPrefix;
    const existingMatch = (order.poNumber || '').trim().match(/^(POM?-\d{6}-)/i);
    if (existingMatch) {
      prefix = existingMatch[1].toUpperCase();
    } else if (order.createdAt) {
      const d = new Date(order.createdAt);
      if (!isNaN(d.getTime())) {
        prefix = `${baseTag}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-`;
      }
    }

    const expectedPoNumber = `${prefix}${seqStr}`;
    if ((order.poNumber || '').trim().toUpperCase() !== expectedPoNumber.toUpperCase()) {
      changedCount++;
    }
    newPoById.set(order.id, expectedPoNumber);
  });

  const resequencedOrders = [...chronological]
    .reverse()
    .map((order) => ({
      ...order,
      scope,
      poNumber: newPoById.get(order.id) || order.poNumber,
    }));

  isSavingByScope[scope] = true;
  lastSavedAtByScope[scope] = Date.now();
  simpleStorage.saveOrders(resequencedOrders, scope);
  try {
    if (isSheetsActive()) {
      await saveAllOrdersToSheets(resequencedOrders, scope);
    }
  } catch (err) {
    console.warn('Failed to sync resequenced orders to Google Sheets:', err);
  } finally {
    lastSavedAtByScope[scope] = Date.now();
    isSavingByScope[scope] = false;
  }

  return { orders: resequencedOrders, changedCount };
}

export async function deleteAllOrdersCloud(scope: POScope = 'pcb'): Promise<void> {
  isSavingByScope[scope] = true;
  lastSavedAtByScope[scope] = Date.now();
  simpleStorage.saveOrders([], scope);
  try {
    if (isSheetsActive()) {
      await saveAllOrdersToSheets([], scope);
    }
  } finally {
    lastSavedAtByScope[scope] = Date.now();
    isSavingByScope[scope] = false;
  }
}

export function subscribeToExpenses(
  onData: (e: OperationalExpense[]) => void,
  scope: POScope = 'pcb'
) {
  return subscribeToSheetsRealtime((data) => {
    if (data.scopeUnsupported) return;
    if (Array.isArray(data.expenses)) {
      simpleStorage.saveExpenses(data.expenses, scope);
      onData(data.expenses);
    }
  }, scope);
}

// Backup compatibility
export function exportDatabaseBackup(
  orders: SimplePOOrder[],
  waConfig: WAConfig,
  adminConfig: AdminStoreConfig,
  expenses: OperationalExpense[],
  scope: POScope = 'pcb'
) {
  return {
    version: '1.0',
    appName: scope === 'merch' ? 'PO-WaveID-Merchandise' : 'PO-WaveID',
    scope,
    exportedAt: new Date().toISOString(),
    totalOrders: orders.length,
    data: { orders, waConfig, adminConfig, expenses },
  };
}

export function downloadDatabaseBackupFile(backup: any) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const tag = backup?.scope === 'merch' ? 'Merchandise' : 'PO_WaveID';
  a.download = `Backup_Database_${tag}_${new Date().toISOString().replace(/:/g, '-')}.json`;
  a.click();
}

export async function importDatabaseBackupCloud(
  data: any,
  mode: 'merge' | 'replace',
  scope: POScope = 'pcb'
) {
  let finalOrders = simpleStorage.getOrders(scope);
  if (mode === 'replace') {
    if (data.data?.orders) finalOrders = data.data.orders;
    else if (data.orders) finalOrders = data.orders;
  } else {
    const incoming = data.data?.orders || data.orders || [];
    finalOrders = [...finalOrders, ...incoming];
  }

  simpleStorage.saveOrders(finalOrders, scope);

  const adminConfig = data.data?.adminConfig || data.adminConfig;
  if (adminConfig) simpleStorage.saveAdminConfig(adminConfig, scope);

  const waConfig = data.data?.waConfig || data.waConfig;
  if (waConfig) simpleStorage.saveWAConfig(waConfig, scope);

  const expenses = data.data?.expenses || data.expenses || [];
  if (mode === 'replace') simpleStorage.saveExpenses(expenses, scope);
  else simpleStorage.saveExpenses([...simpleStorage.getExpenses(scope), ...expenses], scope);

  if (isSheetsActive()) {
    await saveAdminConfigCloud(simpleStorage.getAdminConfig(scope), scope);
    await saveWAConfigCloud(simpleStorage.getWAConfig(scope), scope);
    await saveAllOrdersToSheets(finalOrders, scope);
    await saveAllExpensesToSheets(simpleStorage.getExpenses(scope), scope);
  }

  return {
    orderCount: finalOrders.length,
    expenseCount: expenses.length,
    hasAdminConfig: !!adminConfig,
    hasWAConfig: !!waConfig,
    finalOrders,
    finalExpenses: simpleStorage.getExpenses(scope),
  };
}

export function updateExpenseCloud(expense: OperationalExpense, scope: POScope = 'pcb') {
  return saveExpenseCloud(expense, scope);
}
