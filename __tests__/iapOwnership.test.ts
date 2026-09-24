// restorePurchases grants the entitlement from getAvailablePurchases through
// isOwnedPurchase. expo-iap 4's PurchaseState is 'pending' | 'purchased' |
// 'unknown', and Play's queryPurchases lists a purchase still PENDING (cash
// at a store, slow card auth) too — `!== 'unknown'` used to grant ad-free
// before the money arrived (review 2026-09-24).
import { IAP_SKUS, isOwnedPurchase } from '../src/services/iap';

describe('isOwnedPurchase', () => {
  it('owns only our SKUs in the purchased state', () => {
    expect(isOwnedPurchase({ productId: IAP_SKUS.lifetime, purchaseState: 'purchased' })).toBe(true);
    expect(isOwnedPurchase({ productId: IAP_SKUS.annual, purchaseState: 'purchased' })).toBe(true);
    expect(isOwnedPurchase({ productId: IAP_SKUS.monthly, purchaseState: 'purchased' })).toBe(true);
  });

  it('refuses pending, unknown, missing and foreign purchases', () => {
    expect(isOwnedPurchase({ productId: IAP_SKUS.lifetime, purchaseState: 'pending' })).toBe(false);
    expect(isOwnedPurchase({ productId: IAP_SKUS.lifetime, purchaseState: 'unknown' })).toBe(false);
    expect(isOwnedPurchase({ productId: IAP_SKUS.lifetime })).toBe(false);
    expect(isOwnedPurchase({ productId: 'someone_elses_sku', purchaseState: 'purchased' })).toBe(false);
    expect(isOwnedPurchase({ purchaseState: 'purchased' })).toBe(false);
    expect(isOwnedPurchase(null)).toBe(false);
    expect(isOwnedPurchase(undefined)).toBe(false);
  });
});
