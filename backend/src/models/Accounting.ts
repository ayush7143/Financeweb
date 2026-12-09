import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export interface IAccount extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  code: string;
  name: string;
  type: AccountType;
  subType?: string;
  isSystem: boolean;
  isActive: boolean;
}

const accountSchema = new Schema<IAccount>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['Asset', 'Liability', 'Equity', 'Income', 'Expense'],
      required: true,
      index: true,
    },
    subType: { type: String, trim: true },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  defaultSchemaOptions as never
);

accountSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Account = mongoose.model<IAccount>('Account', accountSchema);

export interface IJournalLine {
  accountId: mongoose.Types.ObjectId;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  debit: mongoose.Types.Decimal128;
  credit: mongoose.Types.Decimal128;
  memo?: string;
}

export interface IJournalEntry extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  journalNumber: string;
  entryDate: Date;
  description: string;
  sourceType: 'manual' | 'expense' | 'payment' | 'invoice' | 'payroll' | 'income' | 'reversal';
  sourceId?: string;
  status: 'Posted' | 'Reversed';
  reversesJournalId?: mongoose.Types.ObjectId | null;
  reversedByJournalId?: mongoose.Types.ObjectId | null;
  lines: IJournalLine[];
  totalDebit: mongoose.Types.Decimal128;
  totalCredit: mongoose.Types.Decimal128;
  createdBy: mongoose.Types.ObjectId;
}

const decZero = () => mongoose.Types.Decimal128.fromString('0.00');

const journalEntrySchema = new Schema<IJournalEntry>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    journalNumber: { type: String, required: true, trim: true },
    entryDate: { type: Date, required: true, index: true },
    description: { type: String, required: true, trim: true },
    sourceType: {
      type: String,
      enum: ['manual', 'expense', 'payment', 'invoice', 'payroll', 'income', 'reversal'],
      default: 'manual',
      index: true,
    },
    sourceId: { type: String, trim: true },
    status: { type: String, enum: ['Posted', 'Reversed'], default: 'Posted', index: true },
    reversesJournalId: { type: Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
    reversedByJournalId: { type: Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
    lines: [
      {
        accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
        accountCode: { type: String, required: true },
        accountName: { type: String, required: true },
        accountType: {
          type: String,
          enum: ['Asset', 'Liability', 'Equity', 'Income', 'Expense'],
          required: true,
        },
        debit: { type: Schema.Types.Decimal128, default: decZero },
        credit: { type: Schema.Types.Decimal128, default: decZero },
        memo: { type: String, trim: true },
      },
    ],
    totalDebit: { type: Schema.Types.Decimal128, required: true },
    totalCredit: { type: Schema.Types.Decimal128, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

journalEntrySchema.index({ organizationId: 1, journalNumber: 1 }, { unique: true });
journalEntrySchema.index(
  { organizationId: 1, sourceType: 1, sourceId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      sourceId: { $type: 'string' },
      sourceType: { $in: ['expense', 'payment', 'invoice', 'payroll', 'income'] },
    },
  }
);

// Posted journal lines/amounts cannot be silently deleted or overwritten
const blockJournalDelete = function (next: (err?: Error) => void) {
  next(new Error('Posted journal entries are immutable; create a reversal entry instead'));
};
journalEntrySchema.pre('deleteOne', blockJournalDelete);
journalEntrySchema.pre('deleteMany', blockJournalDelete);
journalEntrySchema.pre('findOneAndDelete', blockJournalDelete);

export const JournalEntry = mongoose.model<IJournalEntry>('JournalEntry', journalEntrySchema);
