import { ProductSetting } from '../types/po';

/**
 * Resolve the effective unit price for a specific product size.
 * Falls back to the product's base price when no custom size price is configured.
 */
export function getSizePrice(prod: ProductSetting, size?: string): number {
  const basePrice = Math.max(0, Number(prod.price) || 0);
  if (!size || !prod.sizePrices || typeof prod.sizePrices !== 'object') {
    return basePrice;
  }
  const raw = prod.sizePrices[size];
  if (raw !== undefined && raw !== null && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
    return Number(raw);
  }
  return basePrice;
}

/**
 * Clean a sizePrices map to keep only valid non-negative numbers for active sizes.
 */
export function sanitizeSizePrices(
  sizePrices?: Record<string, number> | null,
  activeSizes?: string[]
): Record<string, number> | undefined {
  if (!sizePrices || typeof sizePrices !== 'object') return undefined;
  const allowed = Array.isArray(activeSizes) && activeSizes.length > 0 ? new Set(activeSizes) : null;
  const cleaned: Record<string, number> = {};
  for (const [k, v] of Object.entries(sizePrices)) {
    const key = String(k).trim();
    if (!key) continue;
    if (allowed && !allowed.has(key)) continue;
    const num = Number(v);
    if (Number.isFinite(num) && num >= 0) {
      cleaned[key] = num;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/**
 * Compute min/max price across all configured sizes of a product.
 */
export function getProductPriceRange(prod: ProductSetting): {
  min: number;
  max: number;
  hasVariantPrices: boolean;
} {
  const basePrice = Math.max(0, Number(prod.price) || 0);
  const sizes = Array.isArray(prod.sizes) ? prod.sizes.filter(Boolean) : [];
  if (sizes.length === 0 || !prod.sizePrices || Object.keys(prod.sizePrices).length === 0) {
    return { min: basePrice, max: basePrice, hasVariantPrices: false };
  }
  const prices = sizes.map((sz) => getSizePrice(prod, sz));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return { min, max, hasVariantPrices: min !== max };
}

/**
 * Format display badge for a product card ("Rp 120.000" or "Rp 120.000 – Rp 135.000").
 */
export function formatProductPriceBadge(prod: ProductSetting): string {
  const { min, max, hasVariantPrices } = getProductPriceRange(prod);
  if (hasVariantPrices) {
    return `Rp ${min.toLocaleString('id-ID')} – Rp ${max.toLocaleString('id-ID')}`;
  }
  return `Rp ${min.toLocaleString('id-ID')}`;
}
