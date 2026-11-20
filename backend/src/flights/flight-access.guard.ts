import {
  applyDecorators,
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrors } from './flight-http';
import { FlightDependencies } from './flight-dependencies';
import type { FlightActor, FlightRole } from './flight-dependencies';

const actorKey = Symbol('flightActor');
const ROLES_KEY = 'flight_roles';
type FlightRequest = Request & { [actorKey]: FlightActor };

@Injectable()
export class FlightAccessGuard implements CanActivate {
  constructor(
    private readonly dependencies: FlightDependencies,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<FlightRequest>();
    const actor = await this.dependencies.authenticate(context);
    const roles = this.reflector.getAllAndOverride<FlightRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (roles?.length && !roles.includes(actor.role)) {
      throw new ForbiddenException('You are not allowed to do this');
    }
    req[actorKey] = actor;
    return true;
  }
}

export const CurrentFlightActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): FlightActor =>
    context.switchToHttp().getRequest<FlightRequest>()[actorKey],
);

// Signed-in only, optionally limited to some roles.
export function Protected(...roles: FlightRole[]) {
  return applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    UseGuards(FlightAccessGuard),
    ApiBearerAuth(),
    ApiErrors(401, 403, 503),
  );
}
