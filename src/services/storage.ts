import { SimplePOOrder, WAConfig, AdminStoreConfig, ProductSetting, ShippingStatus, OperationalExpense, POScope } from '../types/po';
import kaosWaveDesignImg from '../../public/assets/aistudio/1797393787163_e28737d1.jpg';

export const ACRYLIC_3D_PREVIEW_URL = `${import.meta.env.BASE_URL}assets/aistudio/preview_3d_live_1a55a90f.html`;

const STORAGE_KEYS: Record<POScope, {
  orders: string;
  waConfig: string;
  adminConfig: string;
  expenses: string;
  customCategories: string;
}> = {
  pcb: {
    orders: 'simple_po_orders_v2',
    waConfig: 'simple_po_wa_config_v3',
    adminConfig: 'simple_po_admin_config_v2',
    expenses: 'simple_po_expenses_v1',
    customCategories: 'custom_expense_categories_v1',
  },
  merch: {
    orders: 'simple_po_merch_orders_v1',
    waConfig: 'simple_po_merch_wa_config_v1',
    adminConfig: 'simple_po_merch_admin_config_v1',
    expenses: 'simple_po_merch_expenses_v1',
    customCategories: 'custom_merch_expense_categories_v1',
  },
};

export const DEFAULT_EXPENSE_CATEGORIES: string[] = [
  'Cetak PCB',
  'Bayar Bea Cukai',
  'Bahan Packing & Lakban',
  'Transportasi & BBM',
];

export const DEFAULT_MERCH_EXPENSE_CATEGORIES: string[] = [
  'Produksi Kaos / Konveksi',
  'Bahan & Potong Acrylic Box',
  'Bahan Packing & Lakban',
  'Transportasi & Ongkir',
];

export function getDefaultExpenseCategories(scope: POScope = 'pcb'): string[] {
  return scope === 'merch' ? DEFAULT_MERCH_EXPENSE_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
}

export const INITIAL_OPERATIONAL_EXPENSES: OperationalExpense[] = [
  {
    id: 'exp-001',
    date: '2026-11-01',
    title: 'Cetak Batch PCB Gen 3 & Solder C21',
    category: 'Cetak PCB',
    amount: 350000,
    paymentMethod: 'Transfer Bank',
    recipientOrVendor: 'Pabrik PCB Mandiri',
    notes: 'Batch 100 keping 2-layer FR4',
    createdAt: '2026-11-01T08:30:00.000Z',
    createdBy: 'DeltaC',
  },
  {
    id: 'exp-002',
    date: '2026-11-02',
    title: 'Pajak Impor & Bea Cukai Komponen PCB',
    category: 'Bayar Bea Cukai',
    amount: 125000,
    paymentMethod: 'Transfer Bank',
    recipientOrVendor: 'Bea Cukai / Kantor Pos',
    notes: 'Pungutan impor PIB no 98213',
    createdAt: '2026-11-02T10:15:00.000Z',
    createdBy: 'DeltaC',
  },
  {
    id: 'exp-003',
    date: '2026-11-02',
    title: '5 Rol Lakban Fragile & Bubble Wrap Tebal',
    category: 'Bahan Packing & Lakban',
    amount: 85000,
    paymentMethod: 'DANA / E-Wallet',
    recipientOrVendor: 'Toko Plastik Makmur',
    notes: 'Untuk packing pengiriman batch PO November',
    createdAt: '2026-11-02T11:45:00.000Z',
    createdBy: 'DeltaC',
  },
  {
    id: 'exp-004',
    date: '2026-11-03',
    title: 'Bensin Motor Antar Paket ke Agen Kurir',
    category: 'Transportasi & BBM',
    amount: 35000,
    paymentMethod: 'Tunai (Cash)',
    recipientOrVendor: 'SPBU Pertamina',
    notes: 'Pengiriman paket batch sore',
    createdAt: '2026-11-03T09:20:00.000Z',
    createdBy: 'DeltaC',
  },
];

export const DEFAULT_ADMIN_CONFIG: AdminStoreConfig = {
  products: [
    {
      id: 'pcb_gen3',
      name: 'PCB GEN 3',
      price: 100,
      stock: 50,
      maxPerOrder: 2,
      isActive: true,
      description: 'Papan sirkuit cetak generasi 3',
    },
    {
      id: 'solder_c21',
      name: 'PCB SOLDER C21',
      price: 100,
      stock: 50,
      maxPerOrder: 2,
      isActive: true,
      description: 'Modul PCB solder C21 only',
    },
  ],
  danaPhone: '',
  danaAccountName: '',
  autoDeductStock: true,
  qrisImageUrl: '',
};

