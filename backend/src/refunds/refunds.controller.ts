import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { RefundsService } from './refunds.service';
import { CurrentUserId } from '../notifications/utils/current-user.decorator';

@ApiTags('Payments & Refunds')
@ApiHeader({
  name: 'x-user-id',
  required: false,
  description: 'TEMPORARY: a user _id to act as, until Member 1 login is ready',
})
@Controller('refunds')
export class RefundsController {
  constructor(private readonly refundsService: RefundsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'See one of my refunds and its status (PAY-03)' })
  @ApiParam({ name: 'id', description: 'Refund _id' })
  @ApiOkResponse({ description: 'Status is PENDING, REFUNDED or FAILED' })
  @ApiNotFoundResponse({ description: 'Not found or not yours' })
  findOne(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.refundsService.findOwned(userId, id);
  }
}
