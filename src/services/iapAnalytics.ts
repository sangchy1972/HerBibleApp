// Turns a completed store purchase into Firebase's reserved `purchase` event.
//
// WHY THE APP LOGS IT: Firebase counts in-app revenue only from `purchase` /
// `in_app_purchase` events carrying value + currency. The automatic
// `in_app_purchase` on iOS watches the StoreKit 1 payment queue; expo-iap
// buys through StoreKit 2, so nothing is collected there. Android's Play
// Billing purchases ARE auto-collected, so logging there too would count
// every sale twice — hence iOS only (owner 2026-09-06: "希望 Firebase 能统计到").
// Renewals happen on Apple's servers with no app in the loop; only the first
// charge is ever seen here. App Store Connect stays the source of truth.
//
// Pure: no native modules, so it is unit-tested directly.
import type { PurchaseEventParams } from './firebase';

export interface StoreProductPrice { price?: unknown; currency?: unknown; title?: unknown }

// "12.99" / 12.99 / "NT$670"(rejected) → number, else null.
export function numericPrice(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (typeof raw === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(raw)) return Number(raw);
  return null;
}

export function purchaseEventFor(
  purchase: { productId?: unknown; transactionId?: unknown; id?: unknown } | null | undefined,
  product: StoreProductPrice | null | undefined,
  platform: string,
): PurchaseEventParams | null {
  if (platform !== 'ios') return null;
  const sku = typeof purchase?.productId === 'string' ? purchase.productId : '';
  const value = numericPrice(product?.price);
  const currency = typeof product?.currency === 'string' && /^[A-Z]{3}$/.test(product.currency) ? product.currency : null;
  if (!sku || value === null || !currency) return null;
  const txn = purchase?.transactionId ?? purchase?.id;
  return {
    ...(typeof txn === 'string' && txn ? { transaction_id: txn } : {}),
    value,
    currency,
    items: [{ item_id: sku, item_name: typeof product?.title === 'string' && product.title ? product.title : sku, price: value, quantity: 1 }],
  };
}
