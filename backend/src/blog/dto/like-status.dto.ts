import { ApiProperty } from '@nestjs/swagger';

export class LikeStatusDto {
  @ApiProperty({ example: true })
  liked: boolean;

  @ApiProperty({ example: 13, description: 'Post like count after this action' })
  likeCount: number;
}