export const DEFAULT_MERCH_ADMIN_CONFIG: AdminStoreConfig = {
  products: [
    {
      id: 'kaos_waveid',
      name: 'Kaos WaveID Official',
      price: 120000,
      stock: 50,
      maxPerOrder: 5,
      isActive: true,
      description: 'Kaos WaveID R-Phone V3 (Desain Depan, Belakang & Lengan) • Cotton Combed 30s',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      imageUrl: kaosWaveDesignImg,
    },
    {
      id: 'acrylic_box_wave',
      name: 'Acrylic Box Wave',
      price: 75000,
      stock: 50,
      maxPerOrder: 5,
      isActive: true,
      description: 'Box casing akrilik presisi 159×89×114 mm (Tebal 3.0 mm, T-Slot) • Bisa Smoke Gelap / Bening Clear',
      sizes: [],
      preview3dUrl: ACRYLIC_3D_PREVIEW_URL,
    },
  ],
  danaPhone: '',
  danaAccountName: '',
  autoDeductStock: true,
  qrisImageUrl: '',
};

export function getDefaultAdminConfig(scope: POScope = 'pcb'): AdminStoreConfig {
  return scope === 'merch' ? DEFAULT_MERCH_ADMIN_CONFIG : DEFAULT_ADMIN_CONFIG;
}

export const DEFAULT_WA_CONFIG: WAConfig = {
  mode: 'group_link',
  groupLink: '',
  phoneNumber: '',
  groupName: '',
  paidGroupLink: '',
  paidGroupName: '',
};

export const INITIAL_SIMPLE_ORDERS: SimplePOOrder[] = [
  {
    id: 'ord-001',
    poNumber: 'PO-202610-001',
    scope: 'pcb',
    createdAt: '2026-10-31T14:30:00.000Z',
    items: [
      {
        id: 'it-1',
        name: 'PCB GEN 3',
        quantity: 2,
        unitPrice: 100,
        subtotal: 200,
      },
    ],
    totalPrice: 200,
    customerName: 'Edi Purnomo',
    customerPhone: '0812-3456-7890',
    customerAddress: 'Jl. Merdeka No. 45, RT 02/05, Jakarta Selatan',
    confirmed: true,
    notes: 'Mohon dicek sebelum dikirim. Terima kasih.',
    sentToWA: true,
    paymentStatus: 'PAID',
    paidAt: '2026-10-31T15:00:00.000Z',
    courier: 'J&T Express',
    trackingNumber: 'JT1982739281',
    shippingStatus: 'SHIPPED',
    shippedAt: '2026-10-31T16:00:00.000Z',
  },
  {
    id: 'ord-002',
    poNumber: 'PO-202610-002',
    scope: 'pcb',
    createdAt: '2026-10-31T17:15:00.000Z',
    items: [
      {
        id: 'it-2',
        name: 'PCB SOLDER C21',
        quantity: 2,
        unitPrice: 100,
        subtotal: 200,
      },
    ],
    totalPrice: 200,
    customerName: 'Bambang Irawan',
    customerPhone: '0813-8899-7711',
    customerAddress: 'Kawasan Industri Cikarang Blok D-10, Bekasi',
    confirmed: true,
    notes: 'Kirim via kurir sameday jika tersedia.',
    sentToWA: true,
    paymentStatus: 'PENDING',
    courier: 'JNE Reguler',
    trackingNumber: '',
    shippingStatus: 'PENDING_SHIPMENT',
  },
];

function stripSizeSuffix(name: string): string {
  return name.replace(/\s*\(Ukuran:\s*[^)]+\)\s*/gi, '').trim().toLowerCase();
}

