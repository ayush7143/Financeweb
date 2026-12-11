import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Organization, SubscriptionPlan, User } from '../../models';
import {
  authenticate,
  asyncHandler,
  requireOrganization,
  requireSuperAdmin,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { ConflictError, NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import {
  applyOrganizationSubscriptionUpdate,
  deactivateSubscriptionPlanSafely,
  getWorkspaceUsageSummary,
  listPublicSubscriptionPlans,
  resolveWorkspaceSubscription,
} from './subscription.service';

const router = Router();

// Minimal read-only public catalog endpoint (active plans & non-sensitive metadata only)
router.get(
  '/public/plans',
  asyncHandler(async (req: Request, res: Response) => {
    const rawType = req.query.workspaceType;
    const workspaceType =
      rawType === 'individual' || rawType === 'business' ? rawType : undefined;
    const plans = await listPublicSubscriptionPlans(workspaceType);
    sendSuccess(res, plans);
  })
);

router.use(authenticate);

const planLimitsSchema = z.object({
  maxUsers: z.coerce.number().int().min(1).default(1),
  maxEmployees: z.coerce.number().int().min(0).default(0),
  maxMonthlyTransactions: z.coerce.number().int().min(1).nullable().optional().default(null),
  storageQuotaMb: z.coerce.number().int().min(10).default(512),
});

const planRbacFeaturesSchema = z.object({
  customRoles: z.boolean().default(false),
  auditLogs: z.boolean().default(false),
  multiStageApprovals: z.boolean().default(false),
  advancedReporting: z.boolean().default(false),
});

const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_-]+$/, 'Plan code may only contain lowercase letters, numbers, underscores, and hyphens'),
  name: z.string().trim().min(2).max(100),
  workspaceType: z.enum(['individual', 'business']),
  description: z.string().trim().max(400).optional(),
  features: z.array(z.string().trim().min(1).max(160)).default([]),
  enabledModules: z.array(z.string().trim().toLowerCase().min(1).max(50)).default([]),
  limits: planLimitsSchema.default({}),
  rbacFeatures: planRbacFeaturesSchema.default({}),
  isDefault: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).default(10),
  metadata: z.record(z.unknown()).optional(),
});

const updatePlanSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(400).optional(),
  features: z.array(z.string().trim().min(1).max(160)).optional(),
  enabledModules: z.array(z.string().trim().toLowerCase().min(1).max(50)).optional(),
  limits: planLimitsSchema.partial().optional(),
  rbacFeatures: planRbacFeaturesSchema.partial().optional(),
  isDefault: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const updatePlanStatusSchema = z.object({
  isActive: z.boolean(),
  replacementPlanId: z.string().optional(),
  replacementPlanCode: z.string().trim().toLowerCase().optional(),
});

const updateWorkspaceSubSchema = z.object({
  planId: z.string().optional(),
  plan: z.string().trim().toLowerCase().min(2).max(60).optional(),
  status: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
  maxUsers: z.coerce.number().int().positive().optional(),
  customLimits: z
    .object({
      maxUsers: z.coerce.number().int().positive().nullable().optional(),
      maxEmployees: z.coerce.number().int().min(0).nullable().optional(),
      maxMonthlyTransactions: z.coerce.number().int().positive().nullable().optional(),
      storageQuotaMb: z.coerce.number().int().min(10).nullable().optional(),
    })
    .optional(),
  clearCustomLimits: z.boolean().optional(),
  expiresAt: z.coerce.date().optional(),
  renewDays: z.coerce.number().int().min(1).max(3650).optional(),
  notes: z.string().max(500).optional(),
});

// List configurable subscription plans (Public to authenticated users; Platform Super Admin may include inactive)
router.get(
  '/plans',
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.workspaceType === 'individual' || req.query.workspaceType === 'business') {
      filter.workspaceType = req.query.workspaceType;
    }
    const includeInactive = req.auth!.isSuperAdmin && req.query.includeInactive === 'true';
    if (!includeInactive) {
      filter.isActive = true;
    }

    const plans = await SubscriptionPlan.find(filter).sort({ workspaceType: 1, sortOrder: 1, name: 1 });
    sendSuccess(res, plans);
  })
);

// Create configurable subscription plan (Platform Super Admin ONLY)
router.post(
  '/plans',
  requireSuperAdmin,
  validate({ body: createPlanSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const existing = await SubscriptionPlan.findOne({ code: req.body.code });
    if (existing) {
      throw new ConflictError(`Subscription plan "${req.body.code}" already exists`);
    }

    if (req.body.isDefault) {
      await SubscriptionPlan.updateMany(
        { workspaceType: req.body.workspaceType, isDefault: true },
        { $set: { isDefault: false } }
      );
    }

    const plan = await SubscriptionPlan.create({
      ...req.body,
      isActive: true,
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'subscription_plan_created',
      module: 'subscriptions',
      recordId: plan._id.toString(),
      recordRef: plan.code,
      newValues: {
        code: plan.code,
        workspaceType: plan.workspaceType,
        limits: plan.limits,
        isDefault: plan.isDefault,
      },
      req,
    });

    sendSuccess(res, plan, 201);
  })
);

