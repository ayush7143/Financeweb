import crypto from 'crypto';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import {
  Organization,
  SubscriptionPlan,
  Role,
  User,
  UserMembership,
  SystemSetting,
  Expense,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgAId: string;
let orgBId: string;
let superAdminToken: string;
let adminAToken: string;
let adminARefreshToken: string;
let adminBToken: string;
let orglessUserToken: string;
let roleBId: string;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const [orgA, orgB] = await Promise.all([
    Organization.create({
      name: 'Alpha FinCorp',
      slug: 'alpha-fincorp',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: {
        plan: 'enterprise',
        status: 'active',
        maxUsers: 50,
        licenseKey: 'LIC-ALPHA-001',
      },
    }),
    Organization.create({
      name: 'Beta Holdings',
      slug: 'beta-holdings',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: {
        plan: 'growth',
        status: 'active',
        maxUsers: 25,
        licenseKey: 'LIC-BETA-001',
      },
    }),
  ]);
  orgAId = orgA._id.toString();
  orgBId = orgB._id.toString();

  const adminRole = await Role.findOne({ slug: 'admin', organizationId: null });

  await User.create({
    name: 'Platform Owner',
    email: 'platform-sa@test.dev',
    password: 'Password123',
    isSuperAdmin: true,
    status: 'active',
  });

  const adminA = await User.create({
    name: 'Admin Alpha',
    email: 'admin-a@test.dev',
    password: 'Password123',
    isSuperAdmin: false,
    status: 'active',
  });
  await UserMembership.create({
    userId: adminA._id,
    organizationId: orgA._id,
    roleIds: [adminRole!._id],
    isDefault: true,
    status: 'active',
  });

  const adminB = await User.create({
    name: 'Admin Beta',
    email: 'admin-b@test.dev',
    password: 'Password123',
    isSuperAdmin: false,
    status: 'active',
  });
  await UserMembership.create({
    userId: adminB._id,
    organizationId: orgB._id,
    roleIds: [adminRole!._id],
    isDefault: true,
    status: 'active',
  });

  await User.create({
    name: 'Orgless User',
    email: 'orgless@test.dev',
    password: 'Password123',
    isSuperAdmin: false,
    status: 'active',
  });

  const customRoleB = await Role.create({
    name: 'Beta Custom Treasurer',
    slug: 'beta_custom_treasurer',
    organizationId: orgB._id,
    isSystem: false,
    permissions: ['expenses:read', 'reports:read'],
    isActive: true,
  });
  roleBId = customRoleB._id.toString();

  const saLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'platform-sa@test.dev', password: 'Password123' });
  superAdminToken = saLogin.body.data.accessToken;

  const aLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin-a@test.dev', password: 'Password123' });
  adminAToken = aLogin.body.data.accessToken;
  adminARefreshToken = aLogin.body.data.refreshToken;

  const bLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin-b@test.dev', password: 'Password123' });
  adminBToken = bLogin.body.data.accessToken;

  const oLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'orgless@test.dev', password: 'Password123' });
  orglessUserToken = oLogin.body.data.accessToken;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase A Security Hardening', () => {
  it('blocks non-SuperAdmin from mutating global system settings while preserving org settings and SuperAdmin global control', async () => {
    const blockedRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgAId)
      .send({ scope: 'global', key: 'platform_banner', value: 'hijacked' });
    expect(blockedRes.status).toBe(403);

    const globalDoc = await SystemSetting.findOne({ organizationId: null, key: 'platform_banner' });
    expect(globalDoc).toBeNull();

    const orgRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgAId)
      .send({ scope: 'organization', key: 'fiscal_note', value: 'INR FY26' });
    expect(orgRes.status).toBe(200);
    expect(orgRes.body.data.organizationId.toString()).toBe(orgAId);

    const saRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ scope: 'global', key: 'platform_banner', value: 'official' });
    expect(saRes.status).toBe(200);
    expect(saRes.body.data.organizationId).toBeNull();
  });

  it('blocks non-SuperAdmin without active organizationId from querying global null-org audit logs', async () => {
    const resAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${orglessUserToken}`);
    expect(resAudit.status).toBe(403);

    const resLogin = await request(app)
      .get('/api/v1/audit-logs/login-history')
      .set('Authorization', `Bearer ${orglessUserToken}`);
    expect(resLogin.status).toBe(403);
  });

  it('blocks duplicating or inheriting custom roles belonging to another organization', async () => {
    const dupForeign = await request(app)
      .post(`/api/v1/rbac/roles/${roleBId}/duplicate`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgAId)
      .send({ name: 'Stolen Beta Role' });
    expect(dupForeign.status).toBe(403);

    const inheritForeign = await request(app)
      .post('/api/v1/rbac/roles')
      .set('Authorization', `Bearer ${adminAToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        name: 'Inherit Beta Attempt',
        inheritsFrom: roleBId,
        permissions: ['expenses:read'],
      });
    expect(inheritForeign.status).toBe(403);

    const ownDup = await request(app)
      .post(`/api/v1/rbac/roles/${roleBId}/duplicate`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .set('X-Organization-Id', orgBId)
      .send({ name: 'Beta Cloned Treasurer' });
    expect(ownDup.status).toBe(201);
  });

  it('ignores unverified foreign X-Organization-Id during POST /auth/refresh', async () => {
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Organization-Id', orgBId)
      .send({ refreshToken: adminARefreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.activeOrganizationId).toBe(orgAId);
    expect(refreshRes.body.data.access.roleSlugs).toContain('admin');
  });
});

