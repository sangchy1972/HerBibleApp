import { fallbackPricesForRegion } from '../src/services/iapDisplay';

describe('fallbackPricesForRegion', () => {
  it('defaults to USD for US and unknown regions instead of NT$', () => {
    expect(fallbackPricesForRegion('US')).toEqual({ lifetime: '$19.99', annual: '$12.99', monthly: '$2.99' });
    expect(fallbackPricesForRegion(null)).toEqual({ lifetime: '$19.99', annual: '$12.99', monthly: '$2.99' });
    expect(fallbackPricesForRegion('')).toEqual({ lifetime: '$19.99', annual: '$12.99', monthly: '$2.99' });
  });

  it('matches major regional currencies (TW, EUR, GB, BR)', () => {
    expect(fallbackPricesForRegion('tw').lifetime).toBe('NT$670');
    expect(fallbackPricesForRegion('DE').annual).toBe('€12.99');
    expect(fallbackPricesForRegion('FR').monthly).toBe('€2.99');
    expect(fallbackPricesForRegion('GB').lifetime).toBe('£19.99');
    expect(fallbackPricesForRegion('BR').annual).toBe('R$64,90');
  });

  it('returns a fresh object each call', () => {
    const a = fallbackPricesForRegion('US');
    a.lifetime = 'mutated';
    expect(fallbackPricesForRegion('US').lifetime).toBe('$19.99');
  });
});
