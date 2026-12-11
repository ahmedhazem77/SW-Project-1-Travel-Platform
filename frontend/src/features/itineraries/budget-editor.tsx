"use client";

import { useState, type FormEvent } from "react";
import { PlannerIcon } from "./planner-ui";
import { addBudget, updateBudget, deleteBudget } from "./budget-api";
import { budgetCategories, currencies, digits, money, toMinor, type BudgetEntry, type BudgetCategory } from "./budget-model";
import type { Itinerary, ItineraryDay } from "./types";

type Draft = { id: string | null; category: BudgetCategory; description: string; amount: string; currency: string };
type Props = { itineraryId: string; day: ItineraryDay; disabled: boolean; mutate: (action: () => Promise<Itinerary>, message: string) => Promise<boolean> };
const button = "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";
export function BudgetEditor({ itineraryId, day, disabled, mutate }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const entries = day.budgets as BudgetEntry[];
  const prefix = `budget-${day._id}`;
  function open(entry?: BudgetEntry) {
    setError("");
    setDraft(entry ? { id: entry._id, category: entry.category, description: entry.description ?? "", amount: (entry.amountMinor / 10 ** digits(entry.currency)).toFixed(digits(entry.currency)), currency: entry.currency } : { id: null, category: "food", description: "", amount: "", currency: "EGP" });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || disabled) return;
    setError("");
    const amountMinor = toMinor(draft.amount, draft.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) { setError("Enter a non-negative amount with the correct decimal places."); return; }
    const input = { category: draft.category, description: draft.description.trim(), amountMinor, currency: draft.currency };
    const id = draft.id;
    if (await mutate(() => id ? updateBudget(itineraryId, day._id, id, input) : addBudget(itineraryId, day._id, input), id ? "Expense updated." : "Expense added.")) setDraft(null);
  }
  return <section className="space-y-3 border-t pt-4" aria-label={`Expenses for day ${day.order}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="font-semibold">Daily expenses</h5><p className="text-xs text-muted-foreground">Separate expenses; activity prices are included automatically.</p></div><button type="button" className={button} disabled={disabled || !!draft} onClick={() => open()}><PlannerIcon name="plus"/> Add expense</button></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {draft && <form onSubmit={submit} className="space-y-4 rounded-xl border bg-muted/25 p-4">
      <h6 className="font-medium">{draft.id ? "Edit expense" : "New expense"}</h6>
      <fieldset disabled={disabled} className="space-y-3">
        <div className="space-y-1"><label htmlFor={`${prefix}-category`} className="text-sm font-medium">Category</label><select id={`${prefix}-category`} className={field} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value as BudgetCategory})}>{Object.entries(budgetCategories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-1"><label htmlFor={`${prefix}-description`} className="text-sm font-medium">Description (optional)</label><input id={`${prefix}-description`} className={field} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})} placeholder="e.g. Lunch"/></div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><label htmlFor={`${prefix}-amount`} className="text-sm font-medium">Amount</label><input id={`${prefix}-amount`} className={field} required type="number" min="0" step={digits(draft.currency)?"0.01":"1"} value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></div><div className="space-y-1"><label htmlFor={`${prefix}-currency`} className="text-sm font-medium">Currency</label><select id={`${prefix}-currency`} className={field} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value})}>{currencies.map(currency=><option key={currency}>{currency}</option>)}</select></div></div>
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} onClick={()=>{setDraft(null);setError("");}}>Cancel</button><button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">Save expense</button></div>
      </fieldset>
    </form>}
    {!entries.length && !draft && <p className="text-sm text-muted-foreground">No separate expenses added yet.</p>}
    {!!entries.length && <div className="divide-y rounded-xl border">{entries.map(entry=><div key={entry._id} className="flex flex-wrap items-center justify-between gap-3 p-3"><div className="min-w-0 flex-1"><p className="text-xs font-medium text-muted-foreground">{budgetCategories[entry.category]}</p><p className="break-words text-sm font-medium">{entry.description || budgetCategories[entry.category]}</p></div><p className="text-sm font-semibold tabular-nums">{money(entry.amountMinor,entry.currency)}</p><div className="flex gap-1"><button type="button" title="Edit expense" aria-label={`Edit ${entry.description || entry.category}`} className={button} disabled={disabled || !!draft} onClick={()=>open(entry)}><PlannerIcon name="edit"/></button><button type="button" title="Delete expense" aria-label={`Delete ${entry.description || entry.category}`} className={`${button} text-destructive`} disabled={disabled || !!draft} onClick={()=>{if(window.confirm("Delete this expense?")) void mutate(()=>deleteBudget(itineraryId,day._id,entry._id),"Expense deleted.");}}><PlannerIcon name="trash"/></button></div></div>)}</div>}
  </section>;
}
