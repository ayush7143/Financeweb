import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IEmployee extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId | null;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  department: string;
  designation?: string;
  joiningDate: Date;
  status: 'active' | 'on_leave' | 'terminated';
  pan?: string;
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
  salaryStructure: {
    basicSalary: mongoose.Types.Decimal128;
    hra: mongoose.Types.Decimal128;
    allowances: mongoose.Types.Decimal128;
    pfDeduction: mongoose.Types.Decimal128;
    taxDeduction: mongoose.Types.Decimal128;
    otherDeductions: mongoose.Types.Decimal128;
    currency: string;
  };
  createdBy?: mongoose.Types.ObjectId;
}

const decDefault = () => mongoose.Types.Decimal128.fromString('0.00');

const employeeSchema = new Schema<IEmployee>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    employeeCode: { type: String, required: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    department: { type: String, required: true, trim: true, index: true },
    designation: { type: String, trim: true },
    joiningDate: { type: Date, default: Date.now },
    status: { type: String, enum: ['active', 'on_leave', 'terminated'], default: 'active', index: true },
    pan: { type: String, trim: true, uppercase: true },
    bankDetails: {
      accountHolderName: String,
      accountNumber: String,
      ifscCode: String,
      bankName: String,
    },
    salaryStructure: {
      basicSalary: { type: Schema.Types.Decimal128, default: decDefault },
      hra: { type: Schema.Types.Decimal128, default: decDefault },
      allowances: { type: Schema.Types.Decimal128, default: decDefault },
      pfDeduction: { type: Schema.Types.Decimal128, default: decDefault },
      taxDeduction: { type: Schema.Types.Decimal128, default: decDefault },
      otherDeductions: { type: Schema.Types.Decimal128, default: decDefault },
      currency: { type: String, default: 'INR', uppercase: true },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

employeeSchema.index({ organizationId: 1, employeeCode: 1 }, { unique: true });
employeeSchema.index({ organizationId: 1, email: 1 }, { unique: true });

export const Employee = mongoose.model<IEmployee>('Employee', employeeSchema);
