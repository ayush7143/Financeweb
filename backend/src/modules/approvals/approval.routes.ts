import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { ApprovalWorkflow, ApprovalRequest } from '../../models';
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
import { toDecimal128 } from '../../utils/money';
import { processApprovalDecision, ensureDefaultWorkflows } from './approval.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/workflows',
  requirePermission(['approvals:read', 'settings:read']),
  asyncHandler(async (req: Request, res: Response) => {
    await ensureDefaultWorkflows(req.auth!.organizationId!, req.auth!.userId);
    const workflows = await ApprovalWorkflow.find({
      organizationId: req.auth!.organizationId,
    }).sort({ entityType: 1, minAmount: 1 });
    sendSuccess(res, workflows);
  })
);

const workflowSchema = z.object({
  name: z.string().min(2).max(100),
  entityType: z.enum(['expense', 'payroll', 'invoice', 'payment']),
  minAmount: z.coerce.number().min(0).default(0),
  maxAmount: z.coerce.number().positive().nullable().optional(),
  stages: z
    .array(
      z.object({
        order: z.coerce.number().int().positive(),
        name: z.string().min(2),
        requiredRoleSlug: z.string().min(2),
        escalationHours: z.coerce.number().int().positive().default(48),
        escalateToRoleSlug: z.string().optional(),
      })
    )
    .min(1),
  isActive: z.boolean().default(true),
});

router.post(
  '/workflows',
  requirePermission(['approvals:manage', 'settings:manage']),
  validate({ body: workflowSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const wf = await ApprovalWorkflow.create({
      ...req.body,
      organizationId: req.auth!.organizationId,
      minAmount: toDecimal128(req.body.minAmount),
      maxAmount: req.body.maxAmount ? toDecimal128(req.body.maxAmount) : null,
      createdBy: req.auth!.userId,
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'workflow_created',
      module: 'approvals',
      recordId: wf._id.toString(),
      recordRef: wf.name,
      req,
    });

    sendSuccess(res, wf, 201);
  })
);

router.put(
  '/workflows/:id',
  requirePermission(['approvals:manage', 'settings:manage']),
  validate({ body: workflowSchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const wf = await ApprovalWorkflow.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!wf) throw new NotFoundError('Workflow not found');

    if (req.body.name !== undefined) wf.name = req.body.name;
    if (req.body.entityType !== undefined) wf.entityType = req.body.entityType;
    if (req.body.minAmount !== undefined) wf.minAmount = toDecimal128(req.body.minAmount);
    if (req.body.maxAmount !== undefined) {
      wf.maxAmount = req.body.maxAmount ? toDecimal128(req.body.maxAmount) : null;
    }
    if (req.body.stages !== undefined) wf.stages = req.body.stages;
    if (req.body.isActive !== undefined) wf.isActive = req.body.isActive;

    await wf.save();
    sendSuccess(res, wf);
  })
);

router.get(
  '/requests',
  requirePermission('approvals:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {
      organizationId: req.auth!.organizationId,
    };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.entityType) filter.entityType = req.query.entityType;
    if (req.auth!.access.isOwnScopedOnly) {
      filter.requestedBy = req.auth!.userId;
    }

    const requests = await ApprovalRequest.find(filter)
      .populate('requestedBy', 'name email')
      .sort({ createdAt: -1 });
    sendSuccess(res, requests);
  })
);

router.post(
  '/requests/:id/decide',
  requirePermission(['approvals:approve', 'approvals:reject', 'expenses:approve', 'payroll:approve']),
  validate({
    body: z.object({
      decision: z.enum(['approve', 'reject']),
      comment: z.string().max(500).optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const updated = await processApprovalDecision({
      requestId: String(req.params.id),
      organizationId: req.auth!.organizationId!,
      decision: req.body.decision,
      comment: req.body.comment,
      actorId: req.auth!.userId,
      actorName: req.auth!.name,
      actorRoleSlugs: req.auth!.access.roleSlugs,
      isSuperAdmin: req.auth!.isSuperAdmin,
    });

    sendSuccess(res, updated);
  })
);

// Escalate overdue pending approval requests
router.post(
  '/escalate-overdue',
  requirePermission('approvals:manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const overdue = await ApprovalRequest.find({
      organizationId: req.auth!.organizationId,
      status: 'Pending',
      dueAt: { $lt: new Date() },
    });

    let escalatedCount = 0;
    for (const item of overdue) {
      const stage = item.stages[item.currentStageIndex];
      item.status = 'Escalated';
      item.history.push({
        stageOrder: stage?.order || 1,
        stageName: stage?.name || 'Stage',
        action: 'escalated',
        actorId: req.auth!.userId as unknown as typeof item.requestedBy,
        actorName: 'System Escalation',
        comment: `Escalated past due SLA to ${stage?.escalateToRoleSlug || 'admin'}`,
        timestamp: new Date(),
      });
      await item.save();
      escalatedCount++;
    }

    sendSuccess(res, { escalatedCount });
  })
);

export default router;
