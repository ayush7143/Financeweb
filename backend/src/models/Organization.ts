import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IOrganization extends Document<mongoose.Types.ObjectId> {
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  email?: string;
  phone?: string;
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
  taxConfig: {
    defaultGstRate: number;
    tdsEnabled: boolean;
    defaultTdsRate: number;
  };
  subscription: {
    plan: 'starter' | 'growth' | 'enterprise';
    status: 'active' | 'trial' | 'suspended' | 'expired';
    maxUsers: number;
    licenseKey: string;
    expiresAt?: Date;
  };
  createdBy?: mongoose.Types.ObjectId;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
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
    taxConfig: {
      defaultGstRate: { type: Number, default: 18 },
      tdsEnabled: { type: Boolean, default: true },
      defaultTdsRate: { type: Number, default: 10 },
    },
    subscription: {
      plan: { type: String, enum: ['starter', 'growth', 'enterprise'], default: 'enterprise' },
      status: { type: String, enum: ['active', 'trial', 'suspended', 'expired'], default: 'active' },
      maxUsers: { type: Number, default: 100 },
      licenseKey: { type: String, required: true },
      expiresAt: { type: Date },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

export const Organization = mongoose.model<IOrganization>('Organization', organizationSchema);
