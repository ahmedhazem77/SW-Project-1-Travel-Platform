import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module';
import { UsersService } from '../../users/users.service';
import { PASSWORD_MESSAGE, PASSWORD_REGEX } from '../../auth/auth.constants';
import { Role } from '../../enums/role.enum';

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
  if (!PASSWORD_REGEX.test(password)) {
    throw new Error(`ADMIN_PASSWORD invalid: ${PASSWORD_MESSAGE}`);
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
