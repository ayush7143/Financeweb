import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  AuditLog,
  Employee,
  IOrganization,
  Invoice,
  Organization,
  PayrollRun,
  Role,
  SubscriptionPlan,
  User,
  UserMembership,
  Vendor,
} from '../../models';
import { authenticate, asyncHandler, requirePermission, requireSuperAdmin } from '../../middleware/auth';
import { uploadBrandImageMemory } from '../../middleware/upload';
import { removeOwnerImageAssets, saveOwnerImageAsset } from '../media/media.service';
import { validate } from '../../middleware/validate';
import { sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { ensureDefaultWorkflows } from '../approvals/approval.service';
import { DEFAULT_SUBSCRIPTION_PLANS } from '../../services/migration.service';
import {
  applyOrganizationSubscriptionUpdate,
  findMatchingSubscriptionPlan,
  getWorkspaceUsageSummary,
  resolveWorkspaceSubscription,
} from '../subscriptions/subscription.service';

const router = Router();

router.use(authenticate);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Platform Dashboard Analytics (Platform Super Admin ONLY; zero personal financial data)
router.get(
  '/platform/overview',
  requireSuperAdmin,
  asyncHandler(async (_req: Request, res: Response) => {
    const now = new Date();
    const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const [
      allOrgs,
      plans,
      totalMemberships,
    ] = await Promise.all([
      Organization.find()
        .select('name slug workspaceType status ownerUserId subscription createdAt')
        .sort({ createdAt: -1 })
        .lean(),
      SubscriptionPlan.find({ isActive: true }).select('code name workspaceType').lean(),
      UserMembership.countDocuments({ status: 'active' }),
    ]);

    const planNameMap = new Map<string, string>();
    for (const p of plans) {
      planNameMap.set(p.code, p.name);
    }
    for (const p of DEFAULT_SUBSCRIPTION_PLANS) {
      if (!planNameMap.has(p.code)) planNameMap.set(p.code, p.name);
    }

    let activeWorkspaces = 0;
    let suspendedWorkspaces = 0;
    let companyWorkspaces = 0;
    let personalWorkspaces = 0;
    let activeSubscriptions = 0;
    let trialSubscriptions = 0;
    let expiringSoonSubscriptions = 0;
    let expiredSubscriptions = 0;
    let suspendedSubscriptions = 0;

    const planCounts = new Map<
      string,
      { planCode: string; planName: string; workspaceType: string; count: number }
    >();

    for (const org of allOrgs) {
      const wsType = org.workspaceType || 'company';
      if (wsType === 'personal') personalWorkspaces += 1;
      else companyWorkspaces += 1;

      if (org.status === 'suspended') suspendedWorkspaces += 1;
      else activeWorkspaces += 1;

      const subStatus = org.subscription?.status || 'active';
      const expiresAt = org.subscription?.expiresAt ? new Date(org.subscription.expiresAt) : null;
      const isExpired = subStatus === 'expired' || (expiresAt !== null && expiresAt <= now);

      if (org.status === 'suspended' || subStatus === 'suspended') {
        suspendedSubscriptions += 1;
      } else if (isExpired) {
        expiredSubscriptions += 1;
      } else {
        if (subStatus === 'trial') trialSubscriptions += 1;
        else activeSubscriptions += 1;
        if (expiresAt && expiresAt > now && expiresAt <= in14Days) {
          expiringSoonSubscriptions += 1;
        }
      }

      const planCode =
        org.subscription?.plan || (wsType === 'personal' ? 'individual_standard' : 'enterprise');
      const key = `${wsType}:${planCode}`;
      const existing = planCounts.get(key) || {
        planCode,
        planName: planNameMap.get(planCode) || planCode,
        workspaceType: wsType === 'personal' ? 'individual' : 'business',
        count: 0,
      };
      existing.count += 1;
      planCounts.set(key, existing);
    }

    // 6-month growth buckets
    const growthBuckets: Array<{
      month: string;
      label: string;
      company: number;
      personal: number;
      total: number;
    }> = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      growthBuckets.push({ month: key, label, company: 0, personal: 0, total: 0 });
    }
    const bucketMap = new Map(growthBuckets.map((b) => [b.month, b]));

    for (const org of allOrgs) {
      const createdAt = (org as unknown as { createdAt?: Date }).createdAt;
      if (!createdAt || new Date(createdAt) < sixMonthsAgo) continue;
      const dt = new Date(createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (bucket) {
        if ((org.workspaceType || 'company') === 'personal') bucket.personal += 1;
        else bucket.company += 1;
        bucket.total += 1;
      }
    }

    sendSuccess(res, {
      totals: {
        totalWorkspaces: allOrgs.length,
        activeWorkspaces,
        suspendedWorkspaces,
        companyWorkspaces,
        personalWorkspaces,
        activeMemberships: totalMemberships,
        activeSubscriptions,
        trialSubscriptions,
        expiringSoonSubscriptions,
        expiredSubscriptions,
        suspendedSubscriptions,
      },
      planDistribution: Array.from(planCounts.values()).sort((a, b) => b.count - a.count),
      growthTrend: growthBuckets,
    });
  })
);

// Server-side filtered, sorted, paginated Platform Organization Directory (Platform Super Admin ONLY)
router.get(
  '/platform/directory',
  requireSuperAdmin,
  asyncHandler(async (req: Request, res: Response) => {
    const now = new Date();
    const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const workspaceType =
      req.query.workspaceType === 'company' || req.query.workspaceType === 'personal'
        ? req.query.workspaceType
        : 'all';
    const status =
      req.query.status === 'active' || req.query.status === 'suspended'
        ? req.query.status
        : 'all';
    const plan = typeof req.query.plan === 'string' ? req.query.plan.trim().toLowerCase() : '';
    const subscriptionStatus =
      typeof req.query.subscriptionStatus === 'string'
        ? req.query.subscriptionStatus.trim().toLowerCase()
        : 'all';
    const sortBy =
      req.query.sortBy === 'name' ||
      req.query.sortBy === 'status' ||
      req.query.sortBy === 'expiresAt' ||
      req.query.sortBy === 'createdAt'
        ? req.query.sortBy
        : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const conditions: Record<string, unknown>[] = [];
    if (workspaceType !== 'all') {
      conditions.push({ workspaceType });
    }
    if (status !== 'all') {
      conditions.push({ status });
    }
    if (plan) {
      conditions.push({ 'subscription.plan': plan });
    }
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      conditions.push({
        $or: [{ name: regex }, { slug: regex }, { email: regex }, { contactPerson: regex }],
      });
    }

    if (subscriptionStatus === 'expired') {
      conditions.push({
        status: { $ne: 'suspended' },
        $or: [
          { 'subscription.status': 'expired' },
          { 'subscription.expiresAt': { $lte: now } },
        ],
      });
    } else if (subscriptionStatus === 'expiring_soon') {
      conditions.push({
        status: 'active',
        'subscription.status': { $in: ['active', 'trial'] },
        'subscription.expiresAt': { $gt: now, $lte: in14Days },
      });
    } else if (subscriptionStatus === 'suspended') {
      conditions.push({
        $or: [{ status: 'suspended' }, { 'subscription.status': 'suspended' }],
      });
    } else if (subscriptionStatus === 'trial') {
      conditions.push({
        status: 'active',
        'subscription.status': 'trial',
        $or: [
          { 'subscription.expiresAt': null },
          { 'subscription.expiresAt': { $exists: false } },
          { 'subscription.expiresAt': { $gt: now } },
        ],
      });
    } else if (subscriptionStatus === 'active') {
      conditions.push({
        status: 'active',
        'subscription.status': 'active',
        $or: [
          { 'subscription.expiresAt': null },
          { 'subscription.expiresAt': { $exists: false } },
          { 'subscription.expiresAt': { $gt: now } },
        ],
      });
    }

    const filter = conditions.length > 0 ? { $and: conditions } : {};
    const sortField =
      sortBy === 'expiresAt'
        ? { 'subscription.expiresAt': sortOrder, createdAt: -1 }
        : { [sortBy]: sortOrder };

    const [orgs, total] = await Promise.all([
      Organization.find(filter)
        .sort(sortField as Record<string, 1 | -1>)
        .skip((page - 1) * limit)
        .limit(limit),
      Organization.countDocuments(filter),
    ]);

    const orgIds = orgs.map((o) => o._id);
    const ownerIds = orgs
      .map((o) => o.ownerUserId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));

    const [memberships, owners] = await Promise.all([
      UserMembership.find({ organizationId: { $in: orgIds } })
        .populate('userId', 'name email status')
        .populate('roleIds', 'slug name')
        .lean(),
      ownerIds.length > 0
        ? User.find({ _id: { $in: ownerIds } }).select('name email status').lean()
        : Promise.resolve([]),
    ]);

    const ownerById = new Map(owners.map((u) => [u._id.toString(), u]));
    const membersByOrg = new Map<
      string,
      Array<{
        status: string;
        user: { name?: string; email?: string; status?: string } | null;
        roles: Array<{ slug?: string; name?: string }>;
      }>
    >();

    for (const m of memberships) {
      const key = m.organizationId.toString();
      const arr = membersByOrg.get(key) || [];
      arr.push({
        status: m.status,
        user: (m.userId as unknown as { name?: string; email?: string; status?: string }) || null,
        roles: (m.roleIds as unknown as Array<{ slug?: string; name?: string }>) || [],
      });
      membersByOrg.set(key, arr);
    }

    const items = await Promise.all(
      orgs.map(async (org) => {
        const orgMembers = membersByOrg.get(org._id.toString()) || [];
        const activeMembersCount = orgMembers.filter((m) => m.status === 'active').length;
        const adminEntry =
          orgMembers.find((m) =>
            m.roles.some((r) => r.slug === 'company_super_admin' || r.slug === 'admin')
          ) || orgMembers[0];

        const ownerRecord = org.ownerUserId
          ? ownerById.get(org.ownerUserId.toString())
          : undefined;

        const primaryContact =
          org.workspaceType === 'personal'
            ? {
                name: ownerRecord?.name || adminEntry?.user?.name || org.name,
                email: ownerRecord?.email || adminEntry?.user?.email || org.email || '',
              }
            : {
                name:
                  adminEntry?.user?.name || org.contactPerson || 'Company Admin',
                email: adminEntry?.user?.email || org.email || '',
              };

        const subscriptionSummary = await resolveWorkspaceSubscription(org, now);

        return {
          _id: org._id,
          name: org.name,
          slug: org.slug,
          workspaceType: org.workspaceType || 'company',
          status: org.status,
          defaultCurrency: org.defaultCurrency,
          gstin: org.workspaceType === 'company' ? org.gstin : undefined,
          businessType: org.workspaceType === 'company' ? org.businessType : undefined,
          createdAt: (org as unknown as { createdAt?: Date }).createdAt,
          primaryContact,
          memberCount: activeMembersCount,
          totalMembers: orgMembers.length,
          subscription: subscriptionSummary,
        };
      })
    );

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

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
  contactPerson: z.string().max(100).trim().optional(),
  phone: z.string().max(30).optional(),
  businessType: z.string().max(80).trim().optional(),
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
  planId: z.string().optional(),
  plan: z.string().trim().toLowerCase().min(2).max(60).default('enterprise'),
  maxUsers: z.coerce.number().int().positive().optional(),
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

    const matchedPlan = await findMatchingSubscriptionPlan({
      planId: req.body.planId,
      planCode: req.body.plan,
      orgWorkspaceType: 'company',
      requireActive: true,
    });
    const fallbackPlan = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.code === req.body.plan);
    if (!matchedPlan && !fallbackPlan) {
      throw new NotFoundError(`Active business subscription plan "${req.body.plan}" not found`);
    }

    const planCode = matchedPlan?.code || fallbackPlan!.code;
    const defaultMaxUsers = matchedPlan?.limits.maxUsers ?? fallbackPlan!.limits.maxUsers;
    const effectiveMaxUsers = req.body.maxUsers ?? defaultMaxUsers;

    const org = await Organization.create({
      ...req.body,
      workspaceType: 'company',
      ownerUserId: null,
      email: req.body.email || undefined,
      slug,
      status: 'active',
      planId: matchedPlan?._id || null,
      subscription: {
        plan: planCode,
        status: 'active',
        maxUsers: effectiveMaxUsers,
        licenseKey: `LIC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        customLimits:
          req.body.maxUsers !== undefined && req.body.maxUsers !== defaultMaxUsers
            ? { maxUsers: req.body.maxUsers }
            : undefined,
      },
      createdBy: req.auth!.userId,
    });

    await ensureDefaultWorkflows(org._id, req.auth!.userId);

    const [companySuperAdminRole, legacyAdminRole] = await Promise.all([
      Role.findOne({ slug: 'company_super_admin', organizationId: null }),
      Role.findOne({ slug: 'admin', organizationId: null }),
    ]);
    const initialRole = companySuperAdminRole || legacyAdminRole;
    if (initialRole) {
      await UserMembership.updateOne(
        { userId: req.auth!.userId, organizationId: org._id },
        {
          $setOnInsert: {
            roleIds: [initialRole._id],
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

// Full organization / workspace details (Strictly respects personal financial privacy & tenant boundaries)
router.get(
  '/:id/details',
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');

    const isPersonal = org.workspaceType === 'personal';

    if (!req.auth!.isSuperAdmin) {
      if (isPersonal) {
        if (!org.ownerUserId || !org.ownerUserId.equals(req.auth!.userId)) {
          throw new ForbiddenError('Personal workspace is private to its owner');
        }
      } else {
        const hasOrgPerm =
          req.auth!.access.permissions.includes('organizations:read') ||
          req.auth!.access.permissions.includes('settings:read');
        if (!hasOrgPerm || req.auth!.organizationId !== org._id.toString()) {
          throw new ForbiddenError('Cannot access details of another organization');
        }
      }
    }

    const [subscription, usage, ownerSummary, memberships, recentAdminAudit] = await Promise.all([
      resolveWorkspaceSubscription(org),
      getWorkspaceUsageSummary(org._id),
      org.ownerUserId
        ? User.findById(org.ownerUserId).select(
            'name email status primaryAccountType authProvider lastLoginAt'
          )
        : Promise.resolve(null),
      UserMembership.find({ organizationId: org._id })
        .populate('userId', 'name email status authProvider lastLoginAt')
        .populate('roleIds', 'name slug workspaceScope')
        .sort({ isDefault: -1, createdAt: 1 })
        .lean(),
      AuditLog.find({
        organizationId: org._id,
        module: { $in: ['organizations', 'subscriptions'] },
      })
        .select('action module userEmail recordRef previousValues newValues createdAt')
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
    ]);

    const companyCounts = isPersonal
      ? null
      : await Promise.all([
          Vendor.countDocuments({ organizationId: org._id }),
          Invoice.countDocuments({ organizationId: org._id }),
          PayrollRun.countDocuments({ organizationId: org._id }),
        ]).then(([vendors, invoices, payrollRuns]) => ({ vendors, invoices, payrollRuns }));

    const sanitizedMembers = memberships
      .filter((m) => m.userId)
      .map((m) => {
        const u = m.userId as unknown as {
          _id: unknown;
          name: string;
          email: string;
          status: string;
          authProvider?: string;
          lastLoginAt?: Date;
        };
        const roles = (
          m.roleIds as unknown as Array<{ _id: unknown; name: string; slug: string }>
        ).map((r) => ({ _id: r._id, name: r.name, slug: r.slug }));

        return {
          membershipId: m._id,
          userId: u._id,
          name: u.name,
          email: u.email,
          userStatus: u.status,
          authProvider: u.authProvider,
          lastLoginAt: u.lastLoginAt || null,
          membershipStatus: m.status,
          department: isPersonal ? undefined : m.department,
          isDefault: m.isDefault,
          roles,
        };
      });

    sendSuccess(res, {
      workspace: {
        _id: org._id,
        name: org.name,
        slug: org.slug,
        workspaceType: org.workspaceType || 'company',
        status: org.status,
        logoUrl: isPersonal ? undefined : org.logoUrl,
        email: org.email,
        contactPerson: isPersonal ? undefined : org.contactPerson,
        phone: isPersonal ? undefined : org.phone,
        businessType: isPersonal ? undefined : org.businessType,
        gstin: isPersonal ? undefined : org.gstin,
        pan: isPersonal ? undefined : org.pan,
        stateCode: isPersonal ? undefined : org.stateCode,
        address: isPersonal ? undefined : org.address,
        defaultCurrency: org.defaultCurrency,
        fiscalYearStartMonth: org.fiscalYearStartMonth,
        createdAt: (org as unknown as { createdAt?: Date }).createdAt,
      },
      owner: ownerSummary,
      members: sanitizedMembers,
      subscription,
      usage,
      companyCounts,
      privacyNotice: isPersonal
        ? 'Personal financial transactions, income, expenses, budgets, and reports remain strictly private and are hidden from Platform Administration.'
        : null,
      recentAdminAudit,
    });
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
    if (
      org.workspaceType === 'personal' &&
      !req.auth!.isSuperAdmin &&
      (!org.ownerUserId || !org.ownerUserId.equals(req.auth!.userId))
    ) {
      throw new ForbiddenError('Personal workspace is private to its owner');
    }
    sendSuccess(res, org);
  })
);

router.post(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  uploadBrandImageMemory.single('logo'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Company logo image file is required');
    }
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    const { url, asset } = await saveOwnerImageAsset({
      ownerType: 'organization',
      ownerId: org._id,
      file: req.file,
      uploadedBy: req.auth!.userId,
    });

    org.logoUrl = url;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_updated',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: {
        logoUrl: url,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
      },
      req,
    });

    sendSuccess(res, org);
  })
);

router.delete(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    await removeOwnerImageAssets('organization', org._id);
    org.logoUrl = undefined;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_removed',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: { logoUrl: null },
      req,
    });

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

router.post(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  uploadBrandImageMemory.single('logo'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Company logo image file is required');
    }
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    const { url, asset } = await saveOwnerImageAsset({
      ownerType: 'organization',
      ownerId: org._id,
      file: req.file,
      uploadedBy: req.auth!.userId,
    });

    org.logoUrl = url;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_updated',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: {
        logoUrl: url,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
      },
      req,
    });

    sendSuccess(res, org);
  })
);

router.delete(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    await removeOwnerImageAssets('organization', org._id);
    org.logoUrl = undefined;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_removed',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: { logoUrl: null },
      req,
    });

    sendSuccess(res, org);
  })
);

const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z
    .string({ required_error: 'Administrative reason is required' })
    .trim()
    .min(5, 'Administrative reason must be at least 5 characters')
    .max(300, 'Reason must be at most 300 characters'),
  confirmName: z
    .string({ required_error: 'Workspace name confirmation is required' })
    .trim()
    .min(1, 'Please type the target workspace name to confirm'),
});

router.patch(
  '/:id/status',
  requireSuperAdmin,
  validate({ body: updateStatusSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');

    if (req.body.confirmName.trim().toLowerCase() !== org.name.trim().toLowerCase()) {
      throw new BadRequestError(
        `Confirmation mismatch: please enter exact workspace name "${org.name}" to prevent accidental changes`
      );
    }

    const prevStatus = org.status;
    org.status = req.body.status;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: org.status === 'suspended' ? 'organization_suspended' : 'organization_activated',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { status: prevStatus },
      newValues: {
        status: org.status,
        workspaceType: org.workspaceType,
        reason: req.body.reason,
      },
      req,
    });

    sendSuccess(res, org);
  })
);

router.post(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  uploadBrandImageMemory.single('logo'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Company logo image file is required');
    }
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    const { url, asset } = await saveOwnerImageAsset({
      ownerType: 'organization',
      ownerId: org._id,
      file: req.file,
      uploadedBy: req.auth!.userId,
    });

    org.logoUrl = url;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_updated',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: {
        logoUrl: url,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
      },
      req,
    });

    sendSuccess(res, org);
  })
);

router.delete(
  '/:id/logo',
  requirePermission(['organizations:update', 'organizations:manage', 'settings:manage']),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth!.isSuperAdmin && req.auth!.organizationId !== req.params.id) {
      throw new ForbiddenError('Cannot modify another organization logo');
    }
    const org = await Organization.findById(req.params.id);
    if (!org) throw new NotFoundError('Organization not found');
    if (org.workspaceType === 'personal') {
      throw new ForbiddenError('Personal workspaces do not support company logos');
    }

    const prevLogo = org.logoUrl || null;
    await removeOwnerImageAssets('organization', org._id);
    org.logoUrl = undefined;
    await org.save();

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'organization_logo_removed',
      module: 'organizations',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { logoUrl: prevLogo },
      newValues: { logoUrl: null },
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
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const org = (await Organization.findById(req.params.id)) as IOrganization | null;
    if (!org) throw new NotFoundError('Organization not found');

    const { organization } = await applyOrganizationSubscriptionUpdate({
      org,
      input: req.body,
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      req,
    });

    sendSuccess(res, organization);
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
