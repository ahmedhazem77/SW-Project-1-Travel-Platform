
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Min,
} from 'class-validator';

import {
  BudgetCategory,
} from '../schemas/budget-entry.schema';

export class AddBudgetEntryDto {
  @IsEnum(BudgetCategory)
  category!: BudgetCategory;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(0)
  amountMinor!: number;

  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}
