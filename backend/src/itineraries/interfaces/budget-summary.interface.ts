
export interface CurrencyBudgetSummary {
  currency: string;

  foodMinor: number;
  accommodationMinor: number;
  localTransportationMinor: number;
  activitiesMinor: number;
  intercityTransportationMinor: number;

  totalMinor: number;
}

export interface DayBudgetSummary {
  dayId: string;
  order: number;
  currencies: CurrencyBudgetSummary[];
}

export interface BudgetSummary {
  itineraryId: string;
  currencies: CurrencyBudgetSummary[];
  days: DayBudgetSummary[];
}

export type BudgetCategoryTotals = Pick<
  CurrencyBudgetSummary,
  | 'foodMinor'
  | 'accommodationMinor'
  | 'localTransportationMinor'
  | 'activitiesMinor'
  | 'intercityTransportationMinor'
>;

export interface ConvertedDayBudgetSummary {
  dayId: string;
  order: number;
  totalMinor: number;
  categories: BudgetCategoryTotals;
}

export interface CityBudgetSubtotal {
  currency: string;
  totalMinor: number;
}

export interface CityGroupSummary {
  cityId: string;
  startDayOrder: number;
  endDayOrder: number;
  dayCount: number;
  budgetSubtotal: CityBudgetSubtotal[];
}
