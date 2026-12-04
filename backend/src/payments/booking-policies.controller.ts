import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PaymentsService } from './payments.service';
import { BookingParamsDto } from './dto/payment.dto';
import { CurrentUserId } from '../notifications/utils/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { VerifiedUserGuard } from '../auth/guards/verified-user.guard';
import { ACCESS_COOKIE } from '../auth/cookie.util';

// PAY-02: show the provider's policies and accept them before paying
@ApiTags('Payments & Refunds')
@ApiCookieAuth(ACCESS_COOKIE)
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ description: 'Not logged in' })
@ApiParam({ name: 'type', enum: ['flight', 'hotel'] })
@ApiParam({ name: 'id', description: 'Booking _id' })
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
@Controller('bookings')
export class BookingPoliciesController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get(':type/:id/policies')
  @ApiOperation({
    summary: 'See the policies of my booking before paying (PAY-02)',
    description:
      'Airline: cancellation + baggage policies. Hotel: cancellation policy + check-in/check-out times.',
  })
  @ApiOkResponse({ description: 'The policies saved on the booking' })
  @ApiNotFoundResponse({ description: 'Not found or not yours' })
  getPolicies(
    @CurrentUserId() userId: string,
    @Param() params: BookingParamsDto,
  ) {
    return this.paymentsService.getPolicies(userId, params.type, params.id);
  }

  @Post(':type/:id/accept-policies')
  @HttpCode(200)
  @UseGuards(VerifiedUserGuard)
  @ApiForbiddenResponse({ description: 'Email not verified' })
  @ApiOperation({
    summary: 'Accept the policies (stored with a timestamp) (PAY-02)',
  })
  @ApiOkResponse({ description: 'Accepted - payment is now allowed' })
  @ApiConflictResponse({ description: 'Booking is no longer pending' })
  accept(@CurrentUserId() userId: string, @Param() params: BookingParamsDto) {
    return this.paymentsService.acceptPolicies(userId, params.type, params.id);
  }
}
