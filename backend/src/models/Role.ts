import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type RoleWorkspaceScope = 'platform' | 'company' | 'personal' | 'all';

export interface IRole extends Document<mongoose.Types.ObjectId> {
  name: string;
  slug: string;
  organizationId: mongoose.Types.ObjectId | null;
  workspaceScope: RoleWorkspaceScope;
  isSystem: boolean;
  inheritsFrom?: mongoose.Types.ObjectId | null;
  permissions: string[]; // permission keys e.g., ["expenses:read", "expenses:approve"]
  description?: string;
  isActive: boolean;
}

const roleSchema = new Schema<IRole>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    workspaceScope: {
      type: String,
      enum: ['platform', 'company', 'personal', 'all'],
      default: 'company',
      index: true,
    },
    isSystem: { type: Boolean, default: false },
    inheritsFrom: { type: Schema.Types.ObjectId, ref: 'Role', default: null },
    permissions: [{ type: String, lowercase: true, trim: true }],
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  defaultSchemaOptions as never
);

roleSchema.index({ slug: 1, organizationId: 1 }, { unique: true });

export const Role = mongoose.model<IRole>('Role', roleSchema);
