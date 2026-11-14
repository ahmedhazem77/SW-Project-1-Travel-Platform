import { Type } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, Equals, IsArray, IsInt, IsMongoId, IsString, Max, Min, ValidateNested } from 'class-validator';
export class BookingRoomDto {
  @IsMongoId() roomId: string;
  @IsInt() @Min(0) adults: number;
  @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(17, { each: true }) childrenAges: number[];
}
export class CreateBookingDto {
  @IsMongoId() hotelId: string;
  @IsString() checkIn: string;
  @IsString() checkOut: string;
  @IsArray() @ArrayNotEmpty() @ArrayUnique((r: BookingRoomDto) => r.roomId) @ValidateNested({ each: true }) @Type(() => BookingRoomDto) rooms: BookingRoomDto[];
}
export class CancelBookingDto { @IsString() quoteId: string; @Equals(true) confirm: true; }
