import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import {
  AuditLog,
  Expense,
  Organization,
  Role,
  User,
} from '../src/models';
import { toOrgWorkspaceType, toPlanWorkspaceType } from '../src/modules/subscriptions/subscription.service';

let mongod: MongoMemoryServer;
const app = createApp();

let platformToken = '';
let companyAdminToken = '';
let individualToken = '';
let companyId = '';
let personalId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
  await runPhaseAWorkspaceMigration({ dryRun: false });

  // Platform Super Admin
  await User.create({
    name: 'Platform Owner',
    email: 'platform.d1@fincore.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    primaryAccountType: 'business',
    onboardingCompleted: true,
    status: 'active',
  });
  const platLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'platform.d1@fincore.dev',
    password: 'Password123!',
  });
  platformToken = platLogin.body.data.accessToken;

  // Company Super Admin + Company
  const bizReg = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Company Director',
    email: 'director.d1@acme.dev',
    password: 'Password123!',
    organizationName: 'Acme D1 Systems Pvt Ltd',
  });
  companyAdminToken = bizReg.body.data.accessToken;
  companyId = bizReg.body.data.activeOrganizationId;

  // Individual Owner + Personal Workspace
  const indReg = await request(app).post('/api/v1/auth/register').send({
    accountType: 'individual',
    name: 'Personal Owner',
    email: 'personal.d1@gmail.com',
    password: 'Password123!',
  });
  individualToken = indReg.body.data.accessToken;
  personalId = indReg.body.data.activeOrganizationId;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase D1: Subscription Foundation, Expiry Policy, Limits & Privacy', () => {
  it('enforces single canonical mapping between personal/individual and company/business workspace types', async () => {
    expect(toPlanWorkspaceType('personal')).toBe('individual');
    expect(toPlanWorkspaceType('company')).toBe('business');
    expect(toOrgWorkspaceType('individual')).toBe('personal');
    expect(toOrgWorkspaceType('business')).toBe('company');

    const plansRes = await request(app)
      .get('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${platformToken}`);
    expect(plansRes.status).toBe(200);
    expect(plansRes.body.data.length).toBeGreaterThanOrEqual(5);

    // Assigning a business plan to a personal workspace must fail with 400
    const badIndAssign = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${personalId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ plan: 'starter' });
    expect(badIndAssign.status).toBe(400);

    // Assigning an individual plan to a company workspace must fail with 400
    const badBizAssign = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ plan: 'individual_plus' });
    expect(badBizAssign.status).toBe(400);
  });

  it('restricts configurable SubscriptionPlan CRUD to Platform Super Admin and prevents deactivating assigned plans without reassignment', async () => {
    // Non-Platform roles blocked
    const csaCreate = await request(app)
      .post('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({ code: 'rogue_plan', name: 'Rogue', workspaceType: 'business' });
    expect(csaCreate.status).toBe(403);

    const indCreate = await request(app)
      .post('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${individualToken}`)
      .send({ code: 'rogue_ind', name: 'Rogue Ind', workspaceType: 'individual' });
    expect(indCreate.status).toBe(403);

    // Platform Super Admin creates a custom configurable business plan (no hardcoded pricing)
    const createPlan = await request(app)
      .post('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        code: 'midmarket_custom',
        name: 'Mid-Market Custom',
        workspaceType: 'business',
        description: 'Custom tier with configurable limits',
        features: ['Configurable seats', 'GST compliance'],
        enabledModules: ['dashboard', 'expenses', 'employees', 'reports', 'users'],
        limits: { maxUsers: 2, maxEmployees: 2, maxMonthlyTransactions: 500, storageQuotaMb: 4096 },
        rbacFeatures: { customRoles: true, auditLogs: true, multiStageApprovals: true, advancedReporting: true },
        metadata: { tierTag: 'custom-contract' },
      });
    expect(createPlan.status).toBe(201);
    const customPlanId = createPlan.body.data._id;

    // Assign custom plan to Acme D1
    const assignRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ plan: 'midmarket_custom', status: 'active' });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.subscription.planCode).toBe('midmarket_custom');
    expect(assignRes.body.data.subscription.effectiveLimits.maxEmployees).toBe(2);

    // Attempting to deactivate midmarket_custom without replacement plan fails with 409
    const blockedDeactivate = await request(app)
      .patch(`/api/v1/subscriptions/plans/${customPlanId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ isActive: false });
    expect(blockedDeactivate.status).toBe(409);

    // Deactivating WITH valid replacementPlanCode safely reassigns active company and writes audit log
    const safeDeactivate = await request(app)
      .patch(`/api/v1/subscriptions/plans/${customPlanId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ isActive: false, replacementPlanCode: 'enterprise' });
    expect(safeDeactivate.status).toBe(200);
    expect(safeDeactivate.body.data.reassignedCount).toBe(1);
    expect(safeDeactivate.body.data.replacementPlanCode).toBe('enterprise');

    const updatedOrg = await Organization.findById(companyId);
    expect(updatedOrg?.subscription.plan).toBe('enterprise');

    const auditCount = await AuditLog.countDocuments({
      action: { $in: ['subscription_plan_created', 'subscription_plan_reassigned', 'subscription_plan_deactivated'] },
    });
    expect(auditCount).toBeGreaterThanOrEqual(3);
  });

  it('keeps plan defaults separate from org overrides and enforces maxUsers + maxEmployees limits', async () => {
    // Switch company to starter (defaults: maxUsers 10, maxEmployees 25), override maxUsers=1 & maxEmployees=1
    const overrideRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        plan: 'starter',
        status: 'active',
        customLimits: { maxUsers: 1, maxEmployees: 1 },
        notes: 'Strict sandbox pilot override',
      });
    expect(overrideRes.status).toBe(200);
    expect(overrideRes.body.data.subscription.planDefaults.maxUsers).toBe(10);
    expect(overrideRes.body.data.subscription.planDefaults.maxEmployees).toBe(25);
    expect(overrideRes.body.data.subscription.overrides.maxUsers).toBe(1);
    expect(overrideRes.body.data.subscription.overrides.maxEmployees).toBe(1);
    expect(overrideRes.body.data.subscription.effectiveLimits.maxUsers).toBe(1);
    expect(overrideRes.body.data.subscription.effectiveLimits.maxEmployees).toBe(1);

    // Creating a 2nd user fails due to effective maxUsers=1
    const empRole = await Role.findOne({ slug: 'employee', organizationId: null });
    const seatBlocked = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        name: 'Second User',
        email: 'second.d1@acme.dev',
        password: 'Password123!',
        roleIds: [empRole!._id.toString()],
      });
    expect(seatBlocked.status).toBe(403);
    expect(seatBlocked.body.error.message).toMatch(/seat limit/i);

    // Creating 1st employee succeeds, 2nd employee blocked by effective maxEmployees=1
    const emp1 = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        fullName: 'First Hire',
        email: 'hire1.d1@acme.dev',
        department: 'Engineering',
      });
    expect(emp1.status).toBe(201);

    const emp2 = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        fullName: 'Second Hire',
        email: 'hire2.d1@acme.dev',
        department: 'Engineering',
      });
    expect(emp2.status).toBe(403);
    expect(emp2.body.error.message).toMatch(/employee limit/i);

    // Clearing overrides reverts back cleanly to starter plan defaults (10 users, 25 employees)
    const clearRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ clearCustomLimits: true });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.data.subscription.overrides.maxUsers).toBeNull();
    expect(clearRes.body.data.subscription.effectiveLimits.maxUsers).toBe(10);
    expect(clearRes.body.data.subscription.effectiveLimits.maxEmployees).toBe(25);
  });

  it('blocks writes when subscription expires while keeping historical records read-only, and restores writes on renewal', async () => {
    // Seed an expense while active
    const createdExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        expenseType: 'vendor',
        category: 'Software',
        expenseDate: '2026-05-05',
        description: 'Pre-expiry CRM license',
        amount: 2500,
      });
    expect(createdExp.status).toBe(201);

    // Expire the organization subscription cleanly via Platform Super Admin
    const pastDate = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const expireRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ expiresAt: pastDate, status: 'active' });
    expect(expireRes.status).toBe(200);
    expect(expireRes.body.data.subscription.isExpired).toBe(true);
    expect(expireRes.body.data.subscription.isWriteBlocked).toBe(true);
    expect(expireRes.body.data.subscription.effectiveStatus).toBe('expired');

    // Verify /auth/me surfaces expired subscription cleanly without blocking profile access
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.subscription.isWriteBlocked).toBe(true);
    expect(meRes.body.data.subscription.renewalStatus).toBe('expired');

    // Read-only access to historical expenses & reports is PRESERVED
    const readExpenses = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId);
    expect(readExpenses.status).toBe(200);
    expect(readExpenses.body.data.length).toBeGreaterThanOrEqual(1);

    // New business write operations are BLOCKED with 403
    const blockedWrite = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        expenseType: 'vendor',
        category: 'Software',
        expenseDate: '2026-05-06',
        description: 'Should fail while expired',
        amount: 1000,
      });
    expect(blockedWrite.status).toBe(403);
    expect(blockedWrite.body.error.message).toMatch(/read-only/i);

    // Renew via Platform Super Admin -> writes succeed immediately, existing records untouched
    const renewRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ renewDays: 365 });
    expect(renewRes.status).toBe(200);
    expect(renewRes.body.data.subscription.effectiveStatus).toBe('active');
    expect(renewRes.body.data.subscription.isWriteBlocked).toBe(false);
    expect(renewRes.body.data.subscription.daysRemaining).toBeGreaterThanOrEqual(360);

    const restoredWrite = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Organization-Id', companyId)
      .send({
        expenseType: 'vendor',
        category: 'Software',
        expenseDate: '2026-05-07',
        description: 'Post-renewal CRM renewal',
        amount: 2500,
      });
    expect(restoredWrite.status).toBe(201);
    expect(await Expense.countDocuments({ organizationId: companyId })).toBe(2);
  });

  it('protects personal workspace financial privacy when Platform Super Admin inspects personal workspace usage & subscription', async () => {
    // Individual user creates a private personal expense
    const pExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${individualToken}`)
      .set('X-Organization-Id', personalId)
      .send({
        expenseType: 'personal',
        category: 'Medical',
        expenseDate: '2026-05-08',
        description: 'CONFIDENTIAL_PERSONAL_TX_SECRET',
        amount: 4200,
      });
    expect(pExp.status).toBe(201);

    // Platform Super Admin can view personal workspace metadata, owner, subscription & numeric usage ONLY
    const wsInspect = await request(app)
      .get(`/api/v1/subscriptions/workspaces/${personalId}`)
      .set('Authorization', `Bearer ${platformToken}`);
    expect(wsInspect.status).toBe(200);
    expect(wsInspect.body.data.workspace.workspaceType).toBe('personal');
    expect(wsInspect.body.data.workspace.owner.email).toBe('personal.d1@gmail.com');
    expect(wsInspect.body.data.subscription.planCode).toBe('individual_standard');
    expect(wsInspect.body.data.usage.monthlyTransactions).toBe(1);

    // Ensure no personal financial descriptions or amounts leak in payload
    const serialized = JSON.stringify(wsInspect.body.data);
    expect(serialized).not.toContain('CONFIDENTIAL_PERSONAL_TX_SECRET');
    expect(serialized).not.toContain('Medical');
    expect(serialized).not.toContain('4200');

    // Non-Platform Super Admin cannot query /subscriptions/workspaces/:orgId
    const csaInspect = await request(app)
      .get(`/api/v1/subscriptions/workspaces/${companyId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    expect(csaInspect.status).toBe(403);
  });
});
