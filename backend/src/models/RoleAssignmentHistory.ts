import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type RoleHistoryAction =
  | 'assigned'
  | 'revoked'
  | 'role_created'
  | 'role_updated'
  | 'role_deleted'
  | 'role_duplicated'
  | 'permission_granted'
  | 'permission_revoked'
  | 'permission_matrix_modified'
  | 'user_activated'
  | 'user_deactivated'
  | 'admin_access_changed';

export interface IRoleAssignmentHistory extends Document<mongoose.Types.ObjectId> {
  organizationId?: mongoose.Types.ObjectId | null;
  targetUserId?: mongoose.Types.ObjectId;
  targetUserName?: string;
  targetUserEmail?: string;
  roleId?: mongoose.Types.ObjectId;
  roleName?: string;
  action: RoleHistoryAction;
  module: string;
  previousRoles: string[];
  newRoles: string[];
  previousPermissions: string[];
  newPermissions: string[];
  changedBy: mongoose.Types.ObjectId;
  actingUserName?: string;
  actingUserEmail?: string;
  actingUserRole?: string;
  ipAddress?: string;
  userAgent?: string;
  reason?: string;
  createdAt: Date;
}

const roleAssignmentHistorySchema = new Schema<IRoleAssignmentHistory>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    targetUserName: { type: String, trim: true },
    targetUserEmail: { type: String, trim: true, lowercase: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', index: true },
    roleName: { type: String, trim: true },
    action: {
      type: String,
      enum: [
        'assigned',
        'revoked',
        'role_created',
        'role_updated',
        'role_deleted',
        'role_duplicated',
        'permission_granted',
        'permission_revoked',
        'permission_matrix_modified',
        'user_activated',
        'user_deactivated',
        'admin_access_changed',
      ],
      required: true,
      index: true,
    },
    module: { type: String, default: 'roles', trim: true, index: true },
    previousRoles: [{ type: String }],
    newRoles: [{ type: String }],
    previousPermissions: [{ type: String }],
    newPermissions: [{ type: String }],
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actingUserName: { type: String, trim: true },
    actingUserEmail: { type: String, trim: true, lowercase: true },
    actingUserRole: { type: String, trim: true },
    ipAddress: { type: String },
    userAgent: { type: String },
    reason: { type: String, trim: true },
  },
  {
    ...defaultSchemaOptions,
    timestamps: { createdAt: true, updatedAt: false },
  } as never
);

roleAssignmentHistorySchema.index({ organizationId: 1, createdAt: -1 });
roleAssignmentHistorySchema.index({ targetUserId: 1, createdAt: -1 });
roleAssignmentHistorySchema.index({ changedBy: 1, createdAt: -1 });
roleAssignmentHistorySchema.index({ action: 1, createdAt: -1 });

const blockHistoryMutation = function (next: (err?: Error) => void) {
  next(new Error('Role assignment history records are immutable and cannot be modified or deleted'));
};

roleAssignmentHistorySchema.pre('updateOne', blockHistoryMutation);
roleAssignmentHistorySchema.pre('updateMany', blockHistoryMutation);
roleAssignmentHistorySchema.pre('findOneAndUpdate', blockHistoryMutation);
roleAssignmentHistorySchema.pre('deleteOne', blockHistoryMutation);
roleAssignmentHistorySchema.pre('deleteMany', blockHistoryMutation);
roleAssignmentHistorySchema.pre('findOneAndDelete', blockHistoryMutation);

export const RoleAssignmentHistory = mongoose.model<IRoleAssignmentHistory>(
  'RoleAssignmentHistory',
  roleAssignmentHistorySchema
);
