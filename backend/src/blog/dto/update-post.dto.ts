import { PartialType } from '@nestjs/swagger';
import { CreatePostDto } from './create-post.dto';

/**
 * All fields optional. Sending `tags` replaces the whole tag list.
 * Sending `status: "draft"` unpublishes; `publishedAt` keeps the first publish time.
 */
export class UpdatePostDto extends PartialType(CreatePostDto) {}
