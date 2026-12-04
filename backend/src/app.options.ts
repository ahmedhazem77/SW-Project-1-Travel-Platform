import type { NestApplicationOptions } from '@nestjs/common';

// rawBody: the Stripe webhook verifies its signature over the exact bytes sent.
export const APP_OPTIONS: NestApplicationOptions = { rawBody: true };
