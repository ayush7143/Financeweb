import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IPayrollRun extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  runNumber: string;
  month: number;
  year: number;
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'Paid' | 'Cancelled';
  totalGross: mongoose.Types.Decimal128;
  totalBonuses: mongoose.Types.Decimal128;
  totalDeductions: mongoose.Types.Decimal128;
  totalNetPayable: mongoose.Types.Decimal128;
  employeeCount: number;
  notes?: string;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
  paidAt?: Date;
  createdBy: mongoose.Types.ObjectId;
}

const payrollRunSchema = new Schema<IPayrollRun>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    runNumber: { type: String, required: true, trim: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    status: {
      type: String,
      enum: ['Draft', 'Pending Approval', 'Approved', 'Paid', 'Cancelled'],
      default: 'Draft',
      index: true,
    },
    totalGross: { type: Schema.Types.Decimal128, required: true },
    totalBonuses: { type: Schema.Types.Decimal128, required: true },
    totalDeductions: { type: Schema.Types.Decimal128, required: true },
    totalNetPayable: { type: Schema.Types.Decimal128, required: true },
    employeeCount: { type: Number, default: 0 },
    notes: { type: String, trim: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectionReason: { type: String },
    paidAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

payrollRunSchema.index({ organizationId: 1, runNumber: 1 }, { unique: true });
payrollRunSchema.index({ organizationId: 1, year: 1, month: 1 });

export const PayrollRun = mongoose.model<IPayrollRun>('PayrollRun', payrollRunSchema);

export interface ISalaryRecord extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  payrollRunId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  employeeName: string;
  department: string;
  month: number;
  year: number;
  paymentDate?: Date;
  basicSalary: mongoose.Types.Decimal128;
  hra: mongoose.Types.Decimal128;
  allowances: mongoose.Types.Decimal128;
  bonuses: mongoose.Types.Decimal128;
  grossSalary: mongoose.Types.Decimal128;
  pfDeduction: mongoose.Types.Decimal128;
  taxDeduction: mongoose.Types.Decimal128;
  otherDeductions: mongoose.Types.Decimal128;
  totalDeductions: mongoose.Types.Decimal128;
  netPayable: mongoose.Types.Decimal128;
  currency: string;
  paymentStatus: 'Pending' | 'Paid' | 'Failed' | 'Cancelled';
  paymentReference?: string;
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
}

const salaryRecordSchema = new Schema<ISalaryRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    payrollRunId: { type: Schema.Types.ObjectId, ref: 'PayrollRun', required: true, index: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    employeeName: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    paymentDate: { type: Date },
    basicSalary: { type: Schema.Types.Decimal128, required: true },
    hra: { type: Schema.Types.Decimal128, required: true },
    allowances: { type: Schema.Types.Decimal128, required: true },
    bonuses: { type: Schema.Types.Decimal128, required: true },
    grossSalary: { type: Schema.Types.Decimal128, required: true },
    pfDeduction: { type: Schema.Types.Decimal128, required: true },
    taxDeduction: { type: Schema.Types.Decimal128, required: true },
    otherDeductions: { type: Schema.Types.Decimal128, required: true },
    totalDeductions: { type: Schema.Types.Decimal128, required: true },
    netPayable: { type: Schema.Types.Decimal128, required: true },
    currency: { type: String, default: 'INR', uppercase: true },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Failed', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    paymentReference: { type: String, trim: true },
    remarks: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

salaryRecordSchema.index({ organizationId: 1, year: 1, month: 1, employeeId: 1 });

export const SalaryRecord = mongoose.model<ISalaryRecord>('SalaryRecord', salaryRecordSchema);
