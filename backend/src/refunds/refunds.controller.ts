import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RefundViewDto } from './dto/refund-response.dto';
import { RefundsService } from './refunds.service';
import { CurrentUserId } from '../notifications/utils/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ACCESS_COOKIE } from '../auth/cookie.util';

@ApiTags('Payments & Refunds')
@ApiCookieAuth(ACCESS_COOKIE)
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ description: 'Not logged in' })
@Controller('refunds')
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'See one of my refunds and its status (PAY-03)' })
  @ApiParam({ name: 'id', description: 'Refund _id' })
  @ApiOkResponse({ type: RefundViewDto, description: 'Status is PENDING, REFUNDED or FAILED' })
  @ApiNotFoundResponse({ description: 'Not found or not yours' })
  findOne(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.refundsService.findOwned(userId, id);
  }
}
