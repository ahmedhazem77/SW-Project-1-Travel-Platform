
import { IsUrl } from 'class-validator';

export class AddActivityImageDto {
  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
    require_tld: false,
  })
  url!: string;
}
