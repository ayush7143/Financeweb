import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IInvoiceLineItem {
  description: string;
  hsnSac?: string;
  quantity: number;
  unitPrice: mongoose.Types.Decimal128;
  gstRate: number;
  baseAmount: mongoose.Types.Decimal128;
  taxAmount: mongoose.Types.Decimal128;
  totalAmount: mongoose.Types.Decimal128;
}

export interface IInvoice extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  invoiceNumber: string;
  invoiceType: 'vendor' | 'customer';
  vendorId?: mongoose.Types.ObjectId | null;
  partyName: string;
  partyEmail?: string;
  partyGstin?: string;
  partyAddress?: string;
  issueDate: Date;
  dueDate: Date;
  currency: string;
  exchangeRate: mongoose.Types.Decimal128;
  supplyType: 'intra_state' | 'inter_state' | 'exempt' | 'zero_rated';
  lineItems: IInvoiceLineItem[];
  subTotal: mongoose.Types.Decimal128;
  cgstAmount: mongoose.Types.Decimal128;
  sgstAmount: mongoose.Types.Decimal128;
  igstAmount: mongoose.Types.Decimal128;
  totalTaxAmount: mongoose.Types.Decimal128;
  tdsRate: mongoose.Types.Decimal128;
  tdsAmount: mongoose.Types.Decimal128;
  totalAmount: mongoose.Types.Decimal128;
  paidAmount: mongoose.Types.Decimal128;
  balanceDue: mongoose.Types.Decimal128;
  status: 'Draft' | 'Issued' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';
  expenseId?: mongoose.Types.ObjectId | null;
  attachments: Array<{
    name: string;
    url: string;
    mimeType: string;
    size: number;
    uploadedAt: Date;
  }>;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
}

const decZero = () => mongoose.Types.Decimal128.fromString('0.00');

const invoiceSchema = new Schema<IInvoice>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    invoiceNumber: { type: String, required: true, trim: true },
    invoiceType: { type: String, enum: ['vendor', 'customer'], required: true, index: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
    partyName: { type: String, required: true, trim: true },
    partyEmail: { type: String, trim: true, lowercase: true },
    partyGstin: { type: String, trim: true, uppercase: true },
    partyAddress: { type: String, trim: true },
    issueDate: { type: Date, required: true, index: true },
    dueDate: { type: Date, required: true, index: true },
    currency: { type: String, default: 'INR', uppercase: true },
    exchangeRate: { type: Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('1.000000') },
    supplyType: {
      type: String,
      enum: ['intra_state', 'inter_state', 'exempt', 'zero_rated'],
      default: 'intra_state',
    },
    lineItems: [
      {
        description: { type: String, required: true },
        hsnSac: String,
        quantity: { type: Number, required: true, min: 0.01 },
        unitPrice: { type: Schema.Types.Decimal128, required: true },
        gstRate: { type: Number, default: 18, min: 0, max: 100 },
        baseAmount: { type: Schema.Types.Decimal128, required: true },
        taxAmount: { type: Schema.Types.Decimal128, required: true },
        totalAmount: { type: Schema.Types.Decimal128, required: true },
      },
    ],
    subTotal: { type: Schema.Types.Decimal128, required: true },
    cgstAmount: { type: Schema.Types.Decimal128, default: decZero },
    sgstAmount: { type: Schema.Types.Decimal128, default: decZero },
    igstAmount: { type: Schema.Types.Decimal128, default: decZero },
    totalTaxAmount: { type: Schema.Types.Decimal128, default: decZero },
    tdsRate: { type: Schema.Types.Decimal128, default: decZero },
    tdsAmount: { type: Schema.Types.Decimal128, default: decZero },
    totalAmount: { type: Schema.Types.Decimal128, required: true },
    paidAmount: { type: Schema.Types.Decimal128, default: decZero },
    balanceDue: { type: Schema.Types.Decimal128, required: true },
    status: {
      type: String,
      enum: ['Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'],
      default: 'Issued',
      index: true,
    },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', default: null },
    attachments: [
      {
        name: String,
        url: String,
        mimeType: String,
        size: Number,
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

invoiceSchema.index({ organizationId: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ organizationId: 1, status: 1, dueDate: 1 });

export const Invoice = mongoose.model<IInvoice>('Invoice', invoiceSchema);
