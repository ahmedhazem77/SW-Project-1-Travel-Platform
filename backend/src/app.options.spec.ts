import { Body, Controller, Post, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { APP_OPTIONS } from './app.options';

@Controller('hook')
class EchoController {
  @Post()
  echo(@Req() req: { rawBody?: Buffer }, @Body() _body: unknown) {
    return { raw: req.rawBody?.toString('utf8') ?? null };
  }
}

describe('bootstrap options (Stripe webhook needs the raw body)', () => {
  it('keeps req.rawBody when the app is created with APP_OPTIONS', async () => {
    const { Module } = await import('@nestjs/common');
    @Module({ controllers: [EchoController] })
    class TestModule {}
    const app = await NestFactory.create(TestModule, { ...APP_OPTIONS, logger: false });
    await app.init();
    const payload = '{"id":"evt_1",  "x":1}';
    const res = await request(app.getHttpServer())
      .post('/hook')
      .set('Content-Type', 'application/json')
      .send(payload);
    await app.close();
    expect(res.body.raw).toBe(payload);
  });
});
