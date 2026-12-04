import { ForbiddenException, Injectable } from '@nestjs/common';
import { Role } from '../enums/role.enum';
import { ModeratorAssignmentsService } from '../admin/moderator-assignments.service';
import { UserDocument } from '../users/user.schema';
import { AuthUser } from './auth.types';

@Injectable()
export class IdentityService {
  constructor(
    private readonly assignmentsService: ModeratorAssignmentsService,
  ) {}

  async buildAuthUser(
    user: UserDocument,
    sessionId: string,
  ): Promise<AuthUser> {
    const authUser: AuthUser = {
      userId: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      sessionId,
      mustChangePassword: user.mustChangePassword,
      emailVerified: user.emailVerified !== false,
    };

    if (
      user.role === Role.HOTEL_MODERATOR ||
      user.role === Role.AIRLINE_MODERATOR
    ) {
      const assignment = await this.assignmentsService.findActiveByUserId(
        user.id,
      );
      if (!assignment) {
        throw new ForbiddenException(
          'Moderator has no active provider assignment',
        );
      }
      authUser.providerType = assignment.providerType;
      authUser.providerId = assignment.providerId.toString();
    }

    return authUser;
  }
}
