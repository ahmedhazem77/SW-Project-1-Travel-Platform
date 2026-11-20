/**
 * npm run seed:reference
 *
 * Standalone Nest application context (no HTTP server) that loads the official
 * reference CSVs into MongoDB. Same .env as the app: MONGODB_URI, and
 * REFERENCE_DATA_DIR (default: data/reference, relative to backend/).
 * Safe to run any number of times: rows are upserted by their natural key.
 * Exit code 1 if a file can't be used or the database fails; skipped rows are
 * reported but don't fail the run.
 */
import * as dns from 'node:dns';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { resolve } from 'node:path';
import { ReferenceSeedModule } from './reference-seed.module';
import { ReferenceSeedService } from './reference-seed.service';
import { report } from './seed-report';

// Same local DNS workaround as main.ts: some networks can't resolve the
// mongodb+srv (SRV) records of MongoDB Atlas.
dns.setServers(['8.8.8.8', '1.1.1.1']);

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        serverSelectionTimeoutMS: 5000,
      }),
    }),
    ReferenceSeedModule,
  ],
})
class SeedAppModule {}

async function main(): Promise<void> {
  const log = new Logger('SeedReference');
  const app = await NestFactory.createApplicationContext(SeedAppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const dir = resolve(app.get(ConfigService).get<string>('REFERENCE_DATA_DIR') || 'data/reference');
    log.log(`Reading reference CSVs from ${dir}`);
    report(await app.get(ReferenceSeedService).seedAll(dir), log);
  } finally {
    await app.close();
  }
}

main().catch((err: Error) => {
  new Logger('SeedReference').error(err.message);
  process.exitCode = 1;
});
