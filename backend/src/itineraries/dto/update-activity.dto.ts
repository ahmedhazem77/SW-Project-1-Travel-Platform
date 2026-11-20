
import { PartialType } from '@nestjs/swagger';
import { AddActivityDto } from './add-activity.dto';

export class UpdateActivityDto extends PartialType(
  AddActivityDto,
) {}
