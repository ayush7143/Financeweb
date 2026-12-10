import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import {
  AuditLog,
  Expense,
  User,
  UserMembership,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let platformToken = '';
let alphaAdminToken = '';
let betaAdminToken = '';
let individualToken = '';
let alphaOrgId = '';
let betaOrgId = '';
let personalOrgId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
  await runPhaseAWorkspaceMigration({ dryRun: false });

  await User.create({
    name: 'Platform Admin',
    email: 'plat.d2@fincore.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    primaryAccountType: 'business',
    onboardingCompleted: true,
    status: 'active',
  });
  const platLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'plat.d2@fincore.dev',
    password: 'Password123!',
  });
  platformToken = platLogin.body.data.accessToken;

  const alphaReg = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Alpha Admin',
    email: 'alpha.d2@alpha.dev',
    password: 'Password123!',
    organizationName: 'Alpha Fintech Corp',
    gstin: '27AAACA1111A1Z1',
    businessType: 'Private Limited',
  });
  alphaAdminToken = alphaReg.body.data.accessToken;
  alphaOrgId = alphaReg.body.data.activeOrganizationId;

  const betaReg = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Beta Admin',
    email: 'beta.d2@beta.dev',
    password: 'Password123!',
    organizationName: 'Beta Logistics LLP',
  });
  betaAdminToken = betaReg.body.data.accessToken;
  betaOrgId = betaReg.body.data.activeOrganizationId;

  const indReg = await request(app).post('/api/v1/auth/register').send({
    accountType: 'individual',
    name: 'Priya Personal',
    email: 'priya.d2@personal.dev',
    password: 'Password123!',
  });
  individualToken = indReg.body.data.accessToken;
  personalOrgId = indReg.body.data.activeOrganizationId;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase D2: Platform Super Admin Organization Management & Privacy', () => {
  it('provides platform overview analytics and filtered/paginated directory strictly to Platform Super Admin', async () => {
    // Non-Platform roles receive 403
    const csaOverview = await request(app)
      .get('/api/v1/organizations/platform/overview')
      .set('Authorization', `Bearer ${alphaAdminToken}`);
    expect(csaOverview.status).toBe(403);

    const indDirectory = await request(app)
      .get('/api/v1/organizations/platform/directory')
      .set('Authorization', `Bearer ${individualToken}`);
    expect(indDirectory.status).toBe(403);

    // Platform Super Admin receives complete overview metrics
    const overviewRes = await request(app)
      .get('/api/v1/organizations/platform/overview')
      .set('Authorization', `Bearer ${platformToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.totals.totalWorkspaces).toBeGreaterThanOrEqual(3);
    expect(overviewRes.body.data.totals.companyWorkspaces).toBeGreaterThanOrEqual(2);
    expect(overviewRes.body.data.totals.personalWorkspaces).toBeGreaterThanOrEqual(1);
    expect(overviewRes.body.data.planDistribution.length).toBeGreaterThanOrEqual(2);
    expect(overviewRes.body.data.growthTrend).toHaveLength(6);

    // Server-side directory filters: workspaceType, search, pagination
    const companyOnly = await request(app)
      .get('/api/v1/organizations/platform/directory')
      .query({ workspaceType: 'company', search: 'Alpha', page: 1, limit: 5 })
      .set('Authorization', `Bearer ${platformToken}`);
    expect(companyOnly.status).toBe(200);
    expect(companyOnly.body.data).toHaveLength(1);
    expect(companyOnly.body.data[0].name).toBe('Alpha Fintech Corp');
    expect(companyOnly.body.data[0].primaryContact.email).toBe('alpha.d2@alpha.dev');
    expect(companyOnly.body.data[0].memberCount).toBe(1);
    expect(companyOnly.body.meta.total).toBe(1);

    const personalOnly = await request(app)
      .get('/api/v1/organizations/platform/directory')
      .query({ workspaceType: 'personal' })
      .set('Authorization', `Bearer ${platformToken}`);
    expect(personalOnly.status).toBe(200);
    expect(personalOnly.body.data.every((d: { workspaceType: string }) => d.workspaceType === 'personal')).toBe(true);
  });

  it('returns company profile/members/usage cleanly while protecting personal financial records and cross-tenant details', async () => {
    // Seed personal financial expense (must NEVER leak in Platform inspection)
    const pExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${individualToken}`)
      .set('X-Organization-Id', personalOrgId)
      .send({
        expenseType: 'personal',
        category: 'Personal Investment',
        expenseDate: '2026-06-01',
        description: 'PRIVATE_RETIREMENT_ACCOUNT_9988',
        amount: 75000,
      });
    expect(pExp.status).toBe(201);

    // Platform Super Admin inspects Company details -> gets company metadata, members, roles, counts
    const alphaDetails = await request(app)
      .get(`/api/v1/organizations/${alphaOrgId}/details`)
      .set('Authorization', `Bearer ${platformToken}`);
    expect(alphaDetails.status).toBe(200);
    expect(alphaDetails.body.data.workspace.name).toBe('Alpha Fintech Corp');
    expect(alphaDetails.body.data.workspace.gstin).toBe('27AAACA1111A1Z1');
    expect(alphaDetails.body.data.members).toHaveLength(1);
    expect(alphaDetails.body.data.members[0].roles[0].slug).toBe('company_super_admin');
    expect(alphaDetails.body.data.companyCounts).toEqual({
      vendors: 0,
      invoices: 0,
      payrollRuns: 0,
    });
    expect(alphaDetails.body.data.privacyNotice).toBeNull();

    // Platform Super Admin inspects Personal workspace details -> metadata, owner, plan & counts ONLY
    const personalDetails = await request(app)
      .get(`/api/v1/organizations/${personalOrgId}/details`)
      .set('Authorization', `Bearer ${platformToken}`);
    expect(personalDetails.status).toBe(200);
    expect(personalDetails.body.data.workspace.workspaceType).toBe('personal');
    expect(personalDetails.body.data.owner.email).toBe('priya.d2@personal.dev');
    expect(personalDetails.body.data.usage.monthlyTransactions).toBe(1);
    expect(personalDetails.body.data.companyCounts).toBeNull();
    expect(personalDetails.body.data.privacyNotice).toMatch(/strictly private/i);

    const leakedCheck = JSON.stringify(personalDetails.body.data);
    expect(leakedCheck).not.toContain('PRIVATE_RETIREMENT_ACCOUNT_9988');
    expect(leakedCheck).not.toContain('Personal Investment');
    expect(leakedCheck).not.toContain('75000');

    // Cross-tenant isolation: Beta Admin cannot inspect Alpha details or Personal details
    const betaChecksAlpha = await request(app)
      .get(`/api/v1/organizations/${alphaOrgId}/details`)
      .set('Authorization', `Bearer ${betaAdminToken}`)
      .set('X-Organization-Id', betaOrgId);
    expect(betaChecksAlpha.status).toBe(403);

    const betaChecksPersonal = await request(app)
      .get(`/api/v1/organizations/${personalOrgId}/details`)
      .set('Authorization', `Bearer ${betaAdminToken}`)
      .set('X-Organization-Id', betaOrgId);
    expect(betaChecksPersonal.status).toBe(403);
  });

  it('requires reason and exact workspace name confirmation to suspend/activate without deleting financial records or memberships', async () => {
    // Create an expense in Alpha Fintech Corp prior to suspension
    const alphaExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId)
      .send({
        expenseType: 'vendor',
        category: 'Legal',
        expenseDate: '2026-06-02',
        description: 'Compliance Filing Fee',
        amount: 5000,
      });
    expect(alphaExp.status).toBe(201);

    // Non-Platform Admin cannot suspend or activate
    const unauthorizedSuspend = await request(app)
      .patch(`/api/v1/organizations/${betaOrgId}/status`)
      .set('Authorization', `Bearer ${betaAdminToken}`)
      .send({
        status: 'suspended',
        reason: 'Unauthorized attempt',
        confirmName: 'Beta Logistics LLP',
      });
    expect(unauthorizedSuspend.status).toBe(403);

    // Safeguard 1: missing or short reason rejected (400)
    const missingReason = await request(app)
      .patch(`/api/v1/organizations/${alphaOrgId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        status: 'suspended',
        reason: 'no',
        confirmName: 'Alpha Fintech Corp',
      });
    expect(missingReason.status).toBe(400);

    // Safeguard 2: wrong confirmName rejected (400) — prevents suspending wrong organization
    const wrongConfirm = await request(app)
      .patch(`/api/v1/organizations/${alphaOrgId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        status: 'suspended',
        reason: 'Billing compliance audit hold',
        confirmName: 'Beta Logistics LLP',
      });
    expect(wrongConfirm.status).toBe(400);

    // Valid safeguarded suspension
    const suspendRes = await request(app)
      .patch(`/api/v1/organizations/${alphaOrgId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        status: 'suspended',
        reason: 'Billing compliance audit hold',
        confirmName: 'Alpha Fintech Corp',
      });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.status).toBe('suspended');

    // Suspended company cannot access tenant endpoints
    const blockedWhileSuspended = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId);
    expect(blockedWhileSuspended.status).toBe(403);

    // Verify financial records and memberships were NOT deleted
    expect(await Expense.countDocuments({ organizationId: alphaOrgId })).toBe(1);
    expect(await UserMembership.countDocuments({ organizationId: alphaOrgId })).toBe(1);

    // Verify immutable audit log entry captured reason
    const suspendAudit = await AuditLog.findOne({
      organizationId: alphaOrgId,
      action: 'organization_suspended',
    }).sort({ createdAt: -1 });
    expect(suspendAudit).toBeTruthy();
    expect((suspendAudit?.newValues as { reason?: string })?.reason).toBe(
      'Billing compliance audit hold'
    );

    // Valid safeguarded activation restores access
    const activateRes = await request(app)
      .patch(`/api/v1/organizations/${alphaOrgId}/status`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        status: 'active',
        reason: 'Compliance hold resolved',
        confirmName: 'Alpha Fintech Corp',
      });
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.status).toBe('active');

    const restoredRead = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId);
    expect(restoredRead.status).toBe(200);
    expect(restoredRead.body.data).toHaveLength(1);
  });
});
