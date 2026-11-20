import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ProviderType } from '../../enums/provider-type.enum';

export type ModeratorAssignmentDocument = HydratedDocument<ModeratorAssignment>;

@Schema({ timestamps: { createdAt: 'assignedAt', updatedAt: true } })
export class ModeratorAssignment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ProviderType), required: true })
  providerType: ProviderType;

  @Prop({ type: Types.ObjectId, required: true })
  providerId: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  active: boolean;
}

export const ModeratorAssignmentSchema =
  SchemaFactory.createForClass(ModeratorAssignment);
ModeratorAssignmentSchema.index({ providerType: 1, providerId: 1 });
