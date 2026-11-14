import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserDirectoryService } from '../common/user-directory';
import { MediaModule } from '../media/media.module';
import { AuthorsController } from './authors.controller';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { Post, PostSchema } from './schemas/post.schema';
import { TagsController } from './tags.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: Post.name, schema: PostSchema }]), MediaModule],
  controllers: [PostsController, TagsController, AuthorsController],
  providers: [PostsService, UserDirectoryService],
  // Exported for Phase 3 (comments/likes) and Phase 4 (reports/moderation).
  exports: [PostsService, MongooseModule],
})
export class BlogModule {}
