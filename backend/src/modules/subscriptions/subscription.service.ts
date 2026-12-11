import { Request } from 'express';
import mongoose from 'mongoose';
import {
  Organization,
  IOrganization,
  WorkspaceType,
  SubscriptionPlan,
  ISubscriptionPlan,
  PlanWorkspaceType,
  UserMembership,
  Employee,
  Expense,
  Income,
} from '../../models';
import { DEFAULT_SUBSCRIPTION_PLANS } from '../../services/migration.service';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export interface SubscriptionLimitsShape {
  maxUsers: number;
  maxEmployees: number;
  maxMonthlyTransactions: number | null;
  storageQuotaMb: number;
}

export interface SubscriptionOverridesShape {
  maxUsers: number | null;
  maxEmployees: number | null;
  maxMonthlyTransactions: number | null;
  storageQuotaMb: number | null;
}

export type RenewalStatus = 'active' | 'trial' | 'expiring_soon' | 'expired' | 'suspended';

export interface ResolvedSubscriptionSummary {
  planId: string | null;
  planCode: string;
  planName: string;
  planWorkspaceType: PlanWorkspaceType;
  orgWorkspaceType: WorkspaceType;
  rawStatus: 'active' | 'trial' | 'suspended' | 'expired';
  effectiveStatus: 'active' | 'trial' | 'suspended' | 'expired';
  renewalStatus: RenewalStatus;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isWriteBlocked: boolean;
  expiresAt: Date | null;
  lastRenewedAt: Date | null;
  daysRemaining: number | null;
  licenseKey: string;
  planDefaults: SubscriptionLimitsShape;
  overrides: SubscriptionOverridesShape;
  effectiveLimits: SubscriptionLimitsShape;
  enabledModules: string[];
  features: string[];
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  notes: string | null;
}

export interface WorkspaceUsageSummary {
  activeUsers: number;
  totalMembers: number;
  employees: number;
  monthlyTransactions: number;
}

/**
 * Canonical single mapping between Organization workspaceType ('personal' | 'company')
 * and SubscriptionPlan workspaceType ('individual' | 'business').
 */
export function toPlanWorkspaceType(orgWorkspaceType: WorkspaceType): PlanWorkspaceType {
  return orgWorkspaceType === 'personal' ? 'individual' : 'business';
}

export function toOrgWorkspaceType(planWorkspaceType: PlanWorkspaceType): WorkspaceType {
  return planWorkspaceType === 'individual' ? 'personal' : 'company';
}

export function normalizePlanCodeFallback(org: Pick<IOrganization, 'workspaceType' | 'subscription'>): string {
  const raw = org.subscription?.plan?.toLowerCase().trim();
  if (raw) return raw;
  return org.workspaceType === 'personal' ? 'individual_standard' : 'enterprise';
}

export async function findMatchingSubscriptionPlan(options: {
  planId?: string | mongoose.Types.ObjectId | null;
  planCode?: string | null;
  orgWorkspaceType?: WorkspaceType;
  requireActive?: boolean;
}): Promise<ISubscriptionPlan | null> {
  const { planId, planCode, orgWorkspaceType, requireActive = false } = options;
  const activeFilter = requireActive ? { isActive: true } : {};

  let plan: ISubscriptionPlan | null = null;
  if (planId && mongoose.isValidObjectId(planId)) {
    plan = await SubscriptionPlan.findOne({ _id: planId, ...activeFilter });
  }
  if (!plan && planCode) {
    plan = await SubscriptionPlan.findOne({
      code: planCode.toLowerCase().trim(),
      ...activeFilter,
    });
  }

  if (plan && orgWorkspaceType) {
    const expectedType = toPlanWorkspaceType(orgWorkspaceType);
    if (plan.workspaceType !== expectedType) {
      throw new BadRequestError(
        `Plan "${plan.code}" is scoped for "${plan.workspaceType}" and cannot be assigned to a "${orgWorkspaceType}" workspace`
      );
    }
  }

  return plan;
}

