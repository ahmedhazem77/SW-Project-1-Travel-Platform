import * as dns from 'node:dns';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

const ACCESS_COOKIE = 'access_token';

async function bootstrap() {
  // Optional per-machine DNS override for MongoDB Atlas. Set DNS_SERVERS in
  // your local .env only if your network needs it, e.g. DNS_SERVERS=8.8.8.8,1.1.1.1
  if (process.env.DNS_SERVERS) {
    dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()));
  }

  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use(cookieParser());

  // Prefix all application endpoints with /api
  app.setGlobalPrefix('api');

  // Validate every request body against its DTO
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Frontend origin(s), for cookies across origins (Milestone 2)
  if (process.env.FRONTEND_URL) {
    app.enableCors({
      origin: process.env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true,
    });
  }

  // Swagger documentation
  const config = new DocumentBuilder()
    .setTitle('SW Project 1 - Travel Planning Platform')
    .setDescription('REST API for the Travel Planning and Booking Platform')
    .setVersion('1.0')
    .addCookieAuth(ACCESS_COOKIE, undefined, ACCESS_COOKIE)
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();