
import { PartialType } from '@nestjs/swagger';
import { AddBudgetEntryDto } from './add-budget-entry.dto';

export class UpdateBudgetEntryDto extends PartialType(
  AddBudgetEntryDto,
) {}
