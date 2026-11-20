import { Injectable } from '@nestjs/common';
import { MediaLookupService } from '../../media/lookup/media-lookup.service';
import type { Actor, MediaPort } from '../hotel-dependencies';

@Injectable()
export class MediaAdapter implements MediaPort {
  constructor(private readonly lookup: MediaLookupService) {}
  resolvePhotos(ids: readonly string[], actor: Actor) {
    return this.lookup.resolveOwned(ids, actor);
  }
}
