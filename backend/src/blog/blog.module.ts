import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Comment, CommentSchema } from '../comments/schemas/comment.schema';
import { UserDirectoryService } from '../common/user-directory';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { MediaModule } from '../media/media.module';
import { ReportModelModule } from '../reports/report-model.module';
import { AuthorsController } from './authors.controller';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { Like, LikeSchema } from './schemas/like.schema';
import { Post, PostSchema } from './schemas/post.schema';
import { TagsController } from './tags.controller';

/**
 * BlogModule registers the Post, Like AND Comment models. Comment's schema file
 * lives in comments/, but registering it here lets post deletion remove comments
 * in the same transaction, and keeps the dependency one-way:
 * CommentsModule -> BlogModule (never the reverse).
 * ReportModelModule gives post/comment deletion access to the Report model.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Like.name, schema: LikeSchema },
      { name: Comment.name, schema: CommentSchema },
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
    ReportModelModule,
    MediaModule,
  ],
  controllers: [PostsController, TagsController, AuthorsController, LikesController],
  providers: [PostsService, LikesService, UserDirectoryService],
  // Models + services for CommentsModule (Phase 3) and reports/moderation (Phase 4).
  exports: [MongooseModule, ReportModelModule, PostsService, LikesService, UserDirectoryService],
})
export class BlogModule {}
