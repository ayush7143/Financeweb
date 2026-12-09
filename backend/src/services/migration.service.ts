import mongoose from 'mongoose';
import {
  Organization,
  SubscriptionPlan,
  User,
  Role,
  UserMembership,
  Expense,
  Income,
  Invoice,
  Payment,
  Budget,
  Vendor,
  Employee,
  PayrollRun,
  SalaryRecord,
  JournalEntry,
  AuditLog,
  RoleAssignmentHistory,
} from '../models';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface PhaseAMigrationReport {
  dryRun: boolean;
  target: {
    environment: string;
    databaseName: string;
    host: string;
  };
  counts: {
    organizations: number;
    companyOrganizations: number;
    personalWorkspaces: number;
    users: number;
    memberships: number;
    roles: number;
    subscriptionPlans: number;
    expenses: number;
    incomes: number;
    invoices: number;
    payments: number;
    budgets: number;
    vendors: number;
    employees: number;
    payrollRuns: number;
    salaryRecords: number;
    journalEntries: number;
    auditLogs: number;
  };
  plansToSeed: string[];
  plansSeeded: number;
  organizationsMissingWorkspaceType: number;
  organizationsMissingOwnerUserId: number;
  organizationsBackfilled: number;
  organizationsMissingPlanLink: number;
  organizationsPlanLinked: number;
  usersMissingOnboardingFlag: number;
  usersMissingAccountType: number;
  usersUpdated: number;
  rolesMissingWorkspaceScope: number;
  rolesUpdated: number;
  affectedDocuments: {
    organizations: Array<{
      id: string;
      name: string;
      slug: string;
      status: string;
      currentSubscriptionPlan: string | null;
      missingFields: string[];
      proposedChanges: Record<string, unknown>;
    }>;
    users: Array<{
      id: string;
      name: string;
      email: string;
      isSuperAdmin: boolean;
      missingFields: string[];
      proposedChanges: Record<string, unknown>;
    }>;
    roles: Array<{
      id: string;
      name: string;
      slug: string;
      organizationId: string | null;
      missingFields: string[];
      proposedChanges: Record<string, unknown>;
    }>;
  };
  conflicts: {
    duplicatePersonalWorkspaces: Array<{ ownerUserId: string; count: number }>;
    duplicateOrganizationSlugs: Array<{ slug: string; count: number }>;
  };
  warnings: string[];
  indexesVerified: boolean;
}

