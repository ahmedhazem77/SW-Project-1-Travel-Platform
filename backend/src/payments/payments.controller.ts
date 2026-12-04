import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import {
  CreatePaymentDto,
  PaymentViewDto,
  RetryPaymentDto,
  WebhookReceivedDto,
} from './dto/payment.dto';
import { CurrentUserId } from '../notifications/utils/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { VerifiedUserGuard } from '../auth/guards/verified-user.guard';
import { ACCESS_COOKIE } from '../auth/cookie.util';

@ApiTags('Payments & Refunds')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiUnauthorizedResponse({ description: 'Not logged in' })
  @ApiForbiddenResponse({ description: 'Email not verified' })
  @ApiOperation({
    summary: 'Pay for a pending flight/hotel booking with Stripe (PAY-01)',
  })
  @ApiCreatedResponse({
    type: PaymentViewDto,
    description: 'Payment sent to Stripe (status PENDING until verified)',
  })
  @ApiResponse({ status: 402, description: 'Card declined - you can retry' })
  @ApiBadRequestResponse({
    description: 'Invalid data, or policies not accepted (PAY-02)',
  })
  @ApiConflictResponse({
    description: 'Hold expired, not pending, or already paid',
  })
  create(@CurrentUserId() userId: string, @Body() dto: CreatePaymentDto) {
    return this.paymentsService.create(userId, dto);
  }

  // Must be above ':id' routes. Stripe calls it, not users.
  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Stripe webhook - called by Stripe only (signature is checked) (PAY-01)',
  })
  @ApiOkResponse({ type: WebhookReceivedDto })
  @ApiBadRequestResponse({ description: 'Missing or invalid Stripe signature' })
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.paymentsService.handleWebhook(req.rawBody, signature);
  }

  @Post(':id/retry')
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard, VerifiedUserGuard)
  @ApiUnauthorizedResponse({ description: 'Not logged in' })
  @ApiForbiddenResponse({ description: 'Email not verified' })
  @ApiOperation({
    summary: 'Retry a FAILED payment before the hold expires (PAY-01)',
  })
  @ApiParam({ name: 'id', description: 'Payment _id' })
  @ApiOkResponse({ type: PaymentViewDto, description: 'Payment after the retry' })
  @ApiResponse({ status: 402, description: 'Card declined again' })
  @ApiConflictResponse({ description: 'Not FAILED, or the hold expired' })
  retry(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body() dto: RetryPaymentDto,
  ) {
    return this.paymentsService.retry(userId, id, dto);
  }

  @Get(':id')
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard)
  @ApiUnauthorizedResponse({ description: 'Not logged in' })
  @ApiOperation({ summary: 'See one of my payments and its status (PAY-01)' })
  @ApiParam({ name: 'id', description: 'Payment _id' })
  @ApiOkResponse({
    type: PaymentViewDto,
    description: 'Status is PENDING, SUCCEEDED, FAILED or CANCELLED',
  })
  @ApiNotFoundResponse({ description: 'Not found or not yours' })
  findOne(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.paymentsService.findOne(userId, id);
  }
}
