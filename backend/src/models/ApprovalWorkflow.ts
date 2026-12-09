import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IWorkflowStage {
  order: number;
  name: string;
  requiredRoleSlug: string;
  escalationHours: number;
  escalateToRoleSlug?: string;
}

export interface IApprovalWorkflow extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  name: string;
  entityType: 'expense' | 'payroll' | 'invoice' | 'payment';
  minAmount: mongoose.Types.Decimal128;
  maxAmount?: mongoose.Types.Decimal128 | null;
  stages: IWorkflowStage[];
  isActive: boolean;
  createdBy?: mongoose.Types.ObjectId;
}

const approvalWorkflowSchema = new Schema<IApprovalWorkflow>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    entityType: {
      type: String,
      enum: ['expense', 'payroll', 'invoice', 'payment'],
      required: true,
      index: true,
    },
    minAmount: {
      type: Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.00'),
    },
    maxAmount: { type: Schema.Types.Decimal128, default: null },
    stages: [
      {
        order: { type: Number, required: true },
        name: { type: String, required: true },
        requiredRoleSlug: { type: String, required: true, lowercase: true },
        escalationHours: { type: Number, default: 48 },
        escalateToRoleSlug: { type: String, lowercase: true },
      },
    ],
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

export const ApprovalWorkflow = mongoose.model<IApprovalWorkflow>(
  'ApprovalWorkflow',
  approvalWorkflowSchema
);

export interface IApprovalHistoryEntry {
  stageOrder: number;
  stageName: string;
  action: 'submitted' | 'approved' | 'rejected' | 'escalated' | 'cancelled';
  actorId: mongoose.Types.ObjectId;
  actorName: string;
  comment?: string;
  timestamp: Date;
}

export interface IApprovalRequest extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  workflowId: mongoose.Types.ObjectId;
  entityType: 'expense' | 'payroll' | 'invoice' | 'payment';
  entityId: mongoose.Types.ObjectId;
  entityNumber: string;
  amount: mongoose.Types.Decimal128;
  currentStageIndex: number;
  stages: IWorkflowStage[];
  status: 'Pending' | 'Approved' | 'Rejected' | 'Escalated' | 'Cancelled';
  history: IApprovalHistoryEntry[];
  requestedBy: mongoose.Types.ObjectId;
  dueAt?: Date;
}

const approvalRequestSchema = new Schema<IApprovalRequest>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    workflowId: { type: Schema.Types.ObjectId, ref: 'ApprovalWorkflow', required: true },
    entityType: {
      type: String,
      enum: ['expense', 'payroll', 'invoice', 'payment'],
      required: true,
      index: true,
    },
    entityId: { type: Schema.Types.ObjectId, required: true, index: true },
    entityNumber: { type: String, required: true },
    amount: { type: Schema.Types.Decimal128, required: true },
    currentStageIndex: { type: Number, default: 0 },
    stages: [
      {
        order: Number,
        name: String,
        requiredRoleSlug: String,
        escalationHours: Number,
        escalateToRoleSlug: String,
      },
    ],
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Escalated', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    history: [
      {
        stageOrder: Number,
        stageName: String,
        action: {
          type: String,
          enum: ['submitted', 'approved', 'rejected', 'escalated', 'cancelled'],
        },
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        actorName: String,
        comment: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueAt: { type: Date },
  },
  defaultSchemaOptions as never
);

approvalRequestSchema.index({ organizationId: 1, status: 1, entityType: 1 });

export const ApprovalRequest = mongoose.model<IApprovalRequest>(
  'ApprovalRequest',
  approvalRequestSchema
);
