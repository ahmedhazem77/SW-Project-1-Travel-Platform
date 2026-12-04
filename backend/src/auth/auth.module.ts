import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { SessionsModule } from './sessions.module';
import { ModeratorAssignmentsModule } from '../admin/moderator-assignments.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { IdentityService } from './identity.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';

@Global()
@Module({
  imports: [
    UsersModule,
    SessionsModule,
    ModeratorAssignmentsModule,
    NotificationsModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, IdentityService, JwtAuthGuard, RolesGuard],
  exports: [
    JwtModule,
    UsersModule,
    SessionsModule,
    ModeratorAssignmentsModule,
    JwtAuthGuard,
    RolesGuard,
    IdentityService,
  ],
})
export class AuthModule {}