describe('Phase A Schema Preparation & Idempotent Migration', () => {
  it('enforces one personal workspace per owner while allowing multiple company organizations', async () => {
    const owner = await User.create({
      name: 'Personal Saver',
      email: 'saver@test.dev',
      password: 'Password123',
      primaryAccountType: 'individual',
      isSuperAdmin: false,
      status: 'active',
    });

    const personalOne = await Organization.create({
      name: 'Personal Vault',
      slug: `personal-${crypto.randomBytes(3).toString('hex')}`,
      workspaceType: 'personal',
      ownerUserId: owner._id,
      defaultCurrency: 'INR',
      subscription: {
        plan: 'individual_standard',
        status: 'active',
        maxUsers: 1,
        licenseKey: `LIC-P-${crypto.randomBytes(4).toString('hex')}`,
      },
      createdBy: owner._id,
    });
    expect(personalOne.workspaceType).toBe('personal');

    await expect(
      Organization.create({
        name: 'Second Personal Vault',
        slug: `personal-${crypto.randomBytes(3).toString('hex')}`,
        workspaceType: 'personal',
        ownerUserId: owner._id,
        defaultCurrency: 'INR',
        subscription: {
          plan: 'individual_standard',
          status: 'active',
          maxUsers: 1,
          licenseKey: `LIC-P2-${crypto.randomBytes(4).toString('hex')}`,
        },
        createdBy: owner._id,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('safely dry-runs and idempotently migrates legacy organizations, users, roles, and plans without touching existing data', async () => {
    // Insert raw legacy documents lacking new Phase A fields
    const legacyOrgInsert = await Organization.collection.insertOne({
      name: 'Legacy Manufacturing Co',
      slug: 'legacy-mfg-co',
      status: 'active',
      defaultCurrency: 'INR',
      fiscalYearStartMonth: 4,
      taxConfig: { defaultGstRate: 18, tdsEnabled: true, defaultTdsRate: 10 },
      subscription: {
        plan: 'starter',
        status: 'active',
        maxUsers: 15,
        licenseKey: 'LIC-LEGACY-001',
      },
    });
    const legacyUserInsert = await User.collection.insertOne({
      name: 'Legacy Accountant',
      email: 'legacy-acct@test.dev',
      password: '$2b$12$placeholderhashvaluefortestingonly123456789012345',
      authProvider: 'local',
      isSuperAdmin: false,
      status: 'active',
    });
    const legacyRoleInsert = await Role.collection.insertOne({
      name: 'Legacy Bookkeeper',
      slug: 'legacy_bookkeeper',
      organizationId: legacyOrgInsert.insertedId,
      isSystem: false,
      permissions: ['expenses:read'],
      isActive: true,
    });
    const legacyExpenseInsert = await Expense.create({
      organizationId: legacyOrgInsert.insertedId,
      expenseNumber: 'EXP-LEGACY-0001',
      expenseType: 'vendor',
      category: 'Operations',
      expenseDate: new Date('2026-01-15'),
      description: 'Pre-migration invoice',
      currency: 'INR',
      baseAmount: '1000.00',
      grossAmount: '1000.00',
      netPayableAmount: '1000.00',
      baseCurrencyBaseAmount: '1000.00',
      baseCurrencyGrossAmount: '1000.00',
      baseCurrencyNetPayable: '1000.00',
      createdBy: legacyUserInsert.insertedId,
    });

    // Dry run inspects without mutating
    const dryReport = await runPhaseAWorkspaceMigration({ dryRun: true });
    expect(dryReport.dryRun).toBe(true);
    expect(dryReport.plansToSeed.length).toBeGreaterThanOrEqual(5);
    expect(dryReport.organizationsMissingWorkspaceType).toBeGreaterThanOrEqual(1);
    expect(dryReport.usersMissingOnboardingFlag).toBeGreaterThanOrEqual(1);
    expect(dryReport.rolesMissingWorkspaceScope).toBeGreaterThanOrEqual(1);

    const untouchedOrg = await Organization.collection.findOne({ _id: legacyOrgInsert.insertedId });
    expect(untouchedOrg?.workspaceType).toBeUndefined();

    // First execution applies non-destructive backfill & plan seeding
    const run1 = await runPhaseAWorkspaceMigration({ dryRun: false });
    expect(run1.dryRun).toBe(false);
    expect(run1.plansSeeded).toBeGreaterThanOrEqual(5);
    expect(run1.organizationsBackfilled).toBeGreaterThanOrEqual(1);
    expect(run1.organizationsPlanLinked).toBeGreaterThanOrEqual(1);
    expect(run1.usersUpdated).toBeGreaterThanOrEqual(1);
    expect(run1.rolesUpdated).toBeGreaterThanOrEqual(1);
    expect(run1.indexesVerified).toBe(true);

    const migratedOrg = await Organization.findById(legacyOrgInsert.insertedId);
    const starterPlan = await SubscriptionPlan.findOne({ code: 'starter' });
    expect(migratedOrg?.workspaceType).toBe('company');
    expect(migratedOrg?.ownerUserId).toBeNull();
    expect(migratedOrg?.subscription.maxUsers).toBe(15); // existing data preserved
    expect(migratedOrg?.planId?.toString()).toBe(starterPlan?._id.toString());

    const migratedUser = await User.findById(legacyUserInsert.insertedId);
    expect(migratedUser?.onboardingCompleted).toBe(true);
    expect(migratedUser?.primaryAccountType).toBe('business');

    const migratedRole = await Role.findById(legacyRoleInsert.insertedId);
    expect(migratedRole?.workspaceScope).toBe('company');

    const preservedExpense = await Expense.findById(legacyExpenseInsert._id);
    expect(preservedExpense?.expenseNumber).toBe('EXP-LEGACY-0001');

    // Second execution must be 100% idempotent (0 mutations)
    const run2 = await runPhaseAWorkspaceMigration({ dryRun: false });
    expect(run2.plansToSeed).toHaveLength(0);
    expect(run2.plansSeeded).toBe(0);
    expect(run2.organizationsMissingWorkspaceType).toBe(0);
    expect(run2.organizationsBackfilled).toBe(0);
    expect(run2.organizationsMissingPlanLink).toBe(0);
    expect(run2.organizationsPlanLinked).toBe(0);
    expect(run2.usersMissingOnboardingFlag).toBe(0);
    expect(run2.usersUpdated).toBe(0);
    expect(run2.rolesMissingWorkspaceScope).toBe(0);
    expect(run2.rolesUpdated).toBe(0);
  });
});
