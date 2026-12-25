import jsQR from 'jsqr';

export interface EMVTag {
  tag: string;
  value: string;
}

export interface QRISInfo {
  valid: boolean;
  merchantName: string;
  merchantCity: string;
  isDynamic: boolean;
}

export interface DecodedQRResult {
  rawText: string | null;
  qrisPayload: string | null;
  isDanaPersonal: boolean;
}

/**
 * Computes EMVCo / Bank Indonesia QRIS CRC-16/CCITT-FALSE checksum
 * Polynomial: 0x1021, Initial Value: 0xFFFF, Output: 4 uppercase hex chars.
 */
export function computeCRC16CCITT(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Parses top-level EMVCo TLV tags from a QRIS payload string.
 */
export function parseEMVCoTLV(raw: string): EMVTag[] | null {
  const payload = (raw || '').replace(/[\r\n]/g, '').trim();
  if (payload.length < 20) return null;

  const tags: EMVTag[] = [];
  let idx = 0;
  while (idx + 4 <= payload.length) {
    const tag = payload.slice(idx, idx + 2);
    const lenStr = payload.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = parseInt(lenStr, 10);
    const valueStart = idx + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > payload.length) {
      return null;
    }
    tags.push({ tag, value: payload.slice(valueStart, valueEnd) });
    idx = valueEnd;
  }

  if (idx !== payload.length || tags.length === 0) return null;
  return tags;
}

/**
 * Checks whether a string is a valid EMVCo / Bank Indonesia QRIS payload.
 */
export function isValidQRISPayload(raw?: string): boolean {
  if (!raw) return false;
  const payload = raw.replace(/[\r\n]/g, '').trim();
  const tags = parseEMVCoTLV(payload);
  if (!tags) return false;

  const formatIndicator = tags.find((t) => t.tag === '00')?.value;
  if (formatIndicator !== '01') return false;

  const hasMerchantAccount = tags.some((t) => {
    const num = parseInt(t.tag, 10);
    return num >= 26 && num <= 51;
  });
  if (!hasMerchantAccount) return false;

  const hasCountryOrCurrency =
    tags.some((t) => t.tag === '58') || tags.some((t) => t.tag === '53');
  return hasCountryOrCurrency;
}

/**
 * Extracts readable merchant info from a QRIS payload.
 */
export function extractQRISInfo(raw?: string): QRISInfo {
  if (!raw || !isValidQRISPayload(raw)) {
    return { valid: false, merchantName: '', merchantCity: '', isDynamic: false };
  }
  const tags = parseEMVCoTLV(raw.replace(/[\r\n]/g, '').trim()) || [];
  const merchantName = tags.find((t) => t.tag === '59')?.value || '';
  const merchantCity = tags.find((t) => t.tag === '60')?.value || '';
  const initiation = tags.find((t) => t.tag === '01')?.value || '11';
  return {
    valid: true,
    merchantName,
    merchantCity,
    isDynamic: initiation === '12',
  };
}

/**
 * Converts a static (or existing) EMVCo QRIS string into a Dynamic QRIS
 * with the exact transaction amount pre-filled (Tag 54) and a recomputed CRC-16 (Tag 63).
 */
export function generateDynamicQRIS(staticPayload: string, amount: number): string | null {
  const cleanAmount = Math.round(Number(amount) || 0);
  if (cleanAmount <= 0) return null;

  const payload = (staticPayload || '').replace(/[\r\n]/g, '').trim();
  if (!isValidQRISPayload(payload)) return null;

  const tags = parseEMVCoTLV(payload);
  if (!tags) return null;

  // Filter out old CRC (63) and any existing Transaction Amount (54)
  const filtered: EMVTag[] = [];
  let hasInitMethod = false;

  for (const item of tags) {
    if (item.tag === '63' || item.tag === '54') continue;
    if (item.tag === '01') {
      filtered.push({ tag: '01', value: '12' }); // 12 = Dynamic QRIS
      hasInitMethod = true;
    } else {
      filtered.push(item);
    }
  }

  // Ensure Tag 01 = '12' right after Tag 00 if it wasn't present
  if (!hasInitMethod) {
    const idx00 = filtered.findIndex((t) => t.tag === '00');
    filtered.splice(idx00 >= 0 ? idx00 + 1 : 0, 0, { tag: '01', value: '12' });
  }

  // Insert Tag 54 (Transaction Amount) right after Tag 53 (Currency) or before Tag 58 (Country)
  const amountTag: EMVTag = { tag: '54', value: String(cleanAmount) };
  const idx53 = filtered.findIndex((t) => t.tag === '53');
  const idx58 = filtered.findIndex((t) => t.tag === '58');
  if (idx53 >= 0) {
    filtered.splice(idx53 + 1, 0, amountTag);
  } else if (idx58 >= 0) {
    filtered.splice(idx58, 0, amountTag);
  } else {
    filtered.push(amountTag);
  }

  // Re-serialize TLV + CRC header ('6304')
  const serializedWithoutCrc =
    filtered
      .map((t) => `${t.tag}${String(t.value.length).padStart(2, '0')}${t.value}`)
      .join('') + '6304';

  const crc = computeCRC16CCITT(serializedWithoutCrc);
  return serializedWithoutCrc + crc;
}

