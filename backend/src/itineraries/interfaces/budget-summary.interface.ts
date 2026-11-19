
import { BudgetCategory } from '../schemas/budget-entry.schema';

export interface CurrencyBudgetSummary {
  currency: string;

  foodMinor: number;
  accommodationMinor: number;
  localTransportationMinor: number;
  activitiesMinor: number;
  intercityTransportationMinor: number;

  totalMinor: number;
}

export interface BudgetSummary {
  itineraryId: string;
  currencies: CurrencyBudgetSummary[];
}