export async function resolveWorkspaceSubscription(
  org: IOrganization,
  now = new Date()
): Promise<ResolvedSubscriptionSummary> {
  const orgWorkspaceType: WorkspaceType = org.workspaceType || 'company';
  const expectedPlanType = toPlanWorkspaceType(orgWorkspaceType);
  const fallbackCode = normalizePlanCodeFallback(org);

  let planDoc: ISubscriptionPlan | null = null;
  if (org.planId) {
    planDoc = await SubscriptionPlan.findById(org.planId);
  }
  if (!planDoc) {
    planDoc =
      (await SubscriptionPlan.findOne({ code: fallbackCode, workspaceType: expectedPlanType })) ||
      (await SubscriptionPlan.findOne({
        workspaceType: expectedPlanType,
        isDefault: true,
        isActive: true,
      }));
  }

  const seededFallback =
    DEFAULT_SUBSCRIPTION_PLANS.find(
      (p) => p.code === fallbackCode && p.workspaceType === expectedPlanType
    ) ||
    DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.workspaceType === expectedPlanType && p.isDefault) ||
    DEFAULT_SUBSCRIPTION_PLANS[0];

  const planDefaults: SubscriptionLimitsShape = {
    maxUsers: planDoc?.limits?.maxUsers ?? seededFallback.limits.maxUsers,
    maxEmployees: planDoc?.limits?.maxEmployees ?? seededFallback.limits.maxEmployees,
    maxMonthlyTransactions:
      planDoc?.limits?.maxMonthlyTransactions !== undefined
        ? planDoc.limits.maxMonthlyTransactions
        : seededFallback.limits.maxMonthlyTransactions,
    storageQuotaMb: planDoc?.limits?.storageQuotaMb ?? seededFallback.limits.storageQuotaMb,
  };

  const rawCustom = org.subscription?.customLimits;
  const legacyMaxUsersOverride =
    rawCustom?.maxUsers !== undefined && rawCustom?.maxUsers !== null
      ? rawCustom.maxUsers
      : org.subscription?.maxUsers && org.subscription.maxUsers !== planDefaults.maxUsers
        ? org.subscription.maxUsers
        : null;

  const overrides: SubscriptionOverridesShape = {
    maxUsers: legacyMaxUsersOverride,
    maxEmployees:
      rawCustom?.maxEmployees !== undefined && rawCustom?.maxEmployees !== null
        ? rawCustom.maxEmployees
        : null,
    maxMonthlyTransactions:
      rawCustom?.maxMonthlyTransactions !== undefined && rawCustom?.maxMonthlyTransactions !== null
        ? rawCustom.maxMonthlyTransactions
        : null,
    storageQuotaMb:
      rawCustom?.storageQuotaMb !== undefined && rawCustom?.storageQuotaMb !== null
        ? rawCustom.storageQuotaMb
        : null,
  };

  const effectiveLimits: SubscriptionLimitsShape = {
    maxUsers: overrides.maxUsers ?? planDefaults.maxUsers,
    maxEmployees: overrides.maxEmployees ?? planDefaults.maxEmployees,
    maxMonthlyTransactions:
      overrides.maxMonthlyTransactions ?? planDefaults.maxMonthlyTransactions,
    storageQuotaMb: overrides.storageQuotaMb ?? planDefaults.storageQuotaMb,
  };

  const rawStatus = org.subscription?.status || 'active';
  const expiresAt = org.subscription?.expiresAt ? new Date(org.subscription.expiresAt) : null;
  const isExpiredByDate = expiresAt !== null && expiresAt.getTime() <= now.getTime();
  const isExpired = rawStatus === 'expired' || isExpiredByDate;

  let effectiveStatus: 'active' | 'trial' | 'suspended' | 'expired' = rawStatus;
  if (org.status === 'suspended' || rawStatus === 'suspended') {
    effectiveStatus = 'suspended';
  } else if (isExpired) {
    effectiveStatus = 'expired';
  }

  let daysRemaining: number | null = null;
  if (expiresAt) {
    const diffMs = expiresAt.getTime() - now.getTime();
    daysRemaining = diffMs <= 0 ? 0 : Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  }

  const isExpiringSoon =
    !isExpired &&
    effectiveStatus !== 'suspended' &&
    daysRemaining !== null &&
    daysRemaining <= 14;

  const renewalStatus: RenewalStatus =
    effectiveStatus === 'suspended'
      ? 'suspended'
      : effectiveStatus === 'expired'
        ? 'expired'
        : isExpiringSoon
          ? 'expiring_soon'
          : effectiveStatus === 'trial'
            ? 'trial'
            : 'active';

  const isWriteBlocked = effectiveStatus === 'expired' || effectiveStatus === 'suspended';

  return {
    planId: planDoc?._id ? planDoc._id.toString() : org.planId ? org.planId.toString() : null,
    planCode: planDoc?.code || fallbackCode,
    planName: planDoc?.name || seededFallback.name,
    planWorkspaceType: expectedPlanType,
    orgWorkspaceType,
    rawStatus,
    effectiveStatus,
    renewalStatus,
    isExpired,
    isExpiringSoon,
    isWriteBlocked,
    expiresAt,
    lastRenewedAt: org.subscription?.lastRenewedAt ? new Date(org.subscription.lastRenewedAt) : null,
    daysRemaining,
    licenseKey: org.subscription?.licenseKey || '',
    planDefaults,
    overrides,
    effectiveLimits,
    enabledModules: planDoc?.enabledModules || seededFallback.enabledModules,
    features: planDoc?.features || seededFallback.features,
    rbacFeatures: planDoc?.rbacFeatures || seededFallback.rbacFeatures,
    notes: org.subscription?.notes || null,
  };
}