/**
 * Loads an HTMLImageElement from a File or image URL / DataURL.
 */
function loadImageElement(source: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar QRIS'));

    if (typeof source === 'string') {
      img.src = source;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = String(e.target?.result || '');
      };
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.readAsDataURL(source);
    }
  });
}

function renderCropCanvas(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetDim: number
): HTMLCanvasElement {
  const scale = targetDim / Math.max(sw, sh);
  const cw = Math.max(1, Math.round(sw * scale));
  const ch = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  }
  return canvas;
}

function tryJsQR(
  canvas: HTMLCanvasElement,
  binarizeThreshold?: number
): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (binarizeThreshold !== undefined) {
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const bin = lum > binarizeThreshold ? 255 : 0;
      d[i] = bin;
      d[i + 1] = bin;
      d[i + 2] = bin;
    }
  }

  const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data ? decoded.data.replace(/[\r\n]/g, '').trim() : null;
}

async function tryNativeBarcodeDetector(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<string | null> {
  try {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
    const DetectorCtor = (window as any).BarcodeDetector;
    const detector = new DetectorCtor({ formats: ['qr_code'] });
    const results = await detector.detect(source);
    if (Array.isArray(results)) {
      for (const item of results) {
        const val = String(item?.rawValue || '').replace(/[\r\n]/g, '').trim();
        if (val) return val;
      }
    }
  } catch {
    // BarcodeDetector not supported for qr_code in this browser
  }
  return null;
}

function classifyDecodedText(rawText: string): DecodedQRResult {
  const cleaned = rawText.replace(/[\r\n]/g, '').trim();
  if (isValidQRISPayload(cleaned)) {
    return { rawText: cleaned, qrisPayload: cleaned, isDanaPersonal: false };
  }
  const lower = cleaned.toLowerCase();
  const isDanaPersonal = lower.includes('link.dana.id') || lower.includes('dana.id/qr');
  return { rawText: cleaned, qrisPayload: null, isDanaPersonal };
}

/**
 * Decodes any QR code from an uploaded image or DataURL using native BarcodeDetector
 * plus multi-scale, multi-crop, multi-threshold jsQR fallback, and classifies whether
 * it is a valid Bank Indonesia EMVCo QRIS Merchant payload or a personal DANA link.
 */
export async function decodeQRFromImageDetailed(
  source: File | string
): Promise<DecodedQRResult> {
  try {
    const img = await loadImageElement(source);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return { rawText: null, qrisPayload: null, isDanaPersonal: false };

    let fallbackNonQris: DecodedQRResult | null = null;
    const checkCandidate = (raw: string | null): DecodedQRResult | null => {
      if (!raw) return null;
      const classified = classifyDecodedText(raw);
      if (classified.qrisPayload) return classified;
      if (!fallbackNonQris) fallbackNonQris = classified;
      return null;
    };

    // Pass 0: Native BarcodeDetector on full image (best for QRIS posters with center logo / blur)
    const nativeFull = checkCandidate(await tryNativeBarcodeDetector(img));
    if (nativeFull) return nativeFull;

    // Crop regions covering standard full QR, tall QRIS posters (DANA Bisnis, GoPay, BCA, BRI, Mandiri)
    const crops: Array<[number, number, number, number, number]> = [
      [0, 0, w, h, Math.max(900, Math.min(1400, Math.max(w, h) * 1.5))],
      [0, 0, w, h, 650],
      [w * 0.08, h * 0.14, w * 0.84, h * 0.72, 950],
      [w * 0.08, h * 0.24, w * 0.84, h * 0.68, 950],
      [w * 0.08, h * 0.05, w * 0.84, h * 0.65, 950],
    ];

    for (const [sx, sy, sw, sh, dim] of crops) {
      const canvas = renderCropCanvas(img, sx, sy, sw, sh, dim);

      const nativeCrop = checkCandidate(await tryNativeBarcodeDetector(canvas));
      if (nativeCrop) return nativeCrop;

      const direct = checkCandidate(tryJsQR(canvas));
      if (direct) return direct;

      for (const threshold of [140, 110, 175]) {
        const bin = checkCandidate(tryJsQR(canvas, threshold));
        if (bin) return bin;
      }
    }

    return fallbackNonQris || { rawText: null, qrisPayload: null, isDanaPersonal: false };
  } catch {
    return { rawText: null, qrisPayload: null, isDanaPersonal: false };
  }
}

/**
 * Convenience wrapper returning only a valid EMVCo QRIS payload string (or null).
 */
export async function decodeQRISFromImage(source: File | string): Promise<string | null> {
  const res = await decodeQRFromImageDetailed(source);
  return res.qrisPayload;
}
