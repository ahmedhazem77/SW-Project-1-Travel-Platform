import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsMongoId, IsString, Length, Matches } from 'class-validator';
import { Role } from '../../enums/role.enum';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../../auth/auth.constants';

export class CreateModeratorDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @ApiProperty({ enum: [Role.HOTEL_MODERATOR, Role.AIRLINE_MODERATOR] })
  @IsIn([Role.HOTEL_MODERATOR, Role.AIRLINE_MODERATOR])
  role: Role.HOTEL_MODERATOR | Role.AIRLINE_MODERATOR;

  @ApiProperty({ description: 'Id of the hotel or airline to manage' })
  @IsMongoId()
  providerId: string;

  @ApiProperty({
    description: 'Temporary password; the moderator must change it at first login',
  })
  @Matches(PASSWORD_REGEX, { message: PASSWORD_MESSAGE })
  temporaryPassword: string;
}
