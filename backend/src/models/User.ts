import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcrypt';
import { defaultSchemaOptions } from './schemaHelpers';

export interface INotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  expenseEvents: boolean;
  approvalEvents: boolean;
  paymentEvents: boolean;
  budgetAlerts: boolean;
  invoiceReminders: boolean;
  payrollEvents: boolean;
}

export interface IUser extends Document<mongoose.Types.ObjectId> {
  name: string;
  email: string;
  password?: string;
  googleId?: string;
  authProvider: 'local' | 'google';
  isSuperAdmin: boolean;
  primaryAccountType: 'individual' | 'business';
  onboardingCompleted: boolean;
  status: 'active' | 'suspended' | 'invited';
  phoneNumber?: string;
  avatarUrl?: string;
  profileImageUrl?: string;
  lastLoginAt?: Date;
  failedLoginAttempts: number;
  lockUntil?: Date | null;
  notificationPreferences: INotificationPreferences;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  mustChangePassword: boolean;
  passwordUpdatedAt?: Date | null;
  temporaryPasswordExpiresAt?: Date | null;
  lastPasswordResetBy?: mongoose.Types.ObjectId | null;
  lastPasswordResetAt?: Date | null;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    password: {
      type: String,
      select: false,
      required: function (this: IUser) {
        return this.authProvider === 'local' && !this.googleId;
      },
    },
    googleId: { type: String, unique: true, sparse: true },
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    isSuperAdmin: { type: Boolean, default: false, index: true },
    primaryAccountType: {
      type: String,
      enum: ['individual', 'business'],
      default: 'business',
    },
    onboardingCompleted: {
      type: Boolean,
      default: true,
    },
    status: { type: String, enum: ['active', 'suspended', 'invited'], default: 'active', index: true },
    phoneNumber: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    profileImageUrl: { type: String, trim: true },
    lastLoginAt: { type: Date },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    notificationPreferences: {
      inAppEnabled: { type: Boolean, default: true },
      emailEnabled: { type: Boolean, default: true },
      expenseEvents: { type: Boolean, default: true },
      approvalEvents: { type: Boolean, default: true },
      paymentEvents: { type: Boolean, default: true },
      budgetAlerts: { type: Boolean, default: true },
      invoiceReminders: { type: Boolean, default: true },
      payrollEvents: { type: Boolean, default: true },
    },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
    mustChangePassword: { type: Boolean, default: false, index: true },
    passwordUpdatedAt: { type: Date, default: null },
    temporaryPasswordExpiresAt: { type: Date, default: null },
    lastPasswordResetBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastPasswordResetAt: { type: Date, default: null },
  },
  defaultSchemaOptions as never
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  if (!this.passwordUpdatedAt || !this.isNew) {
    this.passwordUpdatedAt = new Date();
  }
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model<IUser>('User', userSchema);