/**
 * Returns aggregate numeric counts ONLY for workspace usage & limit enforcement.
 * Never returns personal transaction details, descriptions, or financial amounts.
 */
export async function getWorkspaceUsageSummary(
  organizationId: string | mongoose.Types.ObjectId
): Promise<WorkspaceUsageSummary> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [activeUsers, totalMembers, employees, monthExpensesCount, monthIncomesCount] =
    await Promise.all([
      UserMembership.countDocuments({ organizationId, status: 'active' }),
      UserMembership.countDocuments({ organizationId }),
      Employee.countDocuments({ organizationId }),
      Expense.countDocuments({
        organizationId,
        createdAt: { $gte: monthStart, $lt: nextMonthStart },
      }),
      Income.countDocuments({
        organizationId,
        createdAt: { $gte: monthStart, $lt: nextMonthStart },
      }),
    ]);

  return {
    activeUsers,
    totalMembers,
    employees,
    monthlyTransactions: monthExpensesCount + monthIncomesCount,
  };
}

export interface UpdateOrgSubscriptionInput {
  planId?: string;
  plan?: string;
  status?: 'active' | 'trial' | 'suspended' | 'expired';
  maxUsers?: number;
  customLimits?: {
    maxUsers?: number | null;
    maxEmployees?: number | null;
    maxMonthlyTransactions?: number | null;
    storageQuotaMb?: number | null;
  };
  clearCustomLimits?: boolean;
  expiresAt?: Date;
  renewDays?: number;
  notes?: string;
}

