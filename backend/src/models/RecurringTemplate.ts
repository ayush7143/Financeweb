import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IRecurringTemplate extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  name: string;
  templateType: 'expense' | 'invoice';
  frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextRunDate: Date;
  lastRunAt?: Date | null;
  lastRunKey?: string | null;
  isActive: boolean;
  payload: Record<string, unknown>;
  createdBy: mongoose.Types.ObjectId;
}

const recurringTemplateSchema = new Schema<IRecurringTemplate>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    templateType: { type: String, enum: ['expense', 'invoice'], required: true, index: true },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'],
      required: true,
    },
    nextRunDate: { type: Date, required: true, index: true },
    lastRunAt: { type: Date, default: null },
    lastRunKey: { type: String, default: null },
    isActive: { type: Boolean, default: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

recurringTemplateSchema.index({ organizationId: 1, isActive: 1, nextRunDate: 1 });

export const RecurringTemplate = mongoose.model<IRecurringTemplate>(
  'RecurringTemplate',
  recurringTemplateSchema
);
