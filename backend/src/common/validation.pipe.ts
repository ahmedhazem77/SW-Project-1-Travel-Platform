import { ValidationPipe } from '@nestjs/common';

/**
 * Validation for Member 6's controllers, applied with @UsePipes(AppValidationPipe).
 * There is no global ValidationPipe in main.ts yet. If the team leader adds one
 * with the same options, remove the @UsePipes(AppValidationPipe) lines.
 *
 * - whitelist + forbidNonWhitelisted: unknown body/query fields are rejected with 400
 *   instead of being silently written to the database.
 * - transform: query strings like "?page=2" become numbers, matching the DTO types.
 */
export const AppValidationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
