import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ModeratorAssignment,
  ModeratorAssignmentDocument,
} from './schemas/moderator-assignment.schema';
import { ProviderType } from '../enums/provider-type.enum';

@Injectable()
export class ModeratorAssignmentsService {
  constructor(
    @InjectModel(ModeratorAssignment.name)
    private model: Model<ModeratorAssignmentDocument>,
  ) {}

  create(userId: string, providerType: ProviderType, providerId: string) {
    return this.model.create({
      userId: new Types.ObjectId(userId),
      providerType,
      providerId: new Types.ObjectId(providerId),
    });
  }

  async removeForUser(userId: string) {
    await this.model.deleteMany({ userId: new Types.ObjectId(userId) }).exec();
  }

  findActiveByUserId(userId: string) {
    return this.model
      .findOne({ userId: new Types.ObjectId(userId), active: true })
      .exec();
  }

  findActiveByProvider(providerType: ProviderType, providerId: string) {
    return this.model
      .find({
        providerType,
        providerId: new Types.ObjectId(providerId),
        active: true,
      })
      .exec();
  }

  async isAssigned(
    userId: string,
    providerType: ProviderType,
    providerId: string,
  ) {
    const found = await this.model
      .exists({
        userId: new Types.ObjectId(userId),
        providerType,
        providerId: new Types.ObjectId(providerId),
        active: true,
      })
      .exec();
    return !!found;
  }
}
