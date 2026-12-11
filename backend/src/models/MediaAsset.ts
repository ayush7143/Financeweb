import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export type MediaOwnerType = 'user' | 'organization';

export interface IMediaAsset extends Document<mongoose.Types.ObjectId> {
  publicId: string;
  ownerType: MediaOwnerType;
  ownerId: mongoose.Types.ObjectId;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  originalName: string;
  sizeBytes: number;
  width: number;
  height: number;
  sha256: string;
  data: Buffer;
  uploadedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const mediaAssetSchema = new Schema<IMediaAsset>(
  {
    publicId: { type: String, required: true, unique: true, index: true },
    ownerType: { type: String, enum: ['user', 'organization'], required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
    mimeType: {
      type: String,
      enum: ['image/png', 'image/jpeg', 'image/webp'],
      required: true,
    },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    sizeBytes: { type: Number, required: true, min: 1, max: 2 * 1024 * 1024 },
    width: { type: Number, required: true, min: 16, max: 4096 },
    height: { type: Number, required: true, min: 16, max: 4096 },
    sha256: { type: String, required: true },
    data: { type: Buffer, required: true, select: false },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  defaultSchemaOptions as never
);

mediaAssetSchema.index({ ownerType: 1, ownerId: 1 });

export const MediaAsset = mongoose.model<IMediaAsset>('MediaAsset', mediaAssetSchema);
