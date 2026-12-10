import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import { provisionPersonalWorkspace } from '../src/modules/auth/workspaceProvisioning';
import { Organization, Role, User, UserMembership } from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let multiUserToken = '';
let outsiderToken = '';
let platformToken = '';
let personalWsId = '';
let companyAId = '';
let companyBId = '';
let suspendedCompanyId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
  await runPhaseAWorkspaceMigration({ dryRun: false });

  await User.create({
    name: 'Platform Admin',
    email: 'plat.d3@fincore.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    primaryAccountType: 'business',
    onboardingCompleted: true,
    status: 'active',
  });
  const platLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'plat.d3@fincore.dev',
    password: 'Password123!',
  });
  platformToken = platLogin.body.data.accessToken;

  // Company A via normal registration -> user becomes company_super_admin of Alpha Corp
  const regA = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Riya MultiWorkspace',
    email: 'riya.d3@multi.dev',
    password: 'Password123!',
    organizationName: 'Alpha Corp D3',
  });
  multiUserToken = regA.body.data.accessToken;
  companyAId = regA.body.data.activeOrganizationId;

  const multiUser = await User.findById(regA.body.data.user.id);

  // Provision Riya's personal workspace too
  const personalWs = await provisionPersonalWorkspace(multiUser!);
  personalWsId = personalWs._id.toString();

  // Company B created by outsider, Riya added ONLY as Viewer / Auditor
  const regB = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Outsider Director',
    email: 'outsider.d3@beta.dev',
    password: 'Password123!',
    organizationName: 'Beta Ops D3',
  });
  outsiderToken = regB.body.data.accessToken;
  companyBId = regB.body.data.activeOrganizationId;

  const viewerRole = await Role.findOne({ slug: 'viewer_auditor', organizationId: null });
  await UserMembership.create({
    userId: multiUser!._id,
    organizationId: companyBId,
    roleIds: [viewerRole!._id],
    isDefault: false,
    status: 'active',
  });

  // Company C suspended
  const suspendedOrg = await Organization.create({
    name: 'Suspended Co D3',
    slug: 'suspended-co-d3',
    workspaceType: 'company',
    status: 'suspended',
    defaultCurrency: 'INR',
    subscription: {
      plan: 'starter',
      status: 'active',
      maxUsers: 10,
      licenseKey: 'LIC-SUSP-D3',
    },
  });
  suspendedCompanyId = suspendedOrg._id.toString();
  await UserMembership.create({
    userId: multiUser!._id,
    organizationId: suspendedOrg._id,
    roleIds: [viewerRole!._id],
    isDefault: false,
    status: 'active',
  });
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase D3: Multi-Workspace Experience, Switch Validation & Personal Dashboard', () => {
  it('validates POST /auth/switch-workspace on backend and refreshes independent roles/permissions without carry-over', async () => {
    // 1. Switch into Company A -> Company Super Admin permissions
    const swA = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .send({ organizationId: companyAId });
    expect(swA.status).toBe(200);
    expect(swA.body.data.activeOrganizationId).toBe(companyAId);
    expect(swA.body.data.activeWorkspaceType).toBe('company');
    expect(swA.body.data.access.roleSlugs).toEqual(['company_super_admin']);
    expect(swA.body.data.access.permissions).toContain('vendors:create');

    // 2. Switch into Company B -> Viewer role ONLY (Company A permissions do NOT carry over!)
    const swB = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .send({ organizationId: companyBId });
    expect(swB.status).toBe(200);
    expect(swB.body.data.activeOrganizationId).toBe(companyBId);
    expect(swB.body.data.activeWorkspaceType).toBe('company');
    expect(swB.body.data.access.roleSlugs).toEqual(['viewer_auditor']);
    expect(swB.body.data.access.permissions).not.toContain('vendors:create');

    // Verify backend rejects Company B write even with multiUserToken
    const bWrite = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .set('X-Organization-Id', companyBId)
      .send({ companyName: 'Unauthorized Beta Vendor', email: 'v@b.dev' });
    expect(bWrite.status).toBe(403);

    // 3. Switch into Personal Workspace with setDefault=true -> Individual Owner ONLY
    const swP = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .send({ organizationId: personalWsId, setDefault: true });
    expect(swP.status).toBe(200);
    expect(swP.body.data.activeOrganizationId).toBe(personalWsId);
    expect(swP.body.data.activeWorkspaceType).toBe('personal');
    expect(swP.body.data.access.roleSlugs).toEqual(['individual_owner']);
    expect(swP.body.data.subscription.planCode).toBe('individual_standard');

    // Default membership updated cleanly
    const defaultMemberships = await UserMembership.find({
      organizationId: personalWsId,
      isDefault: true,
    });
    expect(defaultMemberships).toHaveLength(1);

    // 4. Outsider & Platform Super Admin CANNOT switch into Riya's Personal Workspace
    const outsiderSwitch = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ organizationId: personalWsId });
    expect(outsiderSwitch.status).toBe(403);

    const platSwitchPersonal = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ organizationId: personalWsId });
    expect(platSwitchPersonal.status).toBe(403);

    // 5. Regular user cannot switch into a suspended organization
    const suspendedSwitch = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .send({ organizationId: suspendedCompanyId });
    expect(suspendedSwitch.status).toBe(403);
  });

  it('computes accurate Personal Dashboard income, expenses, net savings, cash outflow and category breakdown isolated from companies', async () => {
    const currentYear = new Date().getFullYear();

    // Seed Company A expense (must NEVER appear in Personal Dashboard)
    const compExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .set('X-Organization-Id', companyAId)
      .send({
        expenseType: 'vendor',
        category: 'Corporate Hosting',
        expenseDate: `${currentYear}-05-10`,
        description: 'COMPANY_ONLY_SERVER_BILL',
        amount: 99000,
      });
    expect(compExp.status).toBe(201);

    // Seed Personal Income (₹80,000) & Personal Expense (₹25,000) + Personal Budget
    const pIncome = await request(app)
      .post('/api/v1/income')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .set('X-Organization-Id', personalWsId)
      .send({
        source: 'Salary Deposit',
        category: 'Salary',
        date: `${currentYear}-05-01`,
        originalAmount: 80000,
        paymentMethod: 'Bank Transfer',
        status: 'Received',
      });
    expect(pIncome.status).toBe(201);

    const pExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${multiUserToken}`)
      .set('X-Organization-Id', personalWsId)
      .send({
        expenseType: 'personal',
        category: 'Groceries',
        expenseDate: `${currentYear}-05-05`,
        description: 'Monthly Groceries',
        amount: 25000,
      });
    expect(pExp.status).toBe(201);

    // Fetch Personal Dashboard summary
    const pDash = await request(app)
      .get('/api/v1/dashboard/summary')
      .query({ year: currentYear })
      .set('Authorization', `Bearer ${multiUserToken}`)
      .set('X-Organization-Id', personalWsId);
    expect(pDash.status).toBe(200);
    expect(pDash.body.data.workspaceType).toBe('personal');
    expect(pDash.body.data.kpis.totalIncome).toBe(80000);
    expect(pDash.body.data.kpis.totalExpenses).toBe(25000);
    expect(pDash.body.data.kpis.netProfitLoss).toBe(55000);
    expect(pDash.body.data.cashFlow.inflow).toBe(80000);
    expect(pDash.body.data.cashFlow.outflow).toBe(25000);
    expect(pDash.body.data.cashFlow.netCashFlow).toBe(55000);
    expect(pDash.body.data.categoryBreakdown).toEqual([{ category: 'Groceries', amount: 25000 }]);

    // Company A expense must not bleed into Personal Dashboard
    expect(JSON.stringify(pDash.body.data)).not.toContain('COMPANY_ONLY_SERVER_BILL');
    expect(JSON.stringify(pDash.body.data)).not.toContain('Corporate Hosting');
  });
});
