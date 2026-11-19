import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

export class AddDayDto {
  @ApiProperty({
    description: 'MongoDB ID of the city for this day',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  cityId!: string;
}