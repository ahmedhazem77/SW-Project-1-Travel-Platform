
import { PartialType } from '@nestjs/mapped-types';
import { AddActivityDto } from './add-activity.dto';

export class UpdateActivityDto extends PartialType(
  AddActivityDto,
) {}
