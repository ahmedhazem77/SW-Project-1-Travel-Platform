import { applyDecorators } from '@nestjs/common';
import type { Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { ItineraryErrorResponseDto } from './dto/itinerary-response.dto';

interface ItinerarySwaggerOptions {
  requirement: string;
  summary: string;
  description: string;
  response: Type<unknown>;
  request?: Type<unknown>;
  authenticated?: boolean;
  successStatus?: number;
  params?: string[];
  notFound?: boolean;
  conflict?: boolean;
  serviceUnavailable?: boolean;
  /** Binary success body (e.g. 'application/pdf'); `response` is then ignored. */
  binaryContentType?: string;
}

export function ApiItineraryOperation(
  options: ItinerarySwaggerOptions,
): MethodDecorator {
  const authenticated = options.authenticated ?? true;
  const decorators: MethodDecorator[] = [
    ...(options.binaryContentType
      ? [ApiProduces(options.binaryContentType)]
      : []),
    ApiOperation({
      summary: `${options.requirement}: ${options.summary}`,
      description: options.description,
    }),
    ApiResponse({
      status: options.successStatus ?? 200,
      ...(options.binaryContentType
        ? {
            content: {
              [options.binaryContentType]: {
                schema: { type: 'string', format: 'binary' },
              },
            },
          }
        : {
            type: options.successStatus === 204 ? undefined : options.response,
          }),
      description:
        options.successStatus === 204
          ? 'The operation completed successfully.'
          : 'Successful response.',
    }),
    ApiBadRequestResponse({
      type: ItineraryErrorResponseDto,
      description: 'Invalid input or identifier.',
    }),
  ];

  if (options.request) {
    decorators.push(ApiBody({ type: options.request }));
  }
  if (authenticated) {
    decorators.push(
      ApiCookieAuth(ACCESS_COOKIE),
      ApiUnauthorizedResponse({
        type: ItineraryErrorResponseDto,
        description: 'Authentication is required.',
      }),
      ApiForbiddenResponse({
        type: ItineraryErrorResponseDto,
        description: 'The authenticated user cannot access this resource.',
      }),
    );
  }
  if (options.params) {
    for (const name of options.params) {
      decorators.push(
        ApiParam({
          name,
          type: String,
          description: `MongoDB identifier for ${name}.`,
        }),
      );
    }
  }
  const includesNotFound =
    options.notFound ??
    (authenticated &&
      options.params?.some((name) =>
        ['id', 'dayId', 'activityId', 'budgetId', 'transportId'].includes(name),
      )) ??
    false;
  if (includesNotFound) {
    decorators.push(
      ApiNotFoundResponse({
        type: ItineraryErrorResponseDto,
        description:
          'The itinerary or requested nested resource is not available.',
      }),
    );
  }
  if (options.conflict) {
    decorators.push(
      ApiConflictResponse({
        type: ItineraryErrorResponseDto,
        description: 'The operation conflicts with existing itinerary data.',
      }),
    );
  }
  if (options.serviceUnavailable) {
    decorators.push(
      ApiServiceUnavailableResponse({
        type: ItineraryErrorResponseDto,
        description: 'A required provider or conversion rate is unavailable.',
      }),
    );
  }
  return applyDecorators(...decorators);
}
