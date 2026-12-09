import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IExpense extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  expenseNumber: string;
  expenseType: 'vendor' | 'employee' | 'salary' | 'personal';
  category: string;
  department?: string;
  expenseDate: Date;
  dueDate?: Date;
  description: string;
  remarks?: string;

  // Entity references
  vendorId?: mongoose.Types.ObjectId | null;
  vendorName?: string;
  employeeId?: mongoose.Types.ObjectId | null;
  employeeName?: string;
  payrollRunId?: mongoose.Types.ObjectId | null;

  // Invoice & Tax fields
  invoiceNumber?: string;
  gstin?: string;
  supplyType: 'intra_state' | 'inter_state' | 'exempt' | 'zero_rated';
  isTaxInclusive: boolean;
  isTaxable: boolean;

  // Amounts in original currency (Decimal128)
  currency: string;
  exchangeRate: mongoose.Types.Decimal128;
  baseAmount: mongoose.Types.Decimal128;
  cgstRate: mongoose.Types.Decimal128;
  sgstRate: mongoose.Types.Decimal128;
  igstRate: mongoose.Types.Decimal128;
  cgstAmount: mongoose.Types.Decimal128;
  sgstAmount: mongoose.Types.Decimal128;
  igstAmount: mongoose.Types.Decimal128;
  totalTaxAmount: mongoose.Types.Decimal128;
  tdsRate: mongoose.Types.Decimal128;
  tdsAmount: mongoose.Types.Decimal128;
  grossAmount: mongoose.Types.Decimal128;
  netPayableAmount: mongoose.Types.Decimal128;

  // Base currency (INR) converted equivalents (Decimal128)
  baseCurrencyBaseAmount: mongoose.Types.Decimal128;
  baseCurrencyTaxAmount: mongoose.Types.Decimal128;
  baseCurrencyGrossAmount: mongoose.Types.Decimal128;
  baseCurrencyTdsAmount: mongoose.Types.Decimal128;
  baseCurrencyNetPayable: mongoose.Types.Decimal128;

  // Workflow & Payment status
  approvalStatus: 'Draft' | 'Pending' | 'Under Review' | 'Approved' | 'Rejected';
  paymentStatus: 'Not Paid' | 'Partially Paid' | 'Fully Paid' | 'Failed' | 'Cancelled';
  paidAmount: mongoose.Types.Decimal128;
  paymentDate?: Date;
  transactionReference?: string;

  attachments: Array<{
    name: string;
    url: string;
    mimeType: string;
    size: number;
    uploadedAt: Date;
  }>;

  createdBy: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
}

const decZero = () => mongoose.Types.Decimal128.fromString('0.00');

const expenseSchema = new Schema<IExpense>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    expenseNumber: { type: String, required: true, trim: true },
    expenseType: {
      type: String,
      enum: ['vendor', 'employee', 'salary', 'personal'],
      required: true,
      index: true,
    },
    category: { type: String, required: true, trim: true, index: true },
    department: { type: String, trim: true, index: true },
    expenseDate: { type: Date, required: true, index: true },
    dueDate: { type: Date },
    description: { type: String, required: true, trim: true },
    remarks: { type: String, trim: true },

    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
    vendorName: { type: String, trim: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null, index: true },
    employeeName: { type: String, trim: true },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', default: null },

    invoiceNumber: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    supplyType: {
      type: String,
      enum: ['intra_state', 'inter_state', 'exempt', 'zero_rated'],
      default: 'intra_state',
    },
    isTaxInclusive: { type: Boolean, default: false },
    isTaxable: { type: Boolean, default: true },

    currency: { type: String, default: 'INR', uppercase: true },
    exchangeRate: { type: Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('1.000000') },
    baseAmount: { type: Schema.Types.Decimal128, required: true },
    cgstRate: { type: Schema.Types.Decimal128, default: decZero },
    sgstRate: { type: Schema.Types.Decimal128, default: decZero },
    igstRate: { type: Schema.Types.Decimal128, default: decZero },
    cgstAmount: { type: Schema.Types.Decimal128, default: decZero },
    sgstAmount: { type: Schema.Types.Decimal128, default: decZero },
    igstAmount: { type: Schema.Types.Decimal128, default: decZero },
    totalTaxAmount: { type: Schema.Types.Decimal128, default: decZero },
    tdsRate: { type: Schema.Types.Decimal128, default: decZero },
    tdsAmount: { type: Schema.Types.Decimal128, default: decZero },
    grossAmount: { type: Schema.Types.Decimal128, required: true },
    netPayableAmount: { type: Schema.Types.Decimal128, required: true },

    baseCurrencyBaseAmount: { type: Schema.Types.Decimal128, required: true },
    baseCurrencyTaxAmount: { type: Schema.Types.Decimal128, default: decZero },
    baseCurrencyGrossAmount: { type: Schema.Types.Decimal128, required: true },
    baseCurrencyTdsAmount: { type: Schema.Types.Decimal128, default: decZero },
    baseCurrencyNetPayable: { type: Schema.Types.Decimal128, required: true },

    approvalStatus: {
      type: String,
      enum: ['Draft', 'Pending', 'Under Review', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['Not Paid', 'Partially Paid', 'Fully Paid', 'Failed', 'Cancelled'],
      default: 'Not Paid',
      index: true,
    },
    paidAmount: { type: Schema.Types.Decimal128, default: decZero },
    paymentDate: { type: Date },
    transactionReference: { type: String, trim: true },

    attachments: [
      {
        name: String,
        url: String,
        mimeType: String,
        size: Number,
        uploadedAt: { type: Date, default: Date.now },
      },
    ],

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
  },
  defaultSchemaOptions as never
);

expenseSchema.index({ organizationId: 1, expenseNumber: 1 }, { unique: true });
expenseSchema.index({ organizationId: 1, expenseDate: -1, expenseType: 1 });
expenseSchema.index({ organizationId: 1, approvalStatus: 1, paymentStatus: 1 });

export const Expense = mongoose.model<IExpense>('Expense', expenseSchema);
