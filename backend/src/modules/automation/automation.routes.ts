import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { RecurringTemplate } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { NotFoundError } from '../../utils/errors';
import { runOrganizationAutomations } from './automation.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/recurring',
  requirePermission('automation:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const list = await RecurringTemplate.find({
      organizationId: req.auth!.organizationId,
    }).sort({ nextRunDate: 1 });
    sendSuccess(res, list);
  })
);

router.post(
  '/recurring',
  requirePermission('automation:create'),
  validate({
    body: z.object({
      name: z.string().min(2).max(120).trim(),
      templateType: z.enum(['expense', 'invoice']),
      frequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']),
      nextRunDate: z.coerce.date(),
      payload: z.record(z.unknown()),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const tpl = await RecurringTemplate.create({
      ...req.body,
      organizationId: req.auth!.organizationId,
      isActive: true,
      createdBy: req.auth!.userId,
    });
    sendSuccess(res, tpl, 201);
  })
);

router.delete(
  '/recurring/:id',
  requirePermission('automation:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const deleted = await RecurringTemplate.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!deleted) throw new NotFoundError('Recurring template not found');
    sendSuccess(res, { message: 'Recurring template deleted' });
  })
);

router.post(
  '/run-due',
  requirePermission('automation:manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const stats = await runOrganizationAutomations(req.auth!.organizationId!);
    sendSuccess(res, stats);
  })
);

export default router;
