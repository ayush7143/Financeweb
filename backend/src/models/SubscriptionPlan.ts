import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type PlanWorkspaceType = 'individual' | 'business';

export interface ISubscriptionPlan extends Document<mongoose.Types.ObjectId> {
  code: string;
  name: string;
  workspaceType: PlanWorkspaceType;
  description?: string;
  features: string[];
  enabledModules: string[];
  limits: {
    maxUsers: number;
    maxEmployees: number;
    maxMonthlyTransactions: number | null;
    storageQuotaMb: number;
  };
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  metadata?: Record<string, unknown>;
}

const subscriptionPlanSchema = new Schema<ISubscriptionPlan>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    workspaceType: {
      type: String,
      enum: ['individual', 'business'],
      required: true,
      index: true,
    },
    description: { type: String, trim: true },
    features: [{ type: String, trim: true }],
    enabledModules: [{ type: String, lowercase: true, trim: true }],
    limits: {
      maxUsers: { type: Number, min: 1, default: 1 },
      maxEmployees: { type: Number, min: 0, default: 0 },
      maxMonthlyTransactions: { type: Number, min: 1, default: null },
      storageQuotaMb: { type: Number, min: 10, default: 512 },
    },
    rbacFeatures: {
      customRoles: { type: Boolean, default: false },
      auditLogs: { type: Boolean, default: false },
      multiStageApprovals: { type: Boolean, default: false },
      advancedReporting: { type: Boolean, default: false },
    },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    sortOrder: { type: Number, default: 0 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  defaultSchemaOptions as never
);

subscriptionPlanSchema.index({ workspaceType: 1, isActive: 1, sortOrder: 1 });

export const SubscriptionPlan = mongoose.model<ISubscriptionPlan>(
  'SubscriptionPlan',
  subscriptionPlanSchema
);
