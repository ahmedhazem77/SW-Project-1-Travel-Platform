import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { TAG_MAX, TAG_MIN, TAG_PATTERN } from '../blog.constants';

/** Normalizes a :tag route param (trim, lowercase) and rejects invalid tags with 400. */
@Injectable()
export class TagParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const tag = decodeURIComponent(value ?? '').trim().toLowerCase();
    if (tag.length < TAG_MIN || tag.length > TAG_MAX || !TAG_PATTERN.test(tag)) {
      throw new BadRequestException(
        `Invalid tag "${value}": ${TAG_MIN}-${TAG_MAX} characters, a-z, 0-9 and single hyphens`,
      );
    }
    return tag;
  }
}
