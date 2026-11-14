import { Module } from '@nestjs/common';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { LocalStorageService, StorageService } from './storage/storage.service';

/**
 * Shared media upload module (GEN-08). Import it in any feature module and use:
 *   - @ImageUpload() on the controller method (from ./media.decorators)
 *   - MediaService.saveImages(files) / deleteImage(filename)
 */
@Module({
  controllers: [MediaController],
  providers: [MediaService, { provide: StorageService, useClass: LocalStorageService }],
  exports: [MediaService],
})
export class MediaModule {}
