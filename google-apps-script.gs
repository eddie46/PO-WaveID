/**
 * GOOGLE APPS SCRIPT FOR PO-WAVEID (PCB & MERCHANDISE - OPSI B: TAB TERPISAH)
 * Paste this into Extensions > Apps Script in your Google Sheet
 * Then Deploy > Manage deployments > Edit (pencil icon) > Version: New version > Deploy
 */

const SHEETS_BY_SCOPE = {
  pcb: {
    orders: 'Orders',
    products: 'Products',
    dana: 'DanaConfig',
    wa: 'WhatsAppConfig',
    expenses: 'Expenses',
    settings: 'Settings'
  },
  merch: {
    orders: 'MerchOrders',
    products: 'MerchProducts',
    dana: 'MerchDanaConfig',
    wa: 'MerchWAConfig',
    expenses: 'MerchExpenses',
    settings: 'MerchSettings'
  }
};

function getScopeSheets(scope) {
  return scope === 'merch' ? SHEETS_BY_SCOPE.merch : SHEETS_BY_SCOPE.pcb;
}

function ensureScopeSheets(ss, cfg) {
  if (!ss.getSheetByName(cfg.orders)) {
    const s = ss.insertSheet(cfg.orders);
    s.appendRow(['id', 'po_number', 'customer_name', 'customer_phone', 'total_price', 'payment_status', 'items_json', 'raw_data_json', 'created_at']);
    s.setFrozenRows(1);
  }

  // 1. Tabel Pengaturan Harga, Stok, Varian Ukuran & Gambar Produk Katalog
  if (!ss.getSheetByName(cfg.products)) {
    const s = ss.insertSheet(cfg.products);
    s.appendRow(['id', 'name', 'price', 'stock', 'maxPerOrder', 'isActive', 'description', 'sizes_json', 'image_url']);
    s.setFrozenRows(1);
  }

  // 2. Tabel Pengaturan Pembayaran DANA & QRIS
  if (!ss.getSheetByName(cfg.dana)) {
    const s = ss.insertSheet(cfg.dana);
    s.appendRow(['danaPhone', 'danaAccountName', 'autoDeductStock', 'qrisImageUrl', 'updatedAt', 'qrisPayload']);
    s.setFrozenRows(1);
  }

  // 3. Tabel Tujuan WhatsApp Penerima Pesanan
  if (!ss.getSheetByName(cfg.wa)) {
    const s = ss.insertSheet(cfg.wa);
    s.appendRow(['mode', 'phoneNumber', 'groupLink', 'groupName', 'paidGroupLink', 'paidGroupName', 'updatedAt']);
    s.setFrozenRows(1);
  }

  if (!ss.getSheetByName(cfg.expenses)) {
    const s = ss.insertSheet(cfg.expenses);
    s.appendRow(['id', 'date', 'title', 'category', 'amount', 'paymentMethod', 'recipientOrVendor', 'notes', 'created_at']);
    s.setFrozenRows(1);
  }

  if (!ss.getSheetByName(cfg.settings)) {
    const s = ss.insertSheet(cfg.settings);
    s.appendRow(['key', 'value_json']);
    s.setFrozenRows(1);
  }
}

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureScopeSheets(ss, SHEETS_BY_SCOPE.pcb);
  ensureScopeSheets(ss, SHEETS_BY_SCOPE.merch);
}

function saveDanaSheet(ss, sheetName, cfg) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  sheet.clearContents();
  const phoneStr = cfg.danaPhone ? "'" + String(cfg.danaPhone).replace(/^'+/, '') : '';
  const rows = [
    ['danaPhone', 'danaAccountName', 'autoDeductStock', 'qrisImageUrl', 'updatedAt', 'qrisPayload'],
    [
      phoneStr,
      cfg.danaAccountName || '',
      cfg.autoDeductStock !== false,
      cfg.qrisImageUrl && String(cfg.qrisImageUrl).length <= 45000 ? cfg.qrisImageUrl : '',
      new Date().toISOString(),
      cfg.qrisPayload ? String(cfg.qrisPayload).trim() : ''
    ]
  ];
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
}

