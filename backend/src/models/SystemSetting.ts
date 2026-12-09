import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface ISystemSetting extends Document<mongoose.Types.ObjectId> {
  organizationId: mongoose.Types.ObjectId | null;
  key: string;
  value: unknown;
  updatedBy?: mongoose.Types.ObjectId;
}

const systemSettingSchema = new Schema<ISystemSetting>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    key: { type: String, required: true, trim: true },
    value: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  defaultSchemaOptions as never
);

systemSettingSchema.index({ organizationId: 1, key: 1 }, { unique: true });

export const SystemSetting = mongoose.model<ISystemSetting>('SystemSetting', systemSettingSchema);
