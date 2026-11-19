
import { PartialType } from '@nestjs/mapped-types';
import { AddBudgetEntryDto } from './add-budget-entry.dto';

export class UpdateBudgetEntryDto extends PartialType(
  AddBudgetEntryDto,
) {}
