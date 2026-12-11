import * as dns from 'node:dns';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { UsersService } from '../../users/users.service';
import { Role } from '../../enums/role.enum';

dns.setServers(['8.8.8.8', '1.1.1.1']);

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const users = app.get(UsersService);

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set');
  }

  if (await users.findByEmail(email)) {
    console.log('Admin already exists, nothing to do.');
  } else {
    await users.create({
      name: process.env.ADMIN_NAME ?? 'Administrator',
      email,
      password,
      role: Role.ADMIN,
    });
    console.log(`Admin created: ${email}`);
  }
  await app.close();
}

void bootstrap();