
import { PartialType } from '@nestjs/swagger';
import { AddTransportCostDto } from './add-transport-cost.dto';

export class UpdateTransportCostDto extends PartialType(
  AddTransportCostDto,
) {}
