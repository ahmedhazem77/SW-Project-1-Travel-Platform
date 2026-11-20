import { ApiProperty } from '@nestjs/swagger';
import { Equals } from 'class-validator';

export class DeactivateAccountDto {
  @ApiProperty({ example: true, description: 'Explicit confirmation (ACC-12)' })
  @Equals(true, { message: 'You must confirm account deactivation' })
  confirm: boolean;
}
