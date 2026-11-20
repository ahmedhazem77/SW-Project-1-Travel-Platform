import {
  applyDecorators,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
export const hotelValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  validationError: { target: false, value: false },
});
export function objectId(value: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value))
    throw new BadRequestException('Invalid ObjectId');
  return new Types.ObjectId(value);
}
export const hotelIdentityDescription =
  'Authenticated using Member 1 cookie identity/account-status adapter. Until that integration is configured this operation returns 503. Client-supplied roles or paid flags are never trusted.';
export function HotelApiErrors() {
  return applyDecorators(
    ...[
      {
        status: 400,
        description:
          'Invalid fields, dates, identifiers, or policy; booking/search/calendar spans must not exceed 366 nights',
      },
      { status: 401, description: 'Authentication required' },
      { status: 403, description: 'Role or assigned provider denied' },
      { status: 404, description: 'Resource not found or not owned' },
      {
        status: 409,
        description: 'Inventory, state, quote or idempotency conflict',
      },
      {
        status: 503,
        description:
          'Required peer integration unavailable or inventory temporarily busy',
      },
    ].map((response) => ApiResponse(response)),
  );
}