export const simpleStorage = {
  getOrders(scope: POScope = 'pcb'): SimplePOOrder[] {
    const key = STORAGE_KEYS[scope].orders;
    try {
      const data = localStorage.getItem(key);
      if (!data) {
        if (scope === 'merch') {
          localStorage.setItem(key, JSON.stringify([]));
          return [];
        }
        localStorage.setItem(key, JSON.stringify(INITIAL_SIMPLE_ORDERS));
        return INITIAL_SIMPLE_ORDERS;
      }
      return JSON.parse(data);
    } catch {
      return scope === 'merch' ? [] : INITIAL_SIMPLE_ORDERS;
    }
  },

  saveOrders(orders: SimplePOOrder[], scope: POScope = 'pcb'): void {
    const key = STORAGE_KEYS[scope].orders;
    try {
      localStorage.setItem(key, JSON.stringify(orders));
    } catch (e) {
      console.error('Failed to save orders to localStorage', e);
    }
  },

  updateOrderPaymentStatus(orderId: string, status: 'PENDING' | 'PAID', scope: POScope = 'pcb'): SimplePOOrder[] {
    const orders = this.getOrders(scope);
    const updated = orders.map((o) => {
      if (o.id === orderId) {
        return {
          ...o,
          paymentStatus: status,
          paidAt: status === 'PAID' ? new Date().toISOString() : undefined,
        };
      }
      return o;
    });
    this.saveOrders(updated, scope);
    return updated;
  },

  updateOrderShipping(
    orderId: string,
    courier: string,
    trackingNumber: string,
    shippingStatus: ShippingStatus,
    scope: POScope = 'pcb'
  ): SimplePOOrder[] {
    const orders = this.getOrders(scope);
    const updated = orders.map((o) => {
      if (o.id === orderId) {
        return {
          ...o,
          courier,
          trackingNumber,
          shippingStatus,
          shippedAt:
            shippingStatus === 'SHIPPED' || shippingStatus === 'DELIVERED'
              ? o.shippedAt || new Date().toISOString()
              : undefined,
        };
      }
      return o;
    });
    this.saveOrders(updated, scope);
    return updated;
  },

  updateOrderPaymentProof(orderId: string, paymentProofUrl: string, scope: POScope = 'pcb'): SimplePOOrder[] {
    const orders = this.getOrders(scope);
    const now = new Date().toISOString();
    const updated = orders.map((o) => {
      if (o.id === orderId) {
        return {
          ...o,
          paymentProofUrl,
          paymentProofUploadedAt: now,
        };
      }
      return o;
    });
    this.saveOrders(updated, scope);
    return updated;
  },

  getWAConfig(scope: POScope = 'pcb'): WAConfig {
    const key = STORAGE_KEYS[scope].waConfig;
    const data = localStorage.getItem(key);
    if (!data) {
      return DEFAULT_WA_CONFIG;
    }

    try {
      const parsed = JSON.parse(data) as WAConfig;
      return { ...DEFAULT_WA_CONFIG, ...parsed };
    } catch (e) {
      console.error('Failed to parse WAConfig, returning defaults.', e);
      return DEFAULT_WA_CONFIG;
    }
  },

  saveWAConfig(config: WAConfig, scope: POScope = 'pcb'): void {
    const key = STORAGE_KEYS[scope].waConfig;
    try {
      localStorage.setItem(key, JSON.stringify(config));
    } catch (e) {
      console.error('Failed to save WA config', e);
    }
  },

  getAdminConfig(scope: POScope = 'pcb'): AdminStoreConfig {
    const key = STORAGE_KEYS[scope].adminConfig;
    const defaultCfg = getDefaultAdminConfig(scope);
    const data = localStorage.getItem(key);
    if (!data) {
      return defaultCfg;
    }

    try {
      const parsed = JSON.parse(data) as AdminStoreConfig;
      const storedProducts = Array.isArray(parsed.products) ? parsed.products : defaultCfg.products;

      const uniqueProducts: ProductSetting[] = [];
      const seenIds = new Set<string>();

      for (const p of storedProducts) {
        if (p && p.id && !seenIds.has(p.id)) {
          let hydrated = p;
          if (
            scope === 'merch' &&
            !hydrated.imageUrl &&
            (hydrated.id === 'kaos_waveid' || (hydrated.name || '').toLowerCase().includes('kaos'))
          ) {
            hydrated = { ...hydrated, imageUrl: kaosWaveDesignImg };
          }
          if (
            scope === 'merch' &&
            !hydrated.preview3dUrl &&
            (hydrated.id === 'acrylic_box_wave' ||
              (hydrated.name || '').toLowerCase().includes('acrylic') ||
              (hydrated.name || '').toLowerCase().includes('akrilik'))
          ) {
            hydrated = { ...hydrated, preview3dUrl: ACRYLIC_3D_PREVIEW_URL };
          }
          uniqueProducts.push(hydrated);
          seenIds.add(p.id);
        }
      }

      return {
        ...defaultCfg,
        ...parsed,
        products: uniqueProducts,
      };
    } catch (e) {
      console.error('Failed to parse AdminConfig, returning defaults.', e);
      return defaultCfg;
    }
  },

  saveAdminConfig(config: AdminStoreConfig, scope: POScope = 'pcb'): void {
    const key = STORAGE_KEYS[scope].adminConfig;
    try {
      localStorage.setItem(key, JSON.stringify(config));
    } catch (e) {
      console.error('Failed to save admin config', e);
    }
  },

  deductStock(items: { name: string; quantity: number }[], scope: POScope = 'pcb'): AdminStoreConfig {
    const current = this.getAdminConfig(scope);
    if (!current.autoDeductStock) return current;

    const updatedProducts = current.products.map((p) => {
      const prodBase = p.name.trim().toLowerCase();
      // Sum all ordered items matching this product (including multiple size variants of the same product)
      const totalDeduct = items.reduce((sum, it) => {
        const itemBase = stripSizeSuffix(it.name || '');
        const isMatch =
          itemBase === prodBase ||
          itemBase.includes(prodBase) ||
          prodBase.includes(itemBase);
        return isMatch ? sum + (Number(it.quantity) || 0) : sum;
      }, 0);

      if (totalDeduct > 0) {
        return {
          ...p,
          stock: Math.max(0, p.stock - totalDeduct),
        };
      }
      return p;
    });

    const updatedConfig: AdminStoreConfig = {
      ...current,
      products: updatedProducts,
    };
    this.saveAdminConfig(updatedConfig, scope);
    return updatedConfig;
  },

  generatePONumber(ordersOrCount: SimplePOOrder[] | number, scope: POScope = 'pcb'): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = scope === 'merch' ? `POM-${year}${month}-` : `PO-${year}${month}-`;

    const ordersList: SimplePOOrder[] = Array.isArray(ordersOrCount)
      ? ordersOrCount
      : this.getOrders(scope);

    const existingNumbers = new Set<string>();
    let maxSeq = typeof ordersOrCount === 'number' ? ordersOrCount : ordersList.length;

    for (const o of ordersList) {
      if (!o?.poNumber) continue;
      const upper = o.poNumber.trim().toUpperCase();
      existingNumbers.add(upper);
      const match = upper.match(/(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    let nextSeq = maxSeq + 1;
    let candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;
    while (existingNumbers.has(candidate.toUpperCase())) {
      nextSeq++;
      candidate = `${prefix}${String(nextSeq).padStart(3, '0')}`;
    }
    return candidate;
  },

  getExpenses(scope: POScope = 'pcb'): OperationalExpense[] {
    const key = STORAGE_KEYS[scope].expenses;
    try {
      const data = localStorage.getItem(key);
      if (!data) {
        if (scope === 'merch') {
          localStorage.setItem(key, JSON.stringify([]));
          return [];
        }
        localStorage.setItem(key, JSON.stringify(INITIAL_OPERATIONAL_EXPENSES));
        return INITIAL_OPERATIONAL_EXPENSES;
      }
      return JSON.parse(data);
    } catch {
      return scope === 'merch' ? [] : INITIAL_OPERATIONAL_EXPENSES;
    }
  },

  saveExpenses(expenses: OperationalExpense[], scope: POScope = 'pcb'): void {
    const key = STORAGE_KEYS[scope].expenses;
    try {
      localStorage.setItem(key, JSON.stringify(expenses));
    } catch (e) {
      console.error('Failed to save expenses to localStorage', e);
    }
  },

  addExpense(expense: OperationalExpense, scope: POScope = 'pcb'): OperationalExpense[] {
    const current = this.getExpenses(scope);
    const updated = [expense, ...current];
    this.saveExpenses(updated, scope);
    return updated;
  },

  updateExpense(expense: OperationalExpense, scope: POScope = 'pcb'): OperationalExpense[] {
    const current = this.getExpenses(scope);
    const updated = current.map((item) => (item.id === expense.id ? expense : item));
    this.saveExpenses(updated, scope);
    return updated;
  },

  deleteExpense(id: string, scope: POScope = 'pcb'): OperationalExpense[] {
    const current = this.getExpenses(scope);
    const updated = current.filter((item) => item.id !== id);
    this.saveExpenses(updated, scope);
    return updated;
  },

  getCustomExpenseCategories(scope: POScope = 'pcb'): string[] {
    const key = STORAGE_KEYS[scope].customCategories;
    try {
      const data = localStorage.getItem(key);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveCustomExpenseCategories(categories: string[], scope: POScope = 'pcb'): void {
    const key = STORAGE_KEYS[scope].customCategories;
    try {
      localStorage.setItem(key, JSON.stringify(categories));
    } catch (e) {
      console.error('Failed to save custom categories to localStorage', e);
    }
  },

  addCustomExpenseCategory(category: string, scope: POScope = 'pcb'): string[] {
    const clean = category.trim();
    if (!clean) return this.getCustomExpenseCategories(scope);
    const current = this.getCustomExpenseCategories(scope);
    const defaults = getDefaultExpenseCategories(scope);
    if (!current.includes(clean) && !defaults.includes(clean)) {
      const updated = [...current, clean];
      this.saveCustomExpenseCategories(updated, scope);
      return updated;
    }
    return current;
  },
};
