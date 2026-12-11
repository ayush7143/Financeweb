import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type WorkspaceType = 'company' | 'personal';

export interface IOrganization extends Document<mongoose.Types.ObjectId> {
  name: string;
  slug: string;
  workspaceType: WorkspaceType;
  ownerUserId?: mongoose.Types.ObjectId | null;
  status: 'active' | 'suspended';
  email?: string;
  contactPerson?: string;
  phone?: string;
  businessType?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  defaultCurrency: string;
  fiscalYearStartMonth: number;
  logoUrl?: string;
  taxConfig: {
    defaultGstRate: number;
    tdsEnabled: boolean;
    defaultTdsRate: number;
  };
  planId?: mongoose.Types.ObjectId | null;
  subscription: {
    plan: string;
    status: 'active' | 'trial' | 'suspended' | 'expired';
    maxUsers: number;
    licenseKey: string;
    expiresAt?: Date;
    customLimits?: {
      maxUsers?: number | null;
      maxEmployees?: number | null;
      maxMonthlyTransactions?: number | null;
      storageQuotaMb?: number | null;
    };
    lastRenewedAt?: Date;
    notes?: string;
  };
  createdBy?: mongoose.Types.ObjectId;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    workspaceType: {
      type: String,
      enum: ['company', 'personal'],
      default: 'company',
      index: true,
    },
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    email: { type: String, trim: true, lowercase: true },
    contactPerson: { type: String, trim: true },
    phone: { type: String, trim: true },
    businessType: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    pan: { type: String, trim: true, uppercase: true },
    stateCode: { type: String, trim: true, default: '27' },
    address: {
      line1: String,
      line2: String,
      city: String,
      state: String,
      postalCode: String,
      country: { type: String, default: 'India' },
    },
    defaultCurrency: { type: String, default: 'INR', uppercase: true },
    fiscalYearStartMonth: { type: Number, min: 1, max: 12, default: 4 },
    logoUrl: { type: String, trim: true },
    taxConfig: {
      defaultGstRate: { type: Number, default: 18 },
      tdsEnabled: { type: Boolean, default: true },
      defaultTdsRate: { type: Number, default: 10 },
    },
    planId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPlan', default: null },
    subscription: {
      plan: { type: String, lowercase: true, trim: true, default: 'enterprise' },
      status: { type: String, enum: ['active', 'trial', 'suspended', 'expired'], default: 'active' },
      maxUsers: { type: Number, default: 100 },
      licenseKey: { type: String, required: true },
      expiresAt: { type: Date },
      customLimits: {
        maxUsers: { type: Number, default: null },
        maxEmployees: { type: Number, default: null },
        maxMonthlyTransactions: { type: Number, default: null },
        storageQuotaMb: { type: Number, default: null },
      },
      lastRenewedAt: { type: Date },
      notes: { type: String, trim: true, maxlength: 500 },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

organizationSchema.index({ workspaceType: 1, status: 1 });
organizationSchema.index(
  { ownerUserId: 1, workspaceType: 1 },
  {
    unique: true,
    partialFilterExpression: {
      workspaceType: 'personal',
      ownerUserId: { $type: 'objectId' },
    },
  }
);

export const Organization = mongoose.model<IOrganization>('Organization', organizationSchema);
