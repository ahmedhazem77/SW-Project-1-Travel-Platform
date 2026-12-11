export const budgetCategories = {
  food: "Food",
  accommodation: "Accommodation",
  local_transportation: "Local transport",
  activities: "Activities",
} as const;
export type BudgetCategory = keyof typeof budgetCategories;
export const currencies = ["AED", "EGP", "EUR", "GBP", "JPY", "SAR", "USD"] as const;
export interface BudgetInput { category: BudgetCategory; description: string; amountMinor: number; currency: string }
export interface BudgetEntry extends BudgetInput, Record<string, unknown> { _id: string }
export const categoryRows = [
  ["foodMinor", "Food"], ["accommodationMinor", "Accommodation"],
  ["localTransportationMinor", "Local transport"], ["activitiesMinor", "Activities"],
  ["intercityTransportationMinor", "Intercity transport"],
] as const;
export type CategoryTotals = Record<(typeof categoryRows)[number][0], number>;
export interface CurrencyTotal extends CategoryTotals { currency: string; totalMinor: number }
export interface BudgetSummary { itineraryId: string; currencies: CurrencyTotal[]; days: { dayId: string; order: number; currencies: CurrencyTotal[] }[] }
export interface ConvertedBudget { targetCurrency: string; totalMinor: number; categoryTotals: CategoryTotals; days: { dayId: string; order: number; totalMinor: number; categories: CategoryTotals }[]; rateDate: string | null }
export const digits = (currency: string) => currency === "JPY" ? 0 : 2;
export function money(amount: number, currency: string) {
  return `${currency} ${new Intl.NumberFormat("en-GB", { minimumFractionDigits: digits(currency), maximumFractionDigits: digits(currency) }).format(amount / 10 ** digits(currency))}`;
}
export function toMinor(value: string, currency: string) {
  const precision = digits(currency);
  const text = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > precision) return NaN;
  const result = Number(whole) * 10 ** precision + Number(fraction.padEnd(precision, "0"));
  return Number.isSafeInteger(result) ? result : NaN;
}
export function formatSubtotal(rows: { currency: string; totalMinor: number }[]) {
  return rows.length ? rows.map(row => money(row.totalMinor, row.currency)).join(" + ") : "No expenses yet";
}
export function groupSubtotal(summary: BudgetSummary, dayIds: string[]) {
  const totals = new Map<string, number>();
  for (const day of summary.days) if (dayIds.includes(day.dayId)) {
    for (const row of day.currencies) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.totalMinor);
  }
  return formatSubtotal([...totals].map(([currency, totalMinor]) => ({ currency, totalMinor })));
}
