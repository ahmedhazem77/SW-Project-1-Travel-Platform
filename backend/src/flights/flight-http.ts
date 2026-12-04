import {
  applyDecorators,
  BadRequestException,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';

export const flightValidation = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
  validationError: { target: false, value: false },
});

@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!/^[a-f\d]{24}$/i.test(value)) {
      throw new BadRequestException('Invalid id');
    }
    return value;
  }
}

const messages = {
  400: 'Invalid input',
  401: 'Not signed in',
  403: 'Not allowed',
  404: 'Not found',
  409: 'Conflicts with the current state',
  429: 'Too many requests',
  501: 'Not supported yet',
  503: 'A required integration is not available yet',
} as const;

export function ApiErrors(...codes: (keyof typeof messages)[]) {
  return applyDecorators(
    ...codes.map((status) =>
      ApiResponse({ status, description: messages[status] }),
    ),
  );
}
