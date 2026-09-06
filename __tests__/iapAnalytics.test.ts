// The reserved purchase event: iOS only, priced from the store product, and
// silent (null) whenever the numbers are not trustworthy.
import { numericPrice, purchaseEventFor } from '../src/services/iapAnalytics';

const purchase = { productId: 'herbible_premium_annual', transactionId: '2000000123' };
const product = { price: 29.99, currency: 'USD', title: 'Her Bible Premium (annual)' };

describe('purchaseEventFor', () => {
  test('iOS purchase with a priced product → reserved event params', () => {
    expect(purchaseEventFor(purchase, product, 'ios')).toEqual({
      transaction_id: '2000000123', value: 29.99, currency: 'USD',
      items: [{ item_id: 'herbible_premium_annual', item_name: 'Her Bible Premium (annual)', price: 29.99, quantity: 1 }],
    });
  });

  test('Android is auto-collected by Play Billing → never logged twice', () => {
    expect(purchaseEventFor(purchase, product, 'android')).toBeNull();
  });

  test('no usable price or currency → null, never a zero-value event', () => {
    expect(purchaseEventFor(purchase, { price: 'NT$670', currency: 'TWD' }, 'ios')).toBeNull();
    expect(purchaseEventFor(purchase, { price: 9.99, currency: 'dollars' }, 'ios')).toBeNull();
    expect(purchaseEventFor(purchase, null, 'ios')).toBeNull();
    expect(purchaseEventFor(null, product, 'ios')).toBeNull();
  });

  test('string prices from the store are accepted, the transaction id is optional', () => {
    const p = purchaseEventFor({ productId: 'herbible_remove_ads_lifetime' }, { price: '19.99', currency: 'HKD' }, 'ios');
    expect(p).toEqual({ value: 19.99, currency: 'HKD', items: [{ item_id: 'herbible_remove_ads_lifetime', item_name: 'herbible_remove_ads_lifetime', price: 19.99, quantity: 1 }] });
  });

  test('numericPrice', () => {
    expect(numericPrice(4.5)).toBe(4.5);
    expect(numericPrice('0')).toBe(0);
    expect(numericPrice(-1)).toBeNull();
    expect(numericPrice(NaN)).toBeNull();
    expect(numericPrice('abc')).toBeNull();
    expect(numericPrice(undefined)).toBeNull();
  });
});