export async function applyOrganizationSubscriptionUpdate(params: {
  org: IOrganization;
  input: UpdateOrgSubscriptionInput;
  actorUserId: string;
  actorEmail: string;
  req?: Request;
}): Promise<{ organization: IOrganization; resolved: ResolvedSubscriptionSummary }> {
  const { org, input, actorUserId, actorEmail, req } = params;
  const orgWorkspaceType: WorkspaceType = org.workspaceType || 'company';

  const prevSnapshot = {
    planId: org.planId ? org.planId.toString() : null,
    plan: org.subscription.plan,
    status: org.subscription.status,
    maxUsers: org.subscription.maxUsers,
    customLimits: org.subscription.customLimits || null,
    expiresAt: org.subscription.expiresAt || null,
    notes: org.subscription.notes || null,
  };

  let targetPlan: ISubscriptionPlan | null = null;
  if (input.planId || input.plan) {
    targetPlan = await findMatchingSubscriptionPlan({
      planId: input.planId,
      planCode: input.plan,
      orgWorkspaceType,
      requireActive: true,
    });
    if (!targetPlan) {
      throw new NotFoundError(
        `Active ${toPlanWorkspaceType(orgWorkspaceType)} subscription plan not found`
      );
    }
    org.planId = targetPlan._id;
    org.subscription.plan = targetPlan.code;

    // Switching plans adopts new plan defaults unless explicit custom overrides are preserved or provided
    if (input.clearCustomLimits) {
      org.subscription.customLimits = {
        maxUsers: null,
        maxEmployees: null,
        maxMonthlyTransactions: null,
        storageQuotaMb: null,
      };
    }
    if (!input.customLimits?.maxUsers && input.maxUsers === undefined) {
      org.subscription.maxUsers =
        org.subscription.customLimits?.maxUsers ?? targetPlan.limits.maxUsers;
    }
  } else if (org.planId) {
    targetPlan = await SubscriptionPlan.findById(org.planId);
  }

  if (input.clearCustomLimits) {
    org.subscription.customLimits = {
      maxUsers: null,
      maxEmployees: null,
      maxMonthlyTransactions: null,
      storageQuotaMb: null,
    };
    if (targetPlan) {
      org.subscription.maxUsers = targetPlan.limits.maxUsers;
    }
  }

  if (input.customLimits) {
    const existingOverrides = org.subscription.customLimits || {};
    org.subscription.customLimits = {
      maxUsers:
        input.customLimits.maxUsers !== undefined
          ? input.customLimits.maxUsers
          : existingOverrides.maxUsers ?? null,
      maxEmployees:
        input.customLimits.maxEmployees !== undefined
          ? input.customLimits.maxEmployees
          : existingOverrides.maxEmployees ?? null,
      maxMonthlyTransactions:
        input.customLimits.maxMonthlyTransactions !== undefined
          ? input.customLimits.maxMonthlyTransactions
          : existingOverrides.maxMonthlyTransactions ?? null,
      storageQuotaMb:
        input.customLimits.storageQuotaMb !== undefined
          ? input.customLimits.storageQuotaMb
          : existingOverrides.storageQuotaMb ?? null,
    };
    if (input.customLimits.maxUsers !== undefined) {
      org.subscription.maxUsers =
        input.customLimits.maxUsers ?? targetPlan?.limits.maxUsers ?? org.subscription.maxUsers;
    }
  }

  if (input.maxUsers !== undefined) {
    org.subscription.maxUsers = input.maxUsers;
    org.subscription.customLimits = {
      ...(org.subscription.customLimits || {}),
      maxUsers:
        targetPlan && input.maxUsers === targetPlan.limits.maxUsers ? null : input.maxUsers,
    };
  }

  if (input.status !== undefined) {
    org.subscription.status = input.status;
  }

  if (input.expiresAt !== undefined) {
    org.subscription.expiresAt = input.expiresAt;
    org.subscription.lastRenewedAt = new Date();
  } else if (input.renewDays !== undefined) {
    const baseTime =
      org.subscription.expiresAt && org.subscription.expiresAt.getTime() > Date.now()
        ? org.subscription.expiresAt.getTime()
        : Date.now();
    org.subscription.expiresAt = new Date(baseTime + input.renewDays * 24 * 60 * 60 * 1000);
    org.subscription.lastRenewedAt = new Date();
    if (!input.status && (org.subscription.status === 'expired' || org.subscription.status === 'trial')) {
      org.subscription.status = 'active';
    }
  }

  if (input.notes !== undefined) {
    org.subscription.notes = input.notes.trim() || undefined;
  }

  await org.save();

  const resolved = await resolveWorkspaceSubscription(org);
  const actionType =
    input.renewDays !== undefined || input.expiresAt !== undefined
      ? 'subscription_renewed'
      : input.status === 'suspended'
        ? 'subscription_suspended'
        : input.customLimits || input.maxUsers !== undefined || input.clearCustomLimits
          ? 'subscription_override_updated'
          : 'subscription_updated';

  await recordAuditLog({
    organizationId: org._id,
    userId: actorUserId,
    userEmail: actorEmail,
    action: actionType,
    module: 'subscriptions',
    recordId: org._id.toString(),
    recordRef: org.name,
    previousValues: prevSnapshot,
    newValues: {
      planId: org.planId ? org.planId.toString() : null,
      plan: org.subscription.plan,
      status: org.subscription.status,
      maxUsers: org.subscription.maxUsers,
      customLimits: org.subscription.customLimits || null,
      expiresAt: org.subscription.expiresAt || null,
      notes: org.subscription.notes || null,
    },
    req,
  });

  return { organization: org, resolved };
}

