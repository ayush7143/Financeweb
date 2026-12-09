import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IIncome extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  incomeNumber: string;
  date: Date;
  source: string;
  category: string;
  customerName?: string;
  invoiceId?: mongoose.Types.ObjectId | null;
  currency: string;
  exchangeRate: mongoose.Types.Decimal128;
  originalAmount: mongoose.Types.Decimal128;
  gstAmount: mongoose.Types.Decimal128;
  totalAmount: mongoose.Types.Decimal128;
  baseCurrencyAmount: mongoose.Types.Decimal128;
  paymentMethod: string;
  referenceNumber?: string;
  status: 'Received' | 'Pending' | 'Cancelled';
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
}

const decZero = () => mongoose.Types.Decimal128.fromString('0.00');

const incomeSchema = new Schema<IIncome>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    incomeNumber: { type: String, required: true, trim: true },
    date: { type: Date, required: true, index: true },
    source: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, index: true },
    customerName: { type: String, trim: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    currency: { type: String, default: 'INR', uppercase: true },
    exchangeRate: { type: Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('1.000000') },
    originalAmount: { type: Schema.Types.Decimal128, required: true },
    gstAmount: { type: Schema.Types.Decimal128, default: decZero },
    totalAmount: { type: Schema.Types.Decimal128, required: true },
    baseCurrencyAmount: { type: Schema.Types.Decimal128, required: true },
    paymentMethod: { type: String, required: true, trim: true },
    referenceNumber: { type: String, trim: true },
    status: { type: String, enum: ['Received', 'Pending', 'Cancelled'], default: 'Received', index: true },
    remarks: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  defaultSchemaOptions as never
);

incomeSchema.index({ organizationId: 1, incomeNumber: 1 }, { unique: true });
incomeSchema.index({ organizationId: 1, date: -1 });

export const Income = mongoose.model<IIncome>('Income', incomeSchema);
