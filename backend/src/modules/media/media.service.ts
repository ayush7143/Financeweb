import crypto from 'crypto';
import mongoose from 'mongoose';
import { IMediaAsset, MediaAsset, MediaOwnerType } from '../../models';
import { validateAndInspectImageBuffer } from '../../middleware/upload';

export async function saveOwnerImageAsset(params: {
  ownerType: MediaOwnerType;
  ownerId: mongoose.Types.ObjectId | string;
  file: Express.Multer.File;
  uploadedBy: mongoose.Types.ObjectId | string;
}): Promise<{ asset: IMediaAsset; url: string }> {
  const { ownerType, ownerId, file, uploadedBy } = params;
  const inspected = validateAndInspectImageBuffer(file.buffer, file.originalname, file.mimetype);

  const ownerObjectId = new mongoose.Types.ObjectId(ownerId);
  const uploaderObjectId = new mongoose.Types.ObjectId(uploadedBy);
  const publicId = crypto.randomUUID();

  // Create first, then prune older assets for the same owner so failed saves never lose the previous asset
  const asset = await MediaAsset.create({
    publicId,
    ownerType,
    ownerId: ownerObjectId,
    mimeType: inspected.mimeType,
    originalName: file.originalname.slice(0, 255),
    sizeBytes: inspected.sizeBytes,
    width: inspected.width,
    height: inspected.height,
    sha256: inspected.sha256,
    data: file.buffer,
    uploadedBy: uploaderObjectId,
  });

  await MediaAsset.deleteMany({
    ownerType,
    ownerId: ownerObjectId,
    _id: { $ne: asset._id },
  });

  return {
    asset,
    url: `/api/v1/media/${publicId}`,
  };
}

export async function removeOwnerImageAssets(
  ownerType: MediaOwnerType,
  ownerId: mongoose.Types.ObjectId | string
): Promise<number> {
  const result = await MediaAsset.deleteMany({
    ownerType,
    ownerId: new mongoose.Types.ObjectId(ownerId),
  });
  return result.deletedCount || 0;
}