export const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    code: 'individual_standard',
    name: 'Individual Standard',
    workspaceType: 'individual' as const,
    description: 'Personal finance tracking for income, expenses, budgets, and reports.',
    features: [
      'Personal income & expense tracking',
      'Monthly category budgets',
      'Personal cash-flow & savings insights',
      'CSV/PDF personal statements',
    ],
    enabledModules: ['dashboard', 'expenses', 'income', 'budgets', 'reports', 'settings'],
    limits: {
      maxUsers: 1,
      maxEmployees: 0,
      maxMonthlyTransactions: 500,
      storageQuotaMb: 512,
    },
    rbacFeatures: {
      customRoles: false,
      auditLogs: false,
      multiStageApprovals: false,
      advancedReporting: false,
    },
    isDefault: true,
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'individual_plus',
    name: 'Individual Plus',
    workspaceType: 'individual' as const,
    description: 'Expanded personal finance workspace with unlimited transactions and forecasting.',
    features: [
      'Unlimited personal transactions',
      'AI spending forecasts & alerts',
      'Multi-currency personal tracking',
      'Priority exports & higher attachment storage',
    ],
    enabledModules: ['dashboard', 'expenses', 'income', 'budgets', 'reports', 'settings'],
    limits: {
      maxUsers: 1,
      maxEmployees: 0,
      maxMonthlyTransactions: null,
      storageQuotaMb: 2048,
    },
    rbacFeatures: {
      customRoles: false,
      auditLogs: false,
      multiStageApprovals: false,
      advancedReporting: true,
    },
    isDefault: false,
    isActive: true,
    sortOrder: 2,
  },
  {
    code: 'starter',
    name: 'Business Starter',
    workspaceType: 'business' as const,
    description: 'Essential company finance ERP for small teams.',
    features: [
      'Up to 10 team users & 25 employees',
      'Vendor, expense, invoice & payment tracking',
      'Standard approval workflows',
    ],
    enabledModules: [
      'dashboard',
      'expenses',
      'vendors',
      'employees',
      'invoices',
      'payments',
      'income',
      'budgets',
      'reports',
      'approvals',
      'settings',
    ],
    limits: {
      maxUsers: 10,
      maxEmployees: 25,
      maxMonthlyTransactions: 2000,
      storageQuotaMb: 2048,
    },
    rbacFeatures: {
      customRoles: false,
      auditLogs: false,
      multiStageApprovals: true,
      advancedReporting: false,
    },
    isDefault: true,
    isActive: true,
    sortOrder: 3,
  },
  {
    code: 'growth',
    name: 'Business Growth',
    workspaceType: 'business' as const,
    description: 'Full company ERP with payroll, GST/TDS compliance, accounting, and custom roles.',
    features: [
      'Up to 50 users & 150 employees',
      'Payroll, GST/TDS, Double-entry General Ledger',
      'Custom RBAC roles',
    ],
    enabledModules: [
      'dashboard',
      'expenses',
      'vendors',
      'employees',
      'payroll',
      'invoices',
      'payments',
      'income',
      'tax',
      'accounting',
      'budgets',
      'reports',
      'approvals',
      'users',
      'roles',
      'settings',
    ],
    limits: {
      maxUsers: 50,
      maxEmployees: 150,
      maxMonthlyTransactions: 15000,
      storageQuotaMb: 10240,
    },
    rbacFeatures: {
      customRoles: true,
      auditLogs: false,
      multiStageApprovals: true,
      advancedReporting: true,
    },
    isDefault: false,
    isActive: true,
    sortOrder: 4,
  },
  {
    code: 'enterprise',
    name: 'Business Enterprise',
    workspaceType: 'business' as const,
    description: 'Enterprise-scale ERP with automation, company audit logs, and advanced RBAC.',
    features: [
      'High-volume seats, employees & unlimited transactions',
      'Full financial automation & anomaly detection',
      'Granular company audit logs & permission inheritance',
    ],
    enabledModules: [
      'dashboard',
      'expenses',
      'vendors',
      'employees',
      'payroll',
      'invoices',
      'payments',
      'income',
      'tax',
      'accounting',
      'automation',
      'budgets',
      'reports',
      'approvals',
      'users',
      'roles',
      'audit',
      'settings',
    ],
    limits: {
      maxUsers: 500,
      maxEmployees: 2000,
      maxMonthlyTransactions: null,
      storageQuotaMb: 51200,
    },
    rbacFeatures: {
      customRoles: true,
      auditLogs: true,
      multiStageApprovals: true,
      advancedReporting: true,
    },
    isDefault: false,
    isActive: true,
    sortOrder: 5,
  },
];

/**
 * Idempotent, non-destructive Phase A migration:
 * - Never deletes or overwrites populated tenant/user/financial records.
 * - Supports `dryRun: true` to inspect impact counts prior to execution.
 */
