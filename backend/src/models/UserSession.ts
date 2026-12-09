import mongoose, { Document, Schema } from 'mongoose';
import { defaultSchemaOptions } from './schemaHelpers';

export interface IUserSession extends Document<mongoose.Types.ObjectId> {
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  userAgent?: string;
  ipAddress?: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  lastUsedAt: Date;
}

const userSessionSchema = new Schema<IUserSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    userAgent: { type: String },
    ipAddress: { type: String },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: Date.now },
  },
  defaultSchemaOptions as never
);

export const UserSession = mongoose.model<IUserSession>('UserSession', userSessionSchema);

export type LoginHistoryEvent =
  | 'login_success'
  | 'login_failed'
  | 'logout'
  | 'oauth_success'
  | 'oauth_failed'
  | 'token_refresh'
  | 'session_expired'
  | 'account_suspended'
  | 'password_reset'
  | 'password_changed'
  | 'admin_password_reset'
  | 'sessions_revoked';

export interface ILoginHistory extends Document<mongoose.Types.ObjectId> {
  userId?: mongoose.Types.ObjectId;
  userName?: string;
  email: string;
  assignedRole?: string;
  organizationId?: mongoose.Types.ObjectId | null;
  event: LoginHistoryEvent;
  loginMethod: 'password' | 'google' | 'refresh_token' | 'system';
  result: 'success' | 'failed';
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  browser?: string;
  device?: string;
  failureReason?: string;
  createdAt: Date;
}

const loginHistorySchema = new Schema<ILoginHistory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    userName: { type: String, trim: true },
    email: { type: String, required: true, lowercase: true, index: true },
    assignedRole: { type: String, trim: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    event: {
      type: String,
      enum: [
        'login_success',
        'login_failed',
        'logout',
        'oauth_success',
        'oauth_failed',
        'token_refresh',
        'session_expired',
        'account_suspended',
        'password_reset',
        'password_changed',
        'admin_password_reset',
        'sessions_revoked',
      ],
      required: true,
      index: true,
    },
    loginMethod: {
      type: String,
      enum: ['password', 'google', 'refresh_token', 'system'],
      default: 'password',
    },
    result: {
      type: String,
      enum: ['success', 'failed'],
      default: 'success',
    },
    sessionId: { type: String },
    ipAddress: { type: String },
    userAgent: { type: String },
    browser: { type: String },
    device: { type: String },
    failureReason: { type: String },
  },
  {
    ...defaultSchemaOptions,
    timestamps: { createdAt: true, updatedAt: false },
  } as never
);

loginHistorySchema.index({ userId: 1, createdAt: -1 });
loginHistorySchema.index({ organizationId: 1, createdAt: -1 });
loginHistorySchema.index({ event: 1, createdAt: -1 });

const blockLoginMutation = function (next: (err?: Error) => void) {
  next(new Error('Login history records are immutable and cannot be modified or deleted'));
};

loginHistorySchema.pre('updateOne', blockLoginMutation);
loginHistorySchema.pre('updateMany', blockLoginMutation);
loginHistorySchema.pre('findOneAndUpdate', blockLoginMutation);
loginHistorySchema.pre('deleteOne', blockLoginMutation);
loginHistorySchema.pre('deleteMany', blockLoginMutation);
loginHistorySchema.pre('findOneAndDelete', blockLoginMutation);

export const LoginHistory = mongoose.model<ILoginHistory>('LoginHistory', loginHistorySchema);
