import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

export enum ETicketFormat {
  PDF = 'pdf',
  JSON = 'json',
}

export class ETicketQueryDto {
  @ApiProperty({ enum: ETicketFormat, required: false, default: ETicketFormat.PDF })
  @IsOptional()
  @IsEnum(ETicketFormat)
  format?: ETicketFormat;
}

export class TicketAirportDto {
  @ApiProperty({ example: 'CAI' }) iataCode: string;
  @ApiProperty({ example: 'Cairo International Airport' }) name: string;
  @ApiProperty({ example: 'cairo', nullable: true, type: String }) city: string | null;
  @ApiProperty({ example: 'Africa/Cairo' }) timezone: string;
  @ApiProperty({ example: '2026-12-01T12:30:00.000Z', description: 'Instant in UTC' }) time: string;
  @ApiProperty({ example: '2026-12-01T14:30', description: "Local time at this airport" }) localTime: string;
  @ApiProperty({ example: '+02:00' }) utcOffset: string;
  @ApiProperty({ example: '14:30, Tue 1 Dec 2026 (Africa/Cairo, UTC+02:00)' }) display: string;
}

export class TicketSegmentDto {
  @ApiProperty({ example: 1 }) number: number;
  @ApiProperty({ example: 'MS777' }) flightNumber: string;
  @ApiProperty({ example: { name: 'EgyptAir', iataCode: 'MS' } }) airline: { name: string; iataCode: string };
  @ApiProperty({ type: TicketAirportDto }) departure: TicketAirportDto;
  @ApiProperty({ type: TicketAirportDto }) arrival: TicketAirportDto;
  @ApiProperty({ example: 'economy' }) cabinClass: string;
  @ApiProperty({ example: 'Cabin 7 kg; checked 1 x 23 kg' }) baggage: string;
}

export class TicketPassengerDto {
  @ApiProperty({ example: 'Sara Ahmed' }) name: string;
  @ApiProperty({ enum: ['adult', 'child', 'infant'] }) type: string;
}

export class ETicketDto {
  @ApiProperty({ example: 'TRV-8K2Q4Z' }) reference: string;
  @ApiProperty() bookingId: string;
  @ApiProperty({ example: 'confirmed' }) status: string;
  @ApiProperty({ description: 'Ticket issue date (payment confirmation), UTC' }) issuedAt: string;
  @ApiProperty({ type: [TicketPassengerDto] }) passengers: TicketPassengerDto[];
  @ApiProperty({ type: [TicketSegmentDto] }) segments: TicketSegmentDto[];
}
