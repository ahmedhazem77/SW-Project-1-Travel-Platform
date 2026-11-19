
import { PartialType } from '@nestjs/mapped-types';
import { AddTransportCostDto } from './add-transport-cost.dto';

export class UpdateTransportCostDto extends PartialType(
  AddTransportCostDto,
) {}
