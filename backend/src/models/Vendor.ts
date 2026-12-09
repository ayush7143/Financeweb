import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IVendor extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId;
  vendorCode: string;
  companyName: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  billingAddress?: {
    line1?: string;
    line2?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
    branch?: string;
  };
  paymentTermsDays: number;
  defaultCategory?: string;
  status: 'active' | 'inactive' | 'blocked';
  documents: Array<{
    name: string;
    url: string;
    mimeType: string;
    size: number;
    uploadedAt: Date;
  }>;
  createdBy?: mongoose.Types.ObjectId;
}

const vendorSchema = new Schema<IVendor>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    vendorCode: { type: String, required: true, trim: true },
    companyName: { type: String, required: true, trim: true },
    contactPerson: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    pan: { type: String, trim: true, uppercase: true },
    stateCode: { type: String, trim: true },
    billingAddress: {
      line1: String,
      line2: String,
      city: String,
      state: String,
      postalCode: String,
      country: { type: String, default: 'India' },
    },
    bankDetails: {
      accountHolderName: String,
      accountNumber: String,
      ifscCode: String,
      bankName: String,
      branch: String,
    },
    paymentTermsDays: { type: Number, default: 30, min: 0 },
    defaultCategory: { type: String, trim: true },
    status: { type: String, enum: ['active', 'inactive', 'blocked'], default: 'active', index: true },
    documents: [
      {
        name: String,
        url: String,
        mimeType: String,
        size: Number,
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

vendorSchema.index({ organizationId: 1, vendorCode: 1 }, { unique: true });
vendorSchema.index({ organizationId: 1, companyName: 1 });

export const Vendor = mongoose.model<IVendor>('Vendor', vendorSchema);
