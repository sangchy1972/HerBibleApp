// Region-appropriate fallback display prices for the paywall screens.
//
// Real localized prices always come from StoreKit / Play Billing via
// `iap.fetchPrices()`. Until that async store query resolves (or when the
// device is offline), the paywall needs sensible placeholder strings — the old
// hardcoded NT$670 / NT$420 / NT$84 flashed New Taiwan Dollars to US/EU users.
import type { PlanId } from './iap';

const EUR_REGIONS = new Set([
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
]);

const USD_FALLBACK: Record<PlanId, string> = {
  lifetime: '$19.99',
  annual:   '$12.99',
  monthly:  '$2.99',
};

const REGION_FALLBACKS: Record<string, Record<PlanId, string>> = {
  TW: { lifetime: 'NT$670', annual: 'NT$420', monthly: 'NT$84' },
  HK: { lifetime: 'HK$158', annual: 'HK$98',  monthly: 'HK$23' },
  GB: { lifetime: '£19.99', annual: '£12.99', monthly: '£2.99' },
  BR: { lifetime: 'R$99,90', annual: 'R$64,90', monthly: 'R$14,90' },
  CA: { lifetime: 'CA$27.99', annual: 'CA$17.99', monthly: 'CA$3.99' },
  AU: { lifetime: 'A$29.99', annual: 'A$19.99', monthly: 'A$4.49' },
};

const EUR_FALLBACK: Record<PlanId, string> = {
  lifetime: '€19.99',
  annual:   '€12.99',
  monthly:  '€2.99',
};

/** Returns a fresh copy of region-matched fallback prices so callers never
 *  mutate the shared table. Defaults to USD when region is unknown. */
export function fallbackPricesForRegion(region?: string | null): Record<PlanId, string> {
  const code = (region ?? '').trim().toUpperCase();
  if (code && REGION_FALLBACKS[code]) return { ...REGION_FALLBACKS[code] };
  if (code && EUR_REGIONS.has(code)) return { ...EUR_FALLBACK };
  return { ...USD_FALLBACK };
}