function saveWASheet(ss, sheetName, cfg) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  sheet.clearContents();
  const phoneStr = cfg.phoneNumber ? "'" + String(cfg.phoneNumber).replace(/^'+/, '') : '';
  const rows = [
    ['mode', 'phoneNumber', 'groupLink', 'groupName', 'paidGroupLink', 'paidGroupName', 'updatedAt'],
    [
      cfg.mode || 'group_link',
      phoneStr,
      cfg.groupLink || '',
      cfg.groupName || '',
      cfg.paidGroupLink || '',
      cfg.paidGroupName || '',
      new Date().toISOString()
    ]
  ];
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
}

function saveProductsSheet(ss, sheetName, products) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  sheet.clearContents();
  const rows = [['id', 'name', 'price', 'stock', 'maxPerOrder', 'isActive', 'description', 'sizes_json', 'image_url']];
  (products || []).forEach(p => {
    const sizesStr = Array.isArray(p.sizes) && p.sizes.length > 0 ? JSON.stringify(p.sizes) : '';
    const rawImg = p.imageUrl ? String(p.imageUrl) : '';
    const safeImg = rawImg.length <= 45000 ? rawImg : '';
    rows.push([p.id, p.name, p.price, p.stock, p.maxPerOrder, p.isActive, p.description || '', sizesStr, safeImg]);
  });
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
}

function doPost(e) {
  const result = { success: false, message: '', scope: 'pcb' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    setup(); // Ensure all PCB & Merch sheets exist before processing
    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;
    const scope = payload.scope === 'merch' ? 'merch' : 'pcb';
    result.scope = scope;
    const S = getScopeSheets(scope);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'upsertOrder') {
      const order = payload.data;
      const sheet = ss.getSheetByName(S.orders);
      const data = sheet.getDataRange().getValues();
      let rowIndex = -1;

      for (let i = 1; i < data.length; i++) {
        if (data[i][0] == order.id) {
          rowIndex = i + 1;
          break;
        }
      }

      const rowData = [
        order.id,
        order.poNumber,
        order.customerName,
        "'" + String(order.customerPhone || '').replace(/^'+/, ''),
        order.totalPrice,
        order.paymentStatus,
        JSON.stringify(order.items),
        JSON.stringify(order),
        order.createdAt || new Date().toISOString()
      ];

      if (rowIndex > 0) {
        sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sheet.appendRow(rowData);
      }
      result.success = true;
    }

    if (action === 'deleteOrder') {
      const id = payload.id;
      const sheet = ss.getSheetByName(S.orders);
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (data[i][0] == id) {
          sheet.deleteRow(i + 1);
        }
      }
      result.success = true;
    }

    if (action === 'upsertExpense') {
      const exp = payload.data;
      const sheet = ss.getSheetByName(S.expenses);
      const data = sheet.getDataRange().getValues();
      let rowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        if (data[i][0] == exp.id) {
          rowIndex = i + 1;
          break;
        }
      }
      const rowData = [
        exp.id, exp.date, exp.title, exp.category, exp.amount,
        exp.paymentMethod, exp.recipientOrVendor, exp.notes,
        exp.createdAt || new Date().toISOString()
      ];
      if (rowIndex > 0) {
        sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sheet.appendRow(rowData);
      }
      result.success = true;
    }

    if (action === 'deleteExpense') {
      const id = payload.id;
      const sheet = ss.getSheetByName(S.expenses);
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (data[i][0] == id) {
          sheet.deleteRow(i + 1);
        }
      }
      result.success = true;
    }

    // 1. Simpan Tabel Products / MerchProducts
    if (action === 'saveProducts') {
      saveProductsSheet(ss, S.products, payload.data || []);
      result.success = true;
    }

    // 2. Simpan Tabel DanaConfig / MerchDanaConfig
    if (action === 'saveDanaConfig') {
      const cfg = payload.data || payload.value || payload;
      saveDanaSheet(ss, S.dana, cfg);
      result.success = true;
    }

    // 3. Simpan Tabel WhatsAppConfig / MerchWAConfig
    if (action === 'saveWAConfig') {
      const cfg = payload.data || payload.value || payload;
      saveWASheet(ss, S.wa, cfg);
      result.success = true;
    }

    // Backward-compatible saveSetting
    if (action === 'saveSetting') {
      const { key, value } = payload;
      if ((key === 'adminConfig' || key === 'danaConfig_v2') && value) {
        saveDanaSheet(ss, S.dana, value);
        if (Array.isArray(value.products)) {
          saveProductsSheet(ss, S.products, value.products);
        }
      }
      if ((key === 'waConfig' || key === 'waConfig_v2') && value) {
        saveWASheet(ss, S.wa, value);
      }

      const sheet = ss.getSheetByName(S.settings);
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (data[i][0] == key) {
          sheet.deleteRow(i + 1);
        }
      }
      const valJson = JSON.stringify(value);
      sheet.appendRow([key, valJson]);
      result.success = true;
    }

    if (action === 'saveAllOrders') {
      const orders = payload.data || [];
      const sheet = ss.getSheetByName(S.orders);
      sheet.clearContents();
      const rows = [['id', 'po_number', 'customer_name', 'customer_phone', 'total_price', 'payment_status', 'items_json', 'raw_data_json', 'created_at']];
      orders.forEach(order => {
        if (!order || order.id === 'id') return;
        rows.push([
          order.id,
          order.poNumber,
          order.customerName,
          "'" + String(order.customerPhone || '').replace(/^'+/, ''),
          order.totalPrice,
          order.paymentStatus,
          JSON.stringify(order.items),
          JSON.stringify(order),
          order.createdAt || new Date().toISOString()
        ]);
      });
      sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      result.success = true;
    }

    if (action === 'saveAllExpenses') {
      const expenses = payload.data || [];
      const sheet = ss.getSheetByName(S.expenses);
      sheet.clearContents();
      const rows = [['id', 'date', 'title', 'category', 'amount', 'paymentMethod', 'recipientOrVendor', 'notes', 'created_at']];
      expenses.forEach(exp => {
        if (!exp || exp.id === 'id') return;
        rows.push([
          exp.id, exp.date, exp.title, exp.category, exp.amount,
          exp.paymentMethod, exp.recipientOrVendor, exp.notes,
          exp.createdAt || new Date().toISOString()
        ]);
      });
      sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      result.success = true;
    }

    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    result.message = err.toString();
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {}
  }
}

