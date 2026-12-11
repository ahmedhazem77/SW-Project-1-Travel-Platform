"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { currencies } from "./budget-model";

export function BudgetCurrencySelector({ selectedCurrency, defaultLabel = "Account preference" }: { selectedCurrency?: string; defaultLabel?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  function change(currency: string) {
    const query = new URLSearchParams(searchParams.toString());
    if (currency) query.set("budgetCurrency", currency);
    else query.delete("budgetCurrency");
    const suffix = query.toString();
    startTransition(() => router.replace(`${pathname}${suffix ? `?${suffix}` : ""}`, { scroll: false }));
  }
  return <div className="w-full space-y-1.5 sm:w-auto">
    <label htmlFor="budget-display-currency" className="block text-xs font-medium">Display currency</label>
    <select id="budget-display-currency" value={selectedCurrency ?? ""} onChange={event => change(event.target.value)} disabled={pending} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 sm:min-w-44">
      <option value="">{defaultLabel}</option>
      {currencies.map(currency => <option key={currency} value={currency}>{currency}</option>)}
    </select>
    {pending && <p role="status" className="text-xs">Updating totals...</p>}
  </div>;
}
