import { Module } from '@nestjs/common';
import { BlogModule } from '../blog/blog.module';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';

/**
 * Comments (BLG-05, BLG-07). The Comment and Post models come from BlogModule,
 * which registers them so post deletion can remove comments in one transaction.
 */
@Module({
  imports: [BlogModule],
  controllers: [CommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
