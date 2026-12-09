import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { SystemSetting } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireWorkspaceType,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { ForbiddenError } from '../../utils/errors';
import { currencyService } from '../../services/currency.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(authenticate);

router.get(
  '/currencies',
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, currencyService.getSupportedCurrencies());
  })
);

router.get(
  '/',
  requireWorkspaceType(['company', 'personal'], { allowPlatformAdminWithoutWorkspace: true }),
  requirePermission('settings:read', { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId;
    if (req.auth!.workspaceType === 'personal') {
      const settings = await SystemSetting.find({ organizationId: orgId });
      sendSuccess(res, settings);
      return;
    }
    const settings = await SystemSetting.find({
      $or: [{ organizationId: null }, ...(orgId ? [{ organizationId: orgId }] : [])],
    });
    sendSuccess(res, settings);
  })
);

router.put(
  '/',
  requireWorkspaceType(['company', 'personal'], { allowPlatformAdminWithoutWorkspace: true }),
  requirePermission('settings:update', { allowWithoutOrg: true }),
  validate({
    body: z.object({
      scope: z.enum(['organization', 'global']).default('organization'),
      key: z.string().min(1).max(80),
      value: z.unknown(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const isGlobal = req.body.scope === 'global';
    if (isGlobal && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Only Super Admin may modify global system settings');
    }
    if (!isGlobal && !req.auth!.organizationId) {
      throw new ForbiddenError('Active organization context is required to update organization settings');
    }
    const targetOrgId = isGlobal ? null : req.auth!.organizationId;

    const setting = await SystemSetting.findOneAndUpdate(
      { organizationId: targetOrgId, key: req.body.key },
      { $set: { value: req.body.value, updatedBy: req.auth!.userId } },
      { new: true, upsert: true }
    );

    await recordAuditLog({
      organizationId: targetOrgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'setting_updated',
      module: 'settings',
      recordRef: req.body.key,
      newValues: { key: req.body.key, value: req.body.value },
      req,
    });

    sendSuccess(res, setting);
  })
);

export default router;
