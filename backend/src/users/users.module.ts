import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './user.schema';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { AccountIntegrationsService } from './account-integrations.service';
import { SessionsModule } from '../auth/sessions.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    SessionsModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, AccountIntegrationsService],
  exports: [UsersService],
})
export class UsersModule {}