export async function runPhaseAWorkspaceMigration(
  options: { dryRun?: boolean } = {}
): Promise<PhaseAMigrationReport> {
  const dryRun = options.dryRun !== false;
  const conn = mongoose.connection;

  const target = {
    environment: env.NODE_ENV,
    databaseName: conn.name || 'unknown',
    host: conn.host || 'unknown',
  };

  const existingPlanCodes = new Set(
    (await SubscriptionPlan.find({}).select('code')).map((p) => p.code)
  );
  const plansToSeed = DEFAULT_SUBSCRIPTION_PLANS.filter((p) => !existingPlanCodes.has(p.code)).map(
    (p) => p.code
  );

  const [
    organizationsCount,
    companyOrganizations,
    personalWorkspaces,
    usersCount,
    membershipsCount,
    rolesCount,
    subscriptionPlansCount,
    expensesCount,
    incomesCount,
    invoicesCount,
    paymentsCount,
    budgetsCount,
    vendorsCount,
    employeesCount,
    payrollRunsCount,
    salaryRecordsCount,
    journalEntriesCount,
    auditLogsCount,
  ] = await Promise.all([
    Organization.countDocuments({}),
    Organization.countDocuments({ $or: [{ workspaceType: 'company' }, { workspaceType: { $exists: false } }] }),
    Organization.countDocuments({ workspaceType: 'personal' }),
    User.countDocuments({}),
    UserMembership.countDocuments({}),
    Role.countDocuments({}),
    SubscriptionPlan.countDocuments({}),
    Expense.countDocuments({}),
    Income.countDocuments({}),
    Invoice.countDocuments({}),
    Payment.countDocuments({}),
    Budget.countDocuments({}),
    Vendor.countDocuments({}),
    Employee.countDocuments({}),
    PayrollRun.countDocuments({}),
    SalaryRecord.countDocuments({}),
    JournalEntry.countDocuments({}),
    AuditLog.countDocuments({}),
  ]);

  const counts = {
    organizations: organizationsCount,
    companyOrganizations,
    personalWorkspaces,
    users: usersCount,
    memberships: membershipsCount,
    roles: rolesCount,
    subscriptionPlans: subscriptionPlansCount,
    expenses: expensesCount,
    incomes: incomesCount,
    invoices: invoicesCount,
    payments: paymentsCount,
    budgets: budgetsCount,
    vendors: vendorsCount,
    employees: employeesCount,
    payrollRuns: payrollRunsCount,
    salaryRecords: salaryRecordsCount,
    journalEntries: journalEntriesCount,
    auditLogs: auditLogsCount,
  };

  const [
    organizationsMissingWorkspaceType,
    organizationsMissingOwnerUserId,
    organizationsMissingPlanLink,
    usersMissingOnboardingFlag,
    usersMissingAccountType,
    rolesMissingWorkspaceScope,
    rawAffectedOrgs,
    rawAffectedUsers,
    rawAffectedRoles,
    duplicatePersonalWorkspacesAgg,
    duplicateOrganizationSlugsAgg,
  ] = await Promise.all([
    Organization.countDocuments({ workspaceType: { $exists: false } }),
    Organization.countDocuments({
      $or: [{ workspaceType: 'company' }, { workspaceType: { $exists: false } }],
      ownerUserId: { $exists: false },
    }),
    Organization.countDocuments({
      $or: [{ planId: { $exists: false } }, { planId: null }],
    }),
    User.countDocuments({ onboardingCompleted: { $exists: false } }),
    User.countDocuments({ primaryAccountType: { $exists: false } }),
    Role.countDocuments({ workspaceScope: { $exists: false } }),
    Organization.collection
      .find({
        $or: [
          { workspaceType: { $exists: false } },
          { ownerUserId: { $exists: false } },
          { planId: { $exists: false } },
          { planId: null },
        ],
      })
      .project({ name: 1, slug: 1, status: 1, workspaceType: 1, ownerUserId: 1, planId: 1, 'subscription.plan': 1 })
      .toArray(),
    User.collection
      .find({
        $or: [
          { onboardingCompleted: { $exists: false } },
          { primaryAccountType: { $exists: false } },
        ],
      })
      .project({ name: 1, email: 1, isSuperAdmin: 1, onboardingCompleted: 1, primaryAccountType: 1 })
      .toArray(),
    Role.collection
      .find({ workspaceScope: { $exists: false } })
      .project({ name: 1, slug: 1, organizationId: 1, workspaceScope: 1 })
      .toArray(),
    Organization.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { workspaceType: 'personal', ownerUserId: { $type: 'objectId' } } },
      { $group: { _id: '$ownerUserId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]),
    Organization.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$slug', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ]),
  ]);

  const affectedDocuments: PhaseAMigrationReport['affectedDocuments'] = {
    organizations: rawAffectedOrgs.map((doc) => {
      const missingFields: string[] = [];
      const proposedChanges: Record<string, unknown> = {};
      if (doc.workspaceType === undefined) {
        missingFields.push('workspaceType');
        proposedChanges.workspaceType = 'company';
      }
      if (doc.ownerUserId === undefined) {
        missingFields.push('ownerUserId');
        proposedChanges.ownerUserId = null;
      }
      if (doc.planId === undefined || doc.planId === null) {
        missingFields.push('planId');
        const subPlan = String(doc.subscription?.plan || 'enterprise').toLowerCase().trim();
        proposedChanges.planId = `SubscriptionPlan(code="${subPlan || 'enterprise'}")`;
      }
      return {
        id: String(doc._id),
        name: String(doc.name || ''),
        slug: String(doc.slug || ''),
        status: String(doc.status || 'active'),
        currentSubscriptionPlan: doc.subscription?.plan ? String(doc.subscription.plan) : null,
        missingFields,
        proposedChanges,
      };
    }),
    users: rawAffectedUsers.map((doc) => {
      const missingFields: string[] = [];
      const proposedChanges: Record<string, unknown> = {};
      if (doc.onboardingCompleted === undefined) {
        missingFields.push('onboardingCompleted');
        proposedChanges.onboardingCompleted = true;
      }
      if (doc.primaryAccountType === undefined) {
        missingFields.push('primaryAccountType');
        proposedChanges.primaryAccountType = 'business';
      }
      return {
        id: String(doc._id),
        name: String(doc.name || ''),
        email: String(doc.email || ''),
        isSuperAdmin: Boolean(doc.isSuperAdmin),
        missingFields,
        proposedChanges,
      };
    }),
    roles: rawAffectedRoles.map((doc) => ({
      id: String(doc._id),
      name: String(doc.name || ''),
      slug: String(doc.slug || ''),
      organizationId: doc.organizationId ? String(doc.organizationId) : null,
      missingFields: ['workspaceScope'],
      proposedChanges: {
        workspaceScope: doc.slug === 'super_admin' ? 'platform' : 'company',
      },
    })),
  };

  const conflicts = {
    duplicatePersonalWorkspaces: duplicatePersonalWorkspacesAgg.map((d) => ({
      ownerUserId: String(d._id),
      count: d.count,
    })),
    duplicateOrganizationSlugs: duplicateOrganizationSlugsAgg.map((d) => ({
      slug: String(d._id),
      count: d.count,
    })),
  };

  const warnings: string[] = [];
  if (conflicts.duplicatePersonalWorkspaces.length > 0) {
    warnings.push(
      `Found ${conflicts.duplicatePersonalWorkspaces.length} duplicate personal workspace ownership record(s); resolve before building unique partial index.`
    );
  }
  if (conflicts.duplicateOrganizationSlugs.length > 0) {
    warnings.push(`Found ${conflicts.duplicateOrganizationSlugs.length} duplicate organization slug(s).`);
  }
  const knownPlanCodes = new Set(DEFAULT_SUBSCRIPTION_PLANS.map((p) => p.code));
  for (const orgDoc of rawAffectedOrgs) {
    const pCode = String(orgDoc.subscription?.plan || '').toLowerCase().trim();
    if (pCode && !knownPlanCodes.has(pCode) && !existingPlanCodes.has(pCode)) {
      warnings.push(
        `Organization "${orgDoc.name}" (${orgDoc._id}) has custom subscription.plan="${pCode}" which is not in default plans; will link to default business plan ("enterprise") unless a matching SubscriptionPlan exists.`
      );
    }
  }
  const existingUserIdsWithNoMembership = await User.collection
    .aggregate<{ count: number }>([
      { $match: { isSuperAdmin: { $ne: true } } },
      {
        $lookup: {
          from: UserMembership.collection.name,
          localField: '_id',
          foreignField: 'userId',
          as: 'memberships',
        },
      },
      { $match: { memberships: { $size: 0 } } },
      { $count: 'count' },
    ])
    .toArray();
  const orphanUsersCount = existingUserIdsWithNoMembership[0]?.count || 0;
  if (orphanUsersCount > 0) {
    warnings.push(
      `${orphanUsersCount} non-SuperAdmin user(s) currently have zero active/inactive memberships (legacy org-less or OAuth accounts); Phase A preserves them untouched without creating arbitrary memberships.`
    );
  }

  if (dryRun) {
    return {
      dryRun: true,
      target,
      counts,
      plansToSeed,
      plansSeeded: 0,
      organizationsMissingWorkspaceType,
      organizationsMissingOwnerUserId,
      organizationsBackfilled: 0,
      organizationsMissingPlanLink,
      organizationsPlanLinked: 0,
      usersMissingOnboardingFlag,
      usersMissingAccountType,
      usersUpdated: 0,
      rolesMissingWorkspaceScope,
      rolesUpdated: 0,
      affectedDocuments,
      conflicts,
      warnings,
      indexesVerified: false,
    };
  }

  let plansSeeded = 0;
  for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
    const res = await SubscriptionPlan.updateOne(
      { code: plan.code },
      { $setOnInsert: plan },
      { upsert: true }
    );
    if (res.upsertedCount > 0) {
      plansSeeded += 1;
    }
  }

  const orgBackfillRes = await Organization.updateMany(
    { workspaceType: { $exists: false } },
    { $set: { workspaceType: 'company', ownerUserId: null } }
  );

  await Organization.updateMany(
    { workspaceType: 'company', ownerUserId: { $exists: false } },
    { $set: { ownerUserId: null } }
  );

  const seededPlans = await SubscriptionPlan.find({}).select('_id code workspaceType');
  const planByCode = new Map(seededPlans.map((p) => [p.code, p._id]));
  const defaultBusinessPlanId = planByCode.get('enterprise') || planByCode.get('starter') || null;
  const defaultIndividualPlanId = planByCode.get('individual_standard') || null;

  let organizationsPlanLinked = 0;
  const unlinkedOrgs = await Organization.find({
    $or: [{ planId: { $exists: false } }, { planId: null }],
  }).select('workspaceType subscription.plan');

  for (const org of unlinkedOrgs) {
    const code = org.subscription?.plan?.toLowerCase().trim();
    const matchedPlanId =
      (code && planByCode.get(code)) ||
      (org.workspaceType === 'personal' ? defaultIndividualPlanId : defaultBusinessPlanId);

    if (matchedPlanId) {
      const linkRes = await Organization.updateOne(
        { _id: org._id, $or: [{ planId: { $exists: false } }, { planId: null }] },
        { $set: { planId: matchedPlanId } }
      );
      if (linkRes.modifiedCount > 0) {
        organizationsPlanLinked += 1;
      }
    }
  }

  const userOnboardingRes = await User.updateMany(
    { onboardingCompleted: { $exists: false } },
    { $set: { onboardingCompleted: true } }
  );
  const userAccountTypeRes = await User.updateMany(
    { primaryAccountType: { $exists: false } },
    { $set: { primaryAccountType: 'business' } }
  );

  const rolePlatformRes = await Role.updateMany(
    { workspaceScope: { $exists: false }, slug: 'super_admin' },
    { $set: { workspaceScope: 'platform' } }
  );
  const roleCompanyRes = await Role.updateMany(
    { workspaceScope: { $exists: false }, slug: { $ne: 'super_admin' } },
    { $set: { workspaceScope: 'company' } }
  );

  await Promise.all([
    Organization.createIndexes(),
    SubscriptionPlan.createIndexes(),
    User.createIndexes(),
    Role.createIndexes(),
  ]);

  const report: PhaseAMigrationReport = {
    dryRun: false,
    target,
    counts,
    plansToSeed,
    plansSeeded,
    organizationsMissingWorkspaceType,
    organizationsMissingOwnerUserId,
    organizationsBackfilled: orgBackfillRes.modifiedCount,
    organizationsMissingPlanLink,
    organizationsPlanLinked,
    usersMissingOnboardingFlag,
    usersMissingAccountType,
    usersUpdated: Math.max(userOnboardingRes.modifiedCount, userAccountTypeRes.modifiedCount),
    rolesMissingWorkspaceScope,
    rolesUpdated: rolePlatformRes.modifiedCount + roleCompanyRes.modifiedCount,
    affectedDocuments,
    conflicts,
    warnings,
    indexesVerified: true,
  };

  logger.info('Phase A workspace migration completed', {
    dryRun: report.dryRun,
    target: report.target,
    plansSeeded: report.plansSeeded,
    organizationsBackfilled: report.organizationsBackfilled,
    organizationsPlanLinked: report.organizationsPlanLinked,
    usersUpdated: report.usersUpdated,
    rolesUpdated: report.rolesUpdated,
  });
  return report;
}

