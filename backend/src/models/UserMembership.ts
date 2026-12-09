import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IUserMembership extends Document<mongoose.Types.ObjectId> {
  userId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  roleIds: mongoose.Types.ObjectId[];
  directPermissions: string[];
  deniedPermissions: string[];
  department?: string;
  isDefault: boolean;
  status: 'active' | 'suspended';
  assignedBy?: mongoose.Types.ObjectId;
}

const userMembershipSchema = new Schema<IUserMembership>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    roleIds: [{ type: Schema.Types.ObjectId, ref: 'Role', required: true }],
    directPermissions: [{ type: String, lowercase: true, trim: true }],
    deniedPermissions: [{ type: String, lowercase: true, trim: true }],
    department: { type: String, trim: true },
    isDefault: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

userMembershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

export const UserMembership = mongoose.model<IUserMembership>(
  'UserMembership',
  userMembershipSchema
);
