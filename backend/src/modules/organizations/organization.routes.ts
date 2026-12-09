import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Organization, UserMembership, Role } from '../../models';
import { authenticate, asyncHandler, requirePermission, requireSuperAdmin } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { NotFoundError, ForbiddenError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { ensureDefaultWorkflows } from '../approvals/approval.service';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (req.auth!.isSuperAdmin) {
      const orgs = await Organization.find().sort({ createdAt: -1 });
      sendSuccess(res, orgs);
      return;
    }

    const memberships = await UserMembership.find({
      userId: req.auth!.userId,
      status: 'active',
    }).select('organizationId');
    const orgIds = memberships.map((m) => m.organizationId);
    const orgs = await Organization.find({ _id: { $in: orgIds } }).sort({ createdAt: -1 });
    sendSuccess(res, orgs);
  })
);

const createOrgSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(30).optional(),
  gstin: z.string().max(20).optional(),
  pan: z.string().max(20).optional(),
  stateCode: z.string().max(5).default('27'),
  defaultCurrency: z.string().length(3).default('INR'),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).default(4),
  address: z
    .object({
      line1: z.string().optional(),
      line2: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postalCode: z.string().optional(),
      country: z.string().optional(),
    })
    .optional(),
  plan: z.enum(['starter', 'growth', 'enterprise']).default('enterprise'),
  maxUsers: z.coerce.number().int().positive().default(100),
});

router.post(
  '/',
  requireSuperAdmin,
  validate({ body: createOrgSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const baseSlug = req.body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

    const org = await Organization.create({
      ...req.body,
      email: req.body.email || undefined,
      slug,
      status: 'active',
      subscription: {
        plan: req.body.plan,
        status: 'active',
        maxUsers: req.body.maxUsers,
        licenseKey: `LIC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      },
      createdBy: req.auth!.userId,
    });

    await ensureDefaultWorkflows(org._id, req.auth!.userId);

    const adminRole = await Role.findOne({ slug: 'admin', organizationId: null });
    if (adminRole) {
      await UserMembership.updateOne(
        { userId: req.auth!.userId, organizationId: org._id },
        {
          $setOnInsert: {
            roleIds: [adminRole._id],
            isDefault: false,
            status: 'active',
            assignedBy: req.auth!.userId,
          },
        },
        { upsert: true }
      );
    }

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_created',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      newValues: { name: org.name, slug: org.slug },
      req,
    });

    sendSuccess(res, org, 201);
  })
);

router.get(
  '/:id',
  requirePermission(['organizations:read', 'settings:read']),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot access another organization');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    sendSuccess(res, org);
  })
);

router.put(
  '/:id',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal' && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Company organization endpoint cannot modify a personal workspace');
    }

    const prev = { name: org.name, gstin: org.gstin, defaultCurrency: org.defaultCurrency };
    const allowedFields = [
      'name',
      'email',
      'phone',
      'gstin',
      'pan',
      'stateCode',
      'address',
      'defaultCurrency',
      'fiscalYearStartMonth',
      'taxConfig',
    ] as const;

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        (org as unknown as Record<string, unknown>)[field] = req.body[field];
      }
    }
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_updated',
      module: 'organizations',
      recordId: org._id.toString(),
      previousValues: prev,
      newValues: { name: org.name, gstin: org.gstin, defaultCurrency: org.defaultCurrency },
      req,
    });

    sendSuccess(res, org);
  })
);

router.patch(
  '/:id/status',
  requireSuperAdmin,
  validate({ body: z.object({ status: z.enum(['active', 'suspended']) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    const prevStatus = org.status;
    org.status = req.body.status;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_status_changed',
      module: 'organizations',
      recordId: org._id.toString(),
      previousValues: { status: prevStatus },
      newValues: { status: org.status },
      req,
    });

    sendSuccess(res, org);
  })
);

router.patch(
  '/:id/subscription',
  requireSuperAdmin,
  validate({
    body: z.object({
      plan: z.enum(['starter', 'growth', 'enterprise']).optional(),
      status: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
      maxUsers: z.coerce.number().int().positive().optional(),
      expiresAt: z.coerce.date().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');

    const prev = { ...org.subscription };
    if (req.body.plan) org.subscription.plan = req.body.plan;
    if (req.body.status) org.subscription.status = req.body.status;
    if (req.body.maxUsers) org.subscription.maxUsers = req.body.maxUsers;
    if (req.body.expiresAt) org.subscription.expiresAt = req.body.expiresAt;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'subscription_updated',
      module: 'subscriptions',
      recordId: org._id.toString(),
      previousValues: prev as unknown as Record<string, unknown>,
      newValues: org.subscription as unknown as Record<string, unknown>,
      req,
    });

    sendSuccess(res, org);
  })
);

router.delete(
  '/:id',
  requireSuperAdmin,
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findByIdAndDelete(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');

    await UserMembership.deleteMany({ organizationId: org._id });

    await recordAuditLog({
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_deleted',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      req,
    });

    sendSuccess(res, { message: 'Organization deleted' });
  })
);

export default router;
