import { apiFetch } from "@/lib/api";
import type { Itinerary } from "./types";
import type { BudgetInput } from "./budget-model";

const pathFor = (id: string, day: string) => `/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(day)}/budgets`;
export function addBudget(id: string, day: string, input: BudgetInput) { return apiFetch<Itinerary>(pathFor(id, day), { method: "POST", body: JSON.stringify(input) }); }
export function updateBudget(id: string, day: string, entry: string, input: BudgetInput) { return apiFetch<Itinerary>(`${pathFor(id, day)}/${encodeURIComponent(entry)}`, { method: "PATCH", body: JSON.stringify(input) }); }
export function deleteBudget(id: string, day: string, entry: string) { return apiFetch<Itinerary>(`${pathFor(id, day)}/${encodeURIComponent(entry)}`, { method: "DELETE" }); }