function safeParseJson(str, fallback) {
  if (!str || typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch (e) {
    return fallback;
  }
}

function doGet(e) {
  try {
    setup(); // Ensure all PCB & Merch sheets exist before reading
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = e && e.parameter ? e.parameter.action : 'getData';
    const scope = e && e.parameter && e.parameter.scope === 'merch' ? 'merch' : 'pcb';
    const S = getScopeSheets(scope);

    if (action === 'getData' || !action) {
      const data = {
        scope: scope,
        orders: [],
        products: [],
        danaConfig: null,
        waConfig: null,
        expenses: [],
        settings: {}
      };

      // Get Orders
      const orderSheet = ss.getSheetByName(S.orders);
      if (orderSheet) {
        const rows = orderSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (!rows[i][0] && !rows[i][1]) continue;
          if (String(rows[i][0]).toLowerCase() === 'id' || String(rows[i][1]).toLowerCase() === 'po_number' || String(rows[i][6]).toLowerCase() === 'items_json') {
            continue;
          }

          const colId = String(rows[i][0] || `ord-${i}`);
          const colPo = String(rows[i][1] || '');
          const colName = String(rows[i][2] || '');
          const colPhone = String(rows[i][3] || '').replace(/^'+/, '');
          const colTotal = Number(rows[i][4]);
          const rawStatusStr = String(rows[i][5] || '').trim().toUpperCase();
          const isColPaid =
            rawStatusStr === 'PAID' ||
            rawStatusStr === 'LUNAS' ||
            rawStatusStr === 'SUDAH LUNAS' ||
            rawStatusStr === 'SUDAH BAYAR' ||
            rawStatusStr === 'TRUE';

          const raw = safeParseJson(rows[i][7], {});
          const colItems = safeParseJson(rows[i][6], null);
          const parsedItems = Array.isArray(colItems)
            ? colItems
            : (Array.isArray(raw.items) ? raw.items : []);

          const rawPaid =
            String(raw.paymentStatus || '').trim().toUpperCase() === 'PAID' ||
            String(raw.paymentStatus || '').trim().toUpperCase() === 'LUNAS';
          const finalStatus = rawStatusStr
            ? (isColPaid ? 'PAID' : 'PENDING')
            : (rawPaid ? 'PAID' : 'PENDING');

          data.orders.push(Object.assign({}, raw, {
            id: colId || raw.id,
            scope: scope,
            poNumber: colPo || raw.poNumber,
            customerName: colName || raw.customerName,
            customerPhone: colPhone || String(raw.customerPhone || '').replace(/^'+/, ''),
            totalPrice: !isNaN(colTotal) && rows[i][4] !== '' ? colTotal : (raw.totalPrice || 0),
            paymentStatus: finalStatus,
            items: Array.isArray(parsedItems) ? parsedItems : [],
            createdAt: rows[i][8] || raw.createdAt || new Date().toISOString()
          }));
        }
      }

      // 1. Get Products (Tabel Pengaturan Harga, Stok & Varian Ukuran)
      const prodSheet = ss.getSheetByName(S.products);
      if (prodSheet) {
        const rows = prodSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (!rows[i][0] || String(rows[i][0]).toLowerCase() === 'id') continue;
          const rawSizes = rows[i].length > 7 ? rows[i][7] : '';
          let parsedSizes = [];
          if (rawSizes) {
            const asJson = safeParseJson(String(rawSizes), null);
            if (Array.isArray(asJson)) {
              parsedSizes = asJson.map(s => String(s).trim()).filter(Boolean);
            } else {
              parsedSizes = String(rawSizes).split(',').map(s => s.trim()).filter(Boolean);
            }
          }
          const rawImageUrl = rows[i].length > 8 ? String(rows[i][8] || '') : '';
          data.products.push({
            id: String(rows[i][0]),
            name: String(rows[i][1] || ''),
            price: Number(rows[i][2]) || 0,
            stock: Number(rows[i][3]) || 0,
            maxPerOrder: Number(rows[i][4]) || 1,
            isActive: rows[i][5] === true || String(rows[i][5]).toUpperCase() === 'TRUE',
            description: String(rows[i][6] || ''),
            sizes: parsedSizes,
            imageUrl: rawImageUrl || undefined
          });
        }
      }

      // Get Legacy Settings first (fallback)
      const setSheet = ss.getSheetByName(S.settings);
      if (setSheet) {
        const rows = setSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (rows[i][0] && rows[i][1] && String(rows[i][0]).toLowerCase() !== 'key') {
            const parsed = safeParseJson(rows[i][1], null);
            if (parsed !== null) {
              data.settings[rows[i][0]] = parsed;
            }
          }
        }
      }

      // 2. Get DanaConfig / MerchDanaConfig - Prioritas Utama
      const danaSheet = ss.getSheetByName(S.dana);
      if (danaSheet) {
        const rows = danaSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (String(r[0]).toLowerCase() === 'danaphone') continue;
          data.danaConfig = {
            danaPhone: String(r[0] ?? '').replace(/^'+/, ''),
            danaAccountName: String(r[1] ?? ''),
            autoDeductStock: r[2] === true || String(r[2]).toUpperCase() === 'TRUE',
            qrisImageUrl: String(r[3] ?? ''),
            qrisPayload: r.length > 5 ? String(r[5] ?? '') : ''
          };
          data.settings.adminConfig = Object.assign({}, data.settings.adminConfig || {}, data.danaConfig, {
            products: data.products
          });
          break;
        }
      }

      // 3. Get WhatsAppConfig / MerchWAConfig - Prioritas Utama
      const waSheet = ss.getSheetByName(S.wa);
      if (waSheet) {
        const rows = waSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (String(r[0]).toLowerCase() === 'mode') continue;
          data.waConfig = {
            mode: String(r[0] || 'group_link'),
            phoneNumber: String(r[1] ?? '').replace(/^'+/, ''),
            groupLink: String(r[2] ?? ''),
            groupName: String(r[3] ?? ''),
            paidGroupLink: String(r[4] ?? ''),
            paidGroupName: String(r[5] ?? '')
          };
          data.settings.waConfig = data.waConfig;
          break;
        }
      }

      // Get Expenses
      const expSheet = ss.getSheetByName(S.expenses);
      if (expSheet) {
        const rows = expSheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (!rows[i][0] || String(rows[i][0]).toLowerCase() === 'id') continue;
          data.expenses.push({
            id: rows[i][0],
            date: rows[i][1],
            title: rows[i][2],
            category: rows[i][3],
            amount: Number(rows[i][4]) || 0,
            paymentMethod: rows[i][5],
            recipientOrVendor: rows[i][6],
            notes: rows[i][7],
            createdAt: rows[i][8]
          });
        }
      }

      return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ success: false, message: 'Invalid action' })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      orders: [],
      products: [],
      expenses: [],
      settings: {},
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
