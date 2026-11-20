import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ModeratorAssignment,
  ModeratorAssignmentSchema,
} from './schemas/moderator-assignment.schema';
import { ModeratorAssignmentsService } from './moderator-assignments.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ModeratorAssignment.name, schema: ModeratorAssignmentSchema },
    ]),
  ],
  providers: [ModeratorAssignmentsService],
  exports: [ModeratorAssignmentsService],
})
export class ModeratorAssignmentsModule {}
