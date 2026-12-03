/**
 * Supported currencies: the distinct `currency` values of the official
 * Countries.csv (France and Germany share EUR, so 8 countries give 7).
 *
 * For DTO validation, e.g. in Member 5's budget entries:
 *   @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
 *   @IsIn(SUPPORTED_CURRENCIES)
 *   currency: string;
 *
 * A test (reference.e2e-spec.ts) fails if this list ever differs from
 * Countries.csv. At runtime, CurrencyService reads the seeded countries instead.
 */
export const SUPPORTED_CURRENCIES = ['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD'] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

/**
 * ISO 4217 minor-unit digits per supported currency (fixed, not in the CSVs).
 * A test fails if a currency in the seeded countries has no entry here.
 */
export const CURRENCY_MINOR_UNITS: Readonly<Record<SupportedCurrency, number>> = {
  AED: 2,
  EGP: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  SAR: 2,
  USD: 2,
};