export async function deactivateSubscriptionPlanSafely(params: {
  planId: string;
  replacementPlanId?: string;
  replacementPlanCode?: string;
  actorUserId: string;
  actorEmail: string;
  req?: Request;
}): Promise<{ plan: ISubscriptionPlan; reassignedCount: number; replacementPlanCode: string | null }> {
  const { planId, replacementPlanId, replacementPlanCode, actorUserId, actorEmail, req } = params;
  const plan = await SubscriptionPlan.findById(planId);
  if (!plan) throw new NotFoundError('Subscription plan not found');

  const assignedFilter = {
    $or: [{ planId: plan._id }, { 'subscription.plan': plan.code }],
  };
  const assignedWorkspacesCount = await Organization.countDocuments({
    ...assignedFilter,
    status: 'active',
  });

  if (assignedWorkspacesCount > 0 && !replacementPlanId && !replacementPlanCode) {
    throw new ConflictError(
      `Cannot deactivate plan "${plan.code}" while ${assignedWorkspacesCount} active workspace(s) depend on it. Provide replacementPlanId or replacementPlanCode to reassign them safely.`
    );
  }

  let replacement: ISubscriptionPlan | null = null;
  if (replacementPlanId || replacementPlanCode) {
    replacement = await findMatchingSubscriptionPlan({
      planId: replacementPlanId,
      planCode: replacementPlanCode,
      requireActive: true,
    });
    if (!replacement || replacement._id.equals(plan._id)) {
      throw new BadRequestError('A valid different active replacement plan is required');
    }
    if (replacement.workspaceType !== plan.workspaceType) {
      throw new BadRequestError(
        `Replacement plan "${replacement.code}" must match workspaceType "${plan.workspaceType}"`
      );
    }
  }

  if (plan.isDefault && !replacement) {
    throw new ConflictError(
      'Cannot deactivate the default plan for a tier without specifying an active replacement plan'
    );
  }

  let reassignedCount = 0;
  if (replacement && assignedWorkspacesCount > 0) {
    const affectedOrgs = await Organization.find(assignedFilter);
    for (const org of affectedOrgs) {
      org.planId = replacement._id;
      org.subscription.plan = replacement.code;
      if (!org.subscription.customLimits?.maxUsers) {
        org.subscription.maxUsers = replacement.limits.maxUsers;
      }
      await org.save();
      reassignedCount += 1;

      await recordAuditLog({
        organizationId: org._id,
        userId: actorUserId,
        userEmail: actorEmail,
        action: 'subscription_plan_reassigned',
        module: 'subscriptions',
        recordId: org._id.toString(),
        recordRef: org.name,
        previousValues: { planId: plan._id.toString(), plan: plan.code },
        newValues: { planId: replacement._id.toString(), plan: replacement.code },
        req,
      });
    }
  }

  if (plan.isDefault && replacement) {
    plan.isDefault = false;
    replacement.isDefault = true;
    await replacement.save();
  }

  plan.isActive = false;
  await plan.save();

  await recordAuditLog({
    userId: actorUserId,
    userEmail: actorEmail,
    action: 'subscription_plan_deactivated',
    module: 'subscriptions',
    recordId: plan._id.toString(),
    recordRef: plan.code,
    previousValues: { isActive: true, assignedWorkspacesCount },
    newValues: {
      isActive: false,
      reassignedCount,
      replacementPlanCode: replacement?.code || null,
    },
    req,
  });

  return {
    plan,
    reassignedCount,
    replacementPlanCode: replacement?.code || null,
  };
}

