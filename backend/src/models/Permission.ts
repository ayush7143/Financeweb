import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export const PERMISSION_ACTIONS = [
  'create',
  'read',
  'update',
  'delete',
  'approve',
  'reject',
  'export',
  'manage',
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];
export type PermissionScope = 'global' | 'organization' | 'department' | 'own';
export type PermissionWorkspaceScope = 'platform' | 'company' | 'personal' | 'all';

export interface IPermission extends Document<mongoose.Types.ObjectId> {
  key: string; // e.g., "expenses:approve"
  module: string;
  page?: string;
  action: PermissionAction;
  scope: PermissionScope;
  workspaceScope: PermissionWorkspaceScope;
  description: string;
}

const permissionSchema = new Schema<IPermission>(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    module: { type: String, required: true, lowercase: true, trim: true, index: true },
    page: { type: String, trim: true },
    action: { type: String, enum: PERMISSION_ACTIONS, required: true },
    scope: {
      type: String,
      enum: ['global', 'organization', 'department', 'own'],
      default: 'organization',
    },
    workspaceScope: {
      type: String,
      enum: ['platform', 'company', 'personal', 'all'],
      default: 'company',
      index: true,
    },
    description: { type: String, required: true },
  },
  defaultSchemaOptions as never
);

export const Permission = mongoose.model<IPermission>('Permission', permissionSchema);
