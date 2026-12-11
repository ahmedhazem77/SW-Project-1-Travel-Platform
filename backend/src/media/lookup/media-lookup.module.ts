import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaAsset, MediaAssetSchema } from '../schemas/media-asset.schema';
import { MediaLookupService } from './media-lookup.service';

/**
 * Trusted image lookup for other modules (no controllers). Imports only the
 * MediaAsset model, so importing it can't create a cycle with any feature module.
 * Also exports the MediaAsset model for MediaModule.
 */
@Module({
  imports: [MongooseModule.forFeature([{ name: MediaAsset.name, schema: MediaAssetSchema }])],
  providers: [MediaLookupService],
  exports: [MediaLookupService, MongooseModule],
})
export class MediaLookupModule {}
