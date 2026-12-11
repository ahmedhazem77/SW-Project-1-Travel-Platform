import {
  Injectable,
  NotFoundException,
  createParamDecorator,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { HotelDependencies } from './hotel-dependencies';
import type { Actor } from './hotel-dependencies';
import type { Types } from 'mongoose';
import type { Request } from 'express';
const authenticatedActor = Symbol('authenticatedHotelActor');
type HotelRequest = Request & { [authenticatedActor]: Actor };
@Injectable()
export class HotelAccessGuard implements CanActivate {
  constructor(private readonly dependencies: HotelDependencies) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<HotelRequest>();
    req[authenticatedActor] = await this.dependencies.authenticate(req, context);
    return true;
  }
}
export const CurrentHotelActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<HotelRequest>()[authenticatedActor],
);
export function requireOwnerOrAdmin(
  actor: Actor,
  ownerId: Types.ObjectId,
): void {
  if (actor.role !== 'admin' && !actor.userId.equals(ownerId))
    throw new NotFoundException('Reservation not found');
}
