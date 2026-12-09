import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IBudget extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  name: string;
  fiscalYear: number;
  periodType: 'monthly' | 'quarterly' | 'yearly';
  month?: number;
  quarter?: number;
  category: string;
  department?: string;
  allocatedAmount: mongoose.Types.Decimal128;
  alertThresholdPercent: number;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
}

const budgetSchema = new Schema<IBudget>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    fiscalYear: { type: Number, required: true, index: true },
    periodType: { type: String, enum: ['monthly', 'quarterly', 'yearly'], required: true },
    month: { type: Number, min: 1, max: 12 },
    quarter: { type: Number, min: 1, max: 4 },
    category: { type: String, required: true, trim: true },
    department: { type: String, trim: true },
    allocatedAmount: { type: Schema.Types.Decimal128, required: true },
    alertThresholdPercent: { type: Number, default: 80, min: 1, max: 100 },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

budgetSchema.index({ organizationId: 1, fiscalYear: 1, periodType: 1, category: 1 });

export const Budget = mongoose.model<IBudget>('Budget', budgetSchema);
