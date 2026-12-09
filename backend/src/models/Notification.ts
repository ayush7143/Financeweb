import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface INotification extends Document<mongoose.Types.ObjectId> {
  organizationId?: mongoose.Types.ObjectId | null;
  userId: mongoose.Types.ObjectId;
  type: 'approval' | 'rejection' | 'escalation' | 'payment' | 'invoice' | 'system';
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  readAt?: Date | null;
}

const notificationSchema = new Schema<INotification>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['approval', 'rejection', 'escalation', 'payment', 'invoice', 'system'],
      default: 'system',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
  },
  defaultSchemaOptions as never
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);