export interface PublicPlanPricingSummary {
  isConfigured: boolean;
  isFree: boolean;
  currency: string | null;
  price: number | null;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  billingPeriod: 'monthly' | 'yearly' | null;
}

export interface PublicSubscriptionPlanSummary {
  id: string;
  code: string;
  name: string;
  workspaceType: PlanWorkspaceType;
  description: string;
  features: string[];
  enabledModules: string[];
  limits: SubscriptionLimitsShape;
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  isDefault: boolean;
  recommended: boolean;
  sortOrder: number;
  pricing: PublicPlanPricingSummary;
}

function toOptionalNonNegativeNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val;
  }
  return null;
}

function extractPublicPricing(metadata?: Record<string, unknown> | null): PublicPlanPricingSummary {
  const meta = metadata && typeof metadata === 'object' ? metadata : {};
  const monthlyPrice = toOptionalNonNegativeNumber(meta.monthlyPrice);
  const yearlyPrice = toOptionalNonNegativeNumber(meta.yearlyPrice);
  const price = toOptionalNonNegativeNumber(meta.price) ?? monthlyPrice ?? yearlyPrice;
  const currency =
    typeof meta.currency === 'string' && meta.currency.trim()
      ? meta.currency.trim().toUpperCase().slice(0, 6)
      : null;
  const billingPeriod =
    meta.billingPeriod === 'monthly' || meta.billingPeriod === 'yearly'
      ? meta.billingPeriod
      : monthlyPrice !== null
        ? 'monthly'
        : yearlyPrice !== null
          ? 'yearly'
          : null;
  const isFree =
    meta.isFree === true ||
    price === 0 ||
    (monthlyPrice === 0 && (yearlyPrice === null || yearlyPrice === 0));
  const isConfigured = isFree || price !== null || monthlyPrice !== null || yearlyPrice !== null;

  return {
    isConfigured,
    isFree,
    currency,
    price,
    monthlyPrice,
    yearlyPrice,
    billingPeriod,
  };
}

/**
 * Returns sanitized, read-only public subscription plan catalog entries.
 * Never returns inactive plans, internal metadata keys, or tenant/billing records.
 */
export async function listPublicSubscriptionPlans(
  workspaceType?: PlanWorkspaceType
): Promise<PublicSubscriptionPlanSummary[]> {
  const filter: Record<string, unknown> = { isActive: true };
  if (workspaceType === 'individual' || workspaceType === 'business') {
    filter.workspaceType = workspaceType;
  }

  const docs = await SubscriptionPlan.find(filter)
    .sort({ workspaceType: 1, sortOrder: 1, name: 1 })
    .lean();

  return docs.map((doc) => {
    const meta = (doc.metadata && typeof doc.metadata === 'object'
      ? doc.metadata
      : {}) as Record<string, unknown>;
    return {
      id: String(doc._id),
      code: doc.code,
      name: doc.name,
      workspaceType: doc.workspaceType,
      description: doc.description || '',
      features: Array.isArray(doc.features) ? doc.features : [],
      enabledModules: Array.isArray(doc.enabledModules) ? doc.enabledModules : [],
      limits: {
        maxUsers: doc.limits?.maxUsers ?? 1,
        maxEmployees: doc.limits?.maxEmployees ?? 0,
        maxMonthlyTransactions:
          doc.limits?.maxMonthlyTransactions !== undefined
            ? doc.limits.maxMonthlyTransactions
            : null,
        storageQuotaMb: doc.limits?.storageQuotaMb ?? 512,
      },
      rbacFeatures: {
        customRoles: Boolean(doc.rbacFeatures?.customRoles),
        auditLogs: Boolean(doc.rbacFeatures?.auditLogs),
        multiStageApprovals: Boolean(doc.rbacFeatures?.multiStageApprovals),
        advancedReporting: Boolean(doc.rbacFeatures?.advancedReporting),
      },
      isDefault: Boolean(doc.isDefault),
      recommended: meta.recommended === true,
      sortOrder: typeof doc.sortOrder === 'number' ? doc.sortOrder : 0,
      pricing: extractPublicPricing(meta),
    };
  });
}
