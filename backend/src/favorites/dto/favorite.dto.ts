import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional } from 'class-validator';
import { FAVORITE_TYPES } from '../schemas/favorite.schema';
import type { FavoriteType } from '../schemas/favorite.schema';

export class CreateFavoriteDto {
  @ApiProperty({ enum: FAVORITE_TYPES })
  @IsIn(FAVORITE_TYPES)
  type!: FavoriteType;

  @ApiProperty({ example: '6738a1b2c3d4e5f6a7b8c9d0' })
  @IsMongoId()
  targetId!: string;
}

export class ListFavoritesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: FAVORITE_TYPES })
  @IsOptional()
  @IsIn(FAVORITE_TYPES)
  type?: FavoriteType;
}

export class FavoritePageDto {
  @ApiProperty({ type: () => [FavoriteResponseDto] }) items!: FavoriteResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}

export class FavoriteResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: FAVORITE_TYPES }) type!: FavoriteType;
  @ApiProperty() targetId!: string;
  @ApiProperty() createdAt!: Date;
}