// Update configurable subscription plan (Platform Super Admin ONLY)
router.put(
  '/plans/:id',
  requireSuperAdmin,
  validate({ body: updatePlanSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const plan = await SubscriptionPlan.findById(req.params.id);
    if (!plan) throw new NotFoundError('Subscription plan not found');

    const previousValues = {
      name: plan.name,
      limits: { ...plan.limits },
      rbacFeatures: { ...plan.rbacFeatures },
      isDefault: plan.isDefault,
      featuresCount: plan.features.length,
    };

    if (req.body.isDefault === true && !plan.isDefault) {
      await SubscriptionPlan.updateMany(
        { workspaceType: plan.workspaceType, isDefault: true, _id: { $ne: plan._id } },
        { $set: { isDefault: false } }
      );
    }

    if (req.body.name !== undefined) plan.name = req.body.name;
    if (req.body.description !== undefined) plan.description = req.body.description;
    if (req.body.features !== undefined) plan.features = req.body.features;
    if (req.body.enabledModules !== undefined) plan.enabledModules = req.body.enabledModules;
    if (req.body.limits) {
      plan.limits = { ...plan.limits, ...req.body.limits };
    }
    if (req.body.rbacFeatures) {
      plan.rbacFeatures = { ...plan.rbacFeatures, ...req.body.rbacFeatures };
    }
    if (req.body.isDefault !== undefined) plan.isDefault = req.body.isDefault;
    if (req.body.sortOrder !== undefined) plan.sortOrder = req.body.sortOrder;
    if (req.body.metadata !== undefined) plan.metadata = req.body.metadata;

    await plan.save();

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'subscription_plan_updated',
      module: 'subscriptions',
      recordId: plan._id.toString(),
      recordRef: plan.code,
      previousValues,
      newValues: {
        name: plan.name,
        limits: plan.limits,
        rbacFeatures: plan.rbacFeatures,
        isDefault: plan.isDefault,
      },
      req,
    });

    sendSuccess(res, plan);
  })
);

// Activate or safely deactivate a plan (Platform Super Admin ONLY; requires replacement plan if active workspaces use it)
router.patch(
  '/plans/:id/status',
  requireSuperAdmin,
  validate({ body: updatePlanStatusSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.body.isActive) {
      const result = await deactivateSubscriptionPlanSafely({
        planId: String(req.params.id),
        replacementPlanId: req.body.replacementPlanId,
        replacementPlanCode: req.body.replacementPlanCode,
        actorUserId: req.auth!.userId,
        actorEmail: req.auth!.email,
        req,
      });
      sendSuccess(res, result);
      return;
    }

    const plan = await SubscriptionPlan.findById(req.params.id);
    if (!plan) throw new NotFoundError('Subscription plan not found');
    const prev = { isActive: plan.isActive };
    plan.isActive = true;
    await plan.save();

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'subscription_plan_activated',
      module: 'subscriptions',
      recordId: plan._id.toString(),
      recordRef: plan.code,
      previousValues: prev,
      newValues: { isActive: true },
      req,
    });

    sendSuccess(res, { plan, reassignedCount: 0, replacementPlanCode: null });
  })
);

// Active workspace subscription summary (Available to authorized members/owners even if expired)
router.get(
  '/current',
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.auth!.organizationId!);
    if (!org) throw new NotFoundError('Workspace not found');

    const [subscription, usage] = await Promise.all([
      resolveWorkspaceSubscription(org),
      getWorkspaceUsageSummary(org._id),
    ]);

    sendSuccess(res, {
      organizationId: org._id,
      workspaceName: org.name,
      workspaceType: org.workspaceType,
      workspaceStatus: org.status,
      subscription,
      usage,
    });
  })
);

// Platform Super Admin inspection of workspace metadata, ownership, subscription & usage counts ONLY
// Strictly excludes personal financial transactions, expenses, incomes, and financial amounts.
router.get(
  '/workspaces/:orgId',
  requireSuperAdmin,
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.orgId);
    if (!org) throw new NotFoundError('Workspace not found');

    const [subscription, usage, ownerSummary] = await Promise.all([
      resolveWorkspaceSubscription(org),
      getWorkspaceUsageSummary(org._id),
      org.ownerUserId
        ? User.findById(org.ownerUserId).select('name email status primaryAccountType lastLoginAt')
        : Promise.resolve(null),
    ]);

    sendSuccess(res, {
      workspace: {
        _id: org._id,
        name: org.name,
        slug: org.slug,
        workspaceType: org.workspaceType,
        status: org.status,
        defaultCurrency: org.defaultCurrency,
        owner: ownerSummary,
      },
      subscription,
      usage,
    });
  })
);

// Platform Super Admin subscription assignment, renewal, custom limit override, or suspension
router.patch(
  '/workspaces/:orgId',
  requireSuperAdmin,
  validate({ body: updateWorkspaceSubSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.orgId);
    if (!org) throw new NotFoundError('Workspace not found');

    const result = await applyOrganizationSubscriptionUpdate({
      org,
      input: req.body,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      req,
    });

    const usage = await getWorkspaceUsageSummary(org._id);
    sendSuccess(res, {
      organization: result.organization,
      subscription: result.resolved,
      usage,
    });
  })
);

export default router;
