import { Module } from '@nestjs/common';
import { MediaLookupModule } from './lookup/media-lookup.module';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { LocalStorageService, StorageService } from './storage/storage.service';

/**
 * Shared media upload module (GEN-08). Import it in any feature module and use:
 *   - @ImageUpload() on the controller method (from ./media.decorators)
 *   - MediaService.saveImages(files, ownerId?) / deleteImage(filename)
 *   - MediaLookupService.resolveOwned(ids, actor) for trusted image metadata
 *     (or import MediaLookupModule alone, which has no controllers)
 */
@Module({
  imports: [MediaLookupModule],
  controllers: [MediaController],
  providers: [MediaService, { provide: StorageService, useClass: LocalStorageService }],
  exports: [MediaService, MediaLookupModule],
})
export class MediaModule {}
