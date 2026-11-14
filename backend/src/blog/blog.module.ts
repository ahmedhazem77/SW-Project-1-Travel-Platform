import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserDirectoryService } from '../common/user-directory';
import { MediaModule } from '../media/media.module';
import { AuthorsController } from './authors.controller';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { Like, LikeSchema } from './schemas/like.schema';
import { Post, PostSchema } from './schemas/post.schema';
import { TagsController } from './tags.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Like.name, schema: LikeSchema },
    ]),
    MediaModule,
  ],
  controllers: [PostsController, TagsController, AuthorsController, LikesController],
  providers: [PostsService, LikesService, UserDirectoryService],
  // Models + services for CommentsModule (Phase 3) and reports/moderation (Phase 4).
  exports: [MongooseModule, PostsService, LikesService, UserDirectoryService],
})
export class BlogModule {}
