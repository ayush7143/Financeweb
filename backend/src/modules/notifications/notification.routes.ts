import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Notification, User } from '../../models';
import { authenticate, asyncHandler } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { NotFoundError } from '../../utils/errors';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const notifications = await Notification.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1 })
      .limit(40);
    const unreadCount = await Notification.countDocuments({
      userId: req.auth!.userId,
      isRead: false,
    });
    sendSuccess(res, { notifications, unreadCount });
  })
);

router.get(
  '/preferences',
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.auth!.userId).select('notificationPreferences');
    if (!user) throw new NotFoundError('User not found');
    sendSuccess(res, user.notificationPreferences);
  })
);

router.put(
  '/preferences',
  validate({
    body: z.object({
      inAppEnabled: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
      expenseEvents: z.boolean().optional(),
      approvalEvents: z.boolean().optional(),
      paymentEvents: z.boolean().optional(),
      budgetAlerts: z.boolean().optional(),
      invoiceReminders: z.boolean().optional(),
      payrollEvents: z.boolean().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.auth!.userId);
    if (!user) throw new NotFoundError('User not found');

    user.notificationPreferences = {
      ...user.notificationPreferences,
      ...req.body,
    };
    await user.save();
    sendSuccess(res, user.notificationPreferences);
  })
);

router.patch(
  '/read-all',
  asyncHandler(async (req: Request, res: Response) => {
    await Notification.updateMany(
      { userId: req.auth!.userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    sendSuccess(res, { message: 'All notifications marked as read' });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req: Request, res: Response) => {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.auth!.userId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!notif) throw new NotFoundError('Notification not found');
    sendSuccess(res, notif);
  })
);

export default router;
