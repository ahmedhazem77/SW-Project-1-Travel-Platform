import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../users/users.module';
import { UsersController } from '../users/users.controller';
import {
  ModeratorAssignment,
  ModeratorAssignmentSchema,
} from '../admin/schemas/moderator-assignment.schema';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { IdentityService } from './identity.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Session, SessionSchema } from './schemas/session.schema';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: ModeratorAssignment.name, schema: ModeratorAssignmentSchema },
    ]),
    // Factory runs at startup, after .env has been loaded
    JwtModule.registerAsync({
      useFactory: () => {
        if (!process.env.JWT_SECRET) {
          throw new Error('JWT_SECRET is not set in .env');
        }
        return { secret: process.env.JWT_SECRET };
      },
    }),
  ],
  // UsersController lives in the users folder but is registered here, because it
  // needs the auth guard (registering it in UsersModule would create a circular import)
  controllers: [AuthController, UsersController],
  providers: [AuthService, JwtAuthGuard, RolesGuard, IdentityService],
  exports: [JwtModule, UsersModule, Session, ModeratorAssignment, IdentityService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}