export interface CompanySuperAdminMappingCandidate {
  organizationId: string;
  organizationName: string;
  status:
    | 'already_has_company_super_admin'
    | 'ready_to_promote'
    | 'promoted'
    | 'manual_review_required'
    | 'no_eligible_admin';
  reason: string;
  eligibleUserId: string | null;
  eligibleUserEmail: string | null;
  adminCandidateEmails: string[];
}

export interface CompanySuperAdminMappingReport {
  apply: boolean;
  organizationsInspected: number;
  alreadyConfiguredCount: number;
  readyOrPromotedCount: number;
  manualReviewCount: number;
  results: CompanySuperAdminMappingCandidate[];
}

/**
 * Safely plans (or when explicitly authorized with `apply: true`, performs) promotion
 * from legacy `admin` to `company_super_admin` ONLY when deterministic authority
 * checks pass (single unrestricted active admin OR verified organization `createdBy`).
 * Never removes existing roles, custom roles, memberships, passwords, or financial data.
 */
export async function planSafeCompanySuperAdminMapping(
  options: { apply?: boolean } = {}
): Promise<CompanySuperAdminMappingReport> {
  const apply = options.apply === true;
  const [adminRole, csaRole] = await Promise.all([
    Role.findOne({ slug: 'admin', organizationId: null }),
    Role.findOne({ slug: 'company_super_admin', organizationId: null }),
  ]);

  if (!csaRole) {
    throw new Error('company_super_admin system role must be synced before mapping');
  }

  const companyOrgs = await Organization.find({
    workspaceType: { $ne: 'personal' },
    status: 'active',
  }).select('_id name createdBy');

  const results: CompanySuperAdminMappingCandidate[] = [];
  let alreadyConfiguredCount = 0;
  let readyOrPromotedCount = 0;
  let manualReviewCount = 0;

  for (const org of companyOrgs) {
    const activeMemberships = await UserMembership.find({
      organizationId: org._id,
      status: 'active',
    }).populate('userId', 'name email status isSuperAdmin');

    const hasExistingCsa = activeMemberships.some((m) => {
      const u = m.userId as unknown as { status?: string; isSuperAdmin?: boolean } | null;
      return (
        u &&
        u.status === 'active' &&
        !u.isSuperAdmin &&
        m.roleIds.some((rid) => rid.equals(csaRole._id))
      );
    });

    if (hasExistingCsa) {
      alreadyConfiguredCount += 1;
      results.push({
        organizationId: org._id.toString(),
        organizationName: org.name,
        status: 'already_has_company_super_admin',
        reason: 'Active Company Super Admin already assigned',
        eligibleUserId: null,
        eligibleUserEmail: null,
        adminCandidateEmails: [],
      });
      continue;
    }

    const adminCandidates = adminRole
      ? activeMemberships.filter((m) => {
          const u = m.userId as unknown as {
            _id?: mongoose.Types.ObjectId;
            status?: string;
            isSuperAdmin?: boolean;
          } | null;
          if (!u || u.status !== 'active' || u.isSuperAdmin) return false;
          if (!m.roleIds.some((rid) => rid.equals(adminRole._id))) return false;
          if (m.deniedPermissions && m.deniedPermissions.length > 0) return false;
          return true;
        })
      : [];

    if (adminCandidates.length === 0) {
      results.push({
        organizationId: org._id.toString(),
        organizationName: org.name,
        status: 'no_eligible_admin',
        reason: 'No unrestricted active non-SuperAdmin admin membership found',
        eligibleUserId: null,
        eligibleUserEmail: null,
        adminCandidateEmails: [],
      });
      continue;
    }

    const creatorCandidate = org.createdBy
      ? adminCandidates.find((m) => {
          const u = m.userId as unknown as { _id: mongoose.Types.ObjectId };
          return u._id.equals(org.createdBy!);
        })
      : undefined;

    const chosen =
      creatorCandidate || (adminCandidates.length === 1 ? adminCandidates[0] : undefined);

    const candidateEmails = adminCandidates.map(
      (m) => (m.userId as unknown as { email: string }).email
    );

    if (!chosen) {
      manualReviewCount += 1;
      results.push({
        organizationId: org._id.toString(),
        organizationName: org.name,
        status: 'manual_review_required',
        reason:
          'Multiple active admins exist without verified createdBy match; requires manual selection',
        eligibleUserId: null,
        eligibleUserEmail: null,
        adminCandidateEmails: candidateEmails,
      });
      continue;
    }

    const chosenUser = chosen.userId as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      email: string;
    };

    if (!apply) {
      readyOrPromotedCount += 1;
      results.push({
        organizationId: org._id.toString(),
        organizationName: org.name,
        status: 'ready_to_promote',
        reason: creatorCandidate
          ? 'Verified organization creator with active unrestricted admin membership'
          : 'Sole unrestricted active admin in organization',
        eligibleUserId: chosenUser._id.toString(),
        eligibleUserEmail: chosenUser.email,
        adminCandidateEmails: candidateEmails,
      });
      continue;
    }

    if (!chosen.roleIds.some((rid) => rid.equals(csaRole._id))) {
      chosen.roleIds.push(csaRole._id);
      await chosen.save();

      await RoleAssignmentHistory.create({
        organizationId: org._id,
        targetUserId: chosenUser._id,
        targetUserName: chosenUser.name,
        targetUserEmail: chosenUser.email,
        action: 'assigned',
        module: 'roles',
        previousRoles: ['admin'],
        newRoles: ['admin', 'company_super_admin'],
        previousPermissions: [],
        newPermissions: [],
        changedBy: chosenUser._id,
        actingUserName: 'System Migration',
        actingUserEmail: 'system@fincore.internal',
        actingUserRole: 'Platform Migration',
        reason: creatorCandidate
          ? 'Safe mapping of verified organization creator to company_super_admin'
          : 'Safe mapping of sole unrestricted active admin to company_super_admin',
      });
    }

    readyOrPromotedCount += 1;
    results.push({
      organizationId: org._id.toString(),
      organizationName: org.name,
      status: 'promoted',
      reason: 'Added company_super_admin while preserving existing admin & custom memberships',
      eligibleUserId: chosenUser._id.toString(),
      eligibleUserEmail: chosenUser.email,
      adminCandidateEmails: candidateEmails,
    });
  }

  return {
    apply,
    organizationsInspected: companyOrgs.length,
    alreadyConfiguredCount,
    readyOrPromotedCount,
    manualReviewCount,
    results,
  };
}
