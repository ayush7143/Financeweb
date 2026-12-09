import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IPayment extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  paymentNumber: string;
  paymentDirection: 'outbound' | 'inbound';
  paymentCategory:
    | 'vendor_payment'
    | 'employee_reimbursement'
    | 'salary_payout'
    | 'customer_receipt';
  expenseId?: mongoose.Types.ObjectId | null;
  invoiceId?: mongoose.Types.ObjectId | null;
  payrollRunId?: mongoose.Types.ObjectId | null;
  vendorId?: mongoose.Types.ObjectId | null;
  employeeId?: mongoose.Types.ObjectId | null;
  amount: mongoose.Types.Decimal128;
  currency: string;
  exchangeRate: mongoose.Types.Decimal128;
  baseCurrencyAmount: mongoose.Types.Decimal128;
  paymentMethod: 'bank_transfer' | 'upi' | 'neft_rtgs' | 'card' | 'cheque' | 'cash' | 'gateway';
  paymentReference: string;
  idempotencyKey?: string;
  status: 'Pending' | 'Processing' | 'Completed' | 'Failed' | 'Reversed';
  failureReason?: string;
  reconciled: boolean;
  reconciledAt?: Date;
  reconciledBy?: mongoose.Types.ObjectId;
  gatewayEventId?: string;
  paidAt?: Date;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
}

const paymentSchema = new Schema<IPayment>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    paymentNumber: { type: String, required: true, trim: true },
    paymentDirection: { type: String, enum: ['outbound', 'inbound'], required: true, index: true },
    paymentCategory: {
      type: String,
      enum: ['vendor_payment', 'employee_reimbursement', 'salary_payout', 'customer_receipt'],
      required: true,
      index: true,
    },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', default: null, index: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null, index: true },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', default: null, index: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    amount: { type: Schema.Types.Decimal128, required: true },
    currency: { type: String, default: 'INR', uppercase: true },
    exchangeRate: { type: Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('1.000000') },
    baseCurrencyAmount: { type: Schema.Types.Decimal128, required: true },
    paymentMethod: {
      type: String,
      enum: ['bank_transfer', 'upi', 'neft_rtgs', 'card', 'cheque', 'cash', 'gateway'],
      required: true,
    },
    paymentReference: { type: String, required: true, trim: true },
    idempotencyKey: { type: String, trim: true },
    status: {
      type: String,
      enum: ['Pending', 'Processing', 'Completed', 'Failed', 'Reversed'],
      default: 'Completed',
      index: true,
    },
    failureReason: { type: String, trim: true },
    reconciled: { type: Boolean, default: false, index: true },
    reconciledAt: { type: Date },
    reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    gatewayEventId: { type: String, trim: true },
    paidAt: { type: Date, default: Date.now, index: true },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

paymentSchema.index({ organizationId: 1, paymentNumber: 1 }, { unique: true });
paymentSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);
paymentSchema.index({ organizationId: 1, paymentReference: 1 });

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
