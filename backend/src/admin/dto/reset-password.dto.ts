import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../../auth/auth.constants';

export class ResetPasswordDto {
  @ApiPropertyOptional({ description: 'Omit to have one generated and returned once' })
  @IsOptional()
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  temporaryPassword?: string;
}
