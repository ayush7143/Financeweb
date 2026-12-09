import mongoose from 'mongoose';
import { Notification, User, UserMembership, Role, INotificationPreferences } from '../../models';
import { logger } from '../../config/logger';
import { sendNotificationEmail } from '../../services/email.service';

export type NotificationCategory =
  | 'expenseEvents'
  | 'approvalEvents'
  | 'paymentEvents'
  | 'budgetAlerts'
  | 'invoiceReminders'
  | 'payrollEvents';

export interface NotifyInput {
  organizationId?: string | mongoose.Types.ObjectId | null;
  userId: string | mongoose.Types.ObjectId;
  type: 'approval' | 'rejection' | 'escalation' | 'payment' | 'invoice' | 'system';
  category?: NotificationCategory;
  title: string;
  message: string;
  link?: string;
}

export async function createNotification(input: NotifyInput): Promise<void> {
  try {
    const user = await User.findById(input.userId).select('email notificationPreferences status');
    if (!user || user.status !== 'active') return;

    const prefs: Partial<INotificationPreferences> = user.notificationPreferences || {};
    if (input.category && prefs[input.category] === false) {
      return;
    }

    if (prefs.inAppEnabled !== false) {
      await Notification.create({
        organizationId: input.organizationId || null,
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link,
      });
    }

    if (prefs.emailEnabled && user.email) {
      await sendNotificationEmail(user.email, input.title, input.message).catch(() => {});
    }
  } catch (err) {
    logger.error('Failed to create notification', { err });
  }
}

export async function notifyRoleMembers(
  organizationId: string | mongoose.Types.ObjectId,
  roleSlug: string,
  payload: Omit<NotifyInput, 'userId' | 'organizationId'>
): Promise<void> {
  try {
    const roles = await Role.find({
      slug: roleSlug,
      $or: [{ organizationId: null }, { organizationId }],
    });
    const roleIds = roles.map((r) => r._id);
    if (!roleIds.length) return;

    const memberships = await UserMembership.find({
      organizationId,
      roleIds: { $in: roleIds },
      status: 'active',
    });

    await Promise.all(
      memberships.map((m) =>
        createNotification({
          ...payload,
          organizationId,
          userId: m.userId,
        })
      )
    );
  } catch (err) {
    logger.error('Failed to notify role members', { err });
  }
}
