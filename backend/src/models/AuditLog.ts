import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IAuditLog extends Document<mongoose.Types.ObjectId> {
  organizationId?: mongoose.Types.ObjectId | null;
  userId?: mongoose.Types.ObjectId | null;
  userEmail?: string;
  userRole?: string;
  action: string;
  module: string;
  recordId?: string;
  recordRef?: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: {
    ip?: string;
    userAgent?: string;
    method?: string;
    path?: string;
  };
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    userEmail: { type: String, trim: true },
    userRole: { type: String, trim: true },
    action: { type: String, required: true, index: true },
    module: { type: String, required: true, index: true },
    recordId: { type: String, index: true },
    recordRef: { type: String },
    previousValues: { type: Schema.Types.Mixed, default: null },
    newValues: { type: Schema.Types.Mixed, default: null },
    metadata: {
      ip: String,
      userAgent: String,
      method: String,
      path: String,
    },
  },
  {
    ...defaultSchemaOptions,
    timestamps: { createdAt: true, updatedAt: false },
  } as never
);

auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ module: 1, action: 1, createdAt: -1 });

// Enforce immutability: audit logs cannot be modified or deleted via Mongoose
const blockMutation = function (next: (err?: Error) => void) {
  next(new Error('Audit logs are immutable and cannot be modified or deleted'));
};

auditLogSchema.pre('updateOne', blockMutation);
auditLogSchema.pre('updateMany', blockMutation);
auditLogSchema.pre('findOneAndUpdate', blockMutation);
auditLogSchema.pre('deleteOne', blockMutation);
auditLogSchema.pre('deleteMany', blockMutation);
auditLogSchema.pre('findOneAndDelete', blockMutation);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
