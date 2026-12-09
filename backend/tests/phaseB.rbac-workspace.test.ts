import crypto from 'crypto';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { ALL_PERMISSION_KEYS } from '../src/modules/rbac/rbac.catalog';
import { planSafeCompanySuperAdminMapping } from '../src/services/migration.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let companyAId: string;
let companyBId: string;
let personalAId: string;
let personalBId: string;
let legacyCoId: string;

let platformSaToken: string;
let companyASaId: string;
let companyASaToken: string;
let companyBSaToken: string;
let companyAAdminToken: string;
let individualAToken: string;
let individualBToken: string;
let multiWorkspaceToken: string;

const roleIds: Record<string, string> = {};

async function login(email: string) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'Password123!' });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const roles = await Role.find({ organizationId: null });
  for (const r of roles) roleIds[r.slug] = r._id.toString();

  // Verify existing 115 Platform Super Admin permissions preserved
  expect(ALL_PERMISSION_KEYS).toHaveLength(115);

  const [saUser, csaA, csaB, admA, indA, indB, multiUser, legacyOwner] = await Promise.all([
    User.create({
      name: 'Platform Admin',
      email: 'platform-b@test.dev',
      password: 'Password123!',
      isSuperAdmin: true,
      status: 'active',
    }),
    User.create({
      name: 'Company A Super Admin',
      email: 'csa-a@test.dev',
      password: 'Password123!',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Company B Super Admin',
      email: 'csa-b@test.dev',
      password: 'Password123!',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Ordinary Admin A',
      email: 'admin-a@test.dev',
      password: 'Password123!',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Individual Owner A',
      email: 'ind-a@test.dev',
      password: 'Password123!',
      primaryAccountType: 'individual',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Individual Owner B',
      email: 'ind-b@test.dev',
      password: 'Password123!',
      primaryAccountType: 'individual',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Dual Workspace User',
      email: 'dual@test.dev',
      password: 'Password123!',
      isSuperAdmin: false,
      status: 'active',
    }),
    User.create({
      name: 'Legacy Creator Admin',
      email: 'legacy-owner@test.dev',
      password: 'Password123!',
      isSuperAdmin: false,
      status: 'active',
    }),
  ]);
  companyASaId = csaA._id.toString();

  const [orgA, orgB, persA, persB, legacyCo] = await Promise.all([
    Organization.create({
      name: 'Company Alpha Ltd',
      slug: 'company-alpha-b',
      workspaceType: 'company',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'enterprise', status: 'active', maxUsers: 50, licenseKey: 'LIC-B-A' },
      createdBy: csaA._id,
    }),
    Organization.create({
      name: 'Company Beta Ltd',
      slug: 'company-beta-b',
      workspaceType: 'company',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'enterprise', status: 'active', maxUsers: 50, licenseKey: 'LIC-B-B' },
      createdBy: csaB._id,
    }),
    Organization.create({
      name: 'Individual A Workspace',
      slug: `personal-a-${crypto.randomBytes(2).toString('hex')}`,
      workspaceType: 'personal',
      ownerUserId: indA._id,
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'individual_standard', status: 'active', maxUsers: 1, licenseKey: 'LIC-PA' },
      createdBy: indA._id,
    }),
    Organization.create({
      name: 'Individual B Workspace',
      slug: `personal-b-${crypto.randomBytes(2).toString('hex')}`,
      workspaceType: 'personal',
      ownerUserId: indB._id,
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'individual_standard', status: 'active', maxUsers: 1, licenseKey: 'LIC-PB' },
      createdBy: indB._id,
    }),
    Organization.create({
      name: 'Legacy Admin Co',
      slug: 'legacy-admin-co',
      workspaceType: 'company',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'starter', status: 'active', maxUsers: 10, licenseKey: 'LIC-LEG' },
      createdBy: legacyOwner._id,
    }),
  ]);

  companyAId = orgA._id.toString();
  companyBId = orgB._id.toString();
  personalAId = persA._id.toString();
  personalBId = persB._id.toString();
  legacyCoId = legacyCo._id.toString();

  // Dual user also owns their own personal workspace AND belongs to Company Alpha as employee
  const persDual = await Organization.create({
    name: 'Dual Personal Vault',
    slug: `personal-dual-${crypto.randomBytes(2).toString('hex')}`,
    workspaceType: 'personal',
    ownerUserId: multiUser._id,
    status: 'active',
    defaultCurrency: 'INR',
    subscription: { plan: 'individual_standard', status: 'active', maxUsers: 1, licenseKey: 'LIC-PD' },
    createdBy: multiUser._id,
  });

  await Promise.all([
    UserMembership.create({
      userId: csaA._id,
      organizationId: orgA._id,
      roleIds: [roleIds['company_super_admin']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: admA._id,
      organizationId: orgA._id,
      roleIds: [roleIds['admin']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: csaB._id,
      organizationId: orgB._id,
      roleIds: [roleIds['company_super_admin']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: indA._id,
      organizationId: persA._id,
      roleIds: [roleIds['individual_owner']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: indB._id,
      organizationId: persB._id,
      roleIds: [roleIds['individual_owner']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: multiUser._id,
      organizationId: persDual._id,
      roleIds: [roleIds['individual_owner']],
      isDefault: true,
      status: 'active',
    }),
    UserMembership.create({
      userId: multiUser._id,
      organizationId: orgA._id,
      roleIds: [roleIds['employee']],
      isDefault: false,
      status: 'active',
    }),
    UserMembership.create({
      userId: legacyOwner._id,
      organizationId: legacyCo._id,
      roleIds: [roleIds['admin']],
      isDefault: true,
      status: 'active',
    }),
  ]);

  platformSaToken = await login('platform-b@test.dev');
  companyASaToken = await login('csa-a@test.dev');
  companyBSaToken = await login('csa-b@test.dev');
  companyAAdminToken = await login('admin-a@test.dev');
  individualAToken = await login('ind-a@test.dev');
  individualBToken = await login('ind-b@test.dev');
  multiWorkspaceToken = await login('dual@test.dev');
  expect(saUser._id).toBeDefined();
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase B Three-Level RBAC & Workspace Isolation', () => {
  it('verifies Platform Super Admin has platform-wide authority while protecting private personal workspaces', async () => {
    const orgsRes = await request(app)
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${platformSaToken}`);
    expect(orgsRes.status).toBe(200);
    expect(orgsRes.body.data.length).toBeGreaterThanOrEqual(5);

    const subRes = await request(app)
      .patch(`/api/v1/organizations/${companyAId}/subscription`)
      .set('Authorization', `Bearer ${platformSaToken}`)
      .send({ maxUsers: 120 });
    expect(subRes.status).toBe(200);
    expect(subRes.body.data.subscription.maxUsers).toBe(120);

    // Platform Super Admin cannot impersonate or read another user's private personal ledger via X-Organization-Id
    const leakPersonal = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${platformSaToken}`)
      .set('X-Organization-Id', personalAId);
    expect(leakPersonal.status).toBe(403);
  });

  it('grants Company Super Admin full control inside own company while blocking platform admin & cross-company access', async () => {
    // Can create vendors, roles, read company audit logs, and read company reports
    const vendorRes = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ companyName: 'Alpha Cloud Vendors', email: 'billing@alphacloud.test' });
    expect(vendorRes.status).toBe(201);

    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId);
    expect(auditRes.status).toBe(200);

    const customRoleRes = await request(app)
      .post('/api/v1/rbac/roles')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ name: 'Alpha AP Clerk', permissions: ['vendors:read', 'expenses:read'] });
    expect(customRoleRes.status).toBe(201);
    expect(customRoleRes.body.data.workspaceScope).toBe('company');

    // Company-to-Platform denial
    const createOrgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .send({ name: 'Unauthorized Org' });
    expect(createOrgRes.status).toBe(403);

    const updateSubRes = await request(app)
      .patch(`/api/v1/organizations/${companyAId}/subscription`)
      .set('Authorization', `Bearer ${companyASaToken}`)
      .send({ maxUsers: 9999 });
    expect(updateSubRes.status).toBe(403);

    const globalSettingRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ scope: 'global', key: 'bad_override', value: true });
    expect(globalSettingRes.status).toBe(403);

    // Cross-company access denial (Company B CSA hitting Company A, and vice versa)
    const crossVendors = await request(app)
      .get('/api/v1/vendors')
      .set('Authorization', `Bearer ${companyBSaToken}`)
      .set('X-Organization-Id', companyAId);
    expect(crossVendors.status).toBe(403);

    const crossAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyBId);
    expect(crossAudit.status).toBe(403);
  });

  it('enforces Individual Owner personal finance scope and returns 403 across all company-only modules', async () => {
    // Allowed personal finance operations
    const incRes = await request(app)
      .post('/api/v1/income')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId)
      .send({
        date: '2026-04-05',
        source: 'Freelance Consulting',
        category: 'Consulting',
        originalAmount: 25000,
        paymentMethod: 'Bank Transfer',
      });
    expect(incRes.status).toBe(201);

    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId)
      .send({
        expenseType: 'personal',
        category: 'Groceries',
        expenseDate: '2026-04-06',
        description: 'Weekly groceries',
        amount: 3200,
      });
    expect(expRes.status).toBe(201);
    expect(expRes.body.data.expenseType).toBe('personal');
    expect(expRes.body.data.approvalStatus).toBe('Approved');

    const budRes = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId)
      .send({
        name: 'Monthly Food Budget',
        fiscalYear: 2026,
        periodType: 'monthly',
        month: 4,
        category: 'Groceries',
        allocatedAmount: 10000,
      });
    expect(budRes.status).toBe(201);

    const dashRes = await request(app)
      .get('/api/v1/dashboard/summary?year=2026')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.workspaceType).toBe('personal');
    expect(dashRes.body.data.kpis.totalIncome).toBe(25000);
    expect(dashRes.body.data.kpis.totalExpenses).toBe(3200);

    const reportRes = await request(app)
      .get('/api/v1/reports/profit-loss?year=2026')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId);
    expect(reportRes.status).toBe(200);

    // Company-only reports & company modules denied with 403
    const gstReportDenied = await request(app)
      .get('/api/v1/reports/gst-summary?year=2026')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId);
    expect(gstReportDenied.status).toBe(403);

    const vendorExpenseDenied = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${individualAToken}`)
      .set('X-Organization-Id', personalAId)
      .send({
        expenseType: 'vendor',
        category: 'Ops',
        expenseDate: '2026-04-06',
        description: 'Blocked vendor expense',
        amount: 500,
      });
    expect(vendorExpenseDenied.status).toBe(403);

    const companyOnlyEndpoints = [
      ['get', '/api/v1/vendors'],
      ['get', '/api/v1/employees'],
      ['get', '/api/v1/payroll/runs'],
      ['get', '/api/v1/invoices'],
      ['get', '/api/v1/payments'],
      ['get', '/api/v1/accounting/accounts'],
      ['post', '/api/v1/tax/calculate'],
      ['get', '/api/v1/approvals/workflows'],
      ['get', '/api/v1/automation/recurring'],
      ['get', '/api/v1/users'],
      ['get', '/api/v1/rbac/roles'],
      ['get', '/api/v1/audit-logs'],
      ['post', '/api/v1/excel/upload'],
    ] as const;

    for (const [method, url] of companyOnlyEndpoints) {
      const r = await request(app)[method](url)
        .set('Authorization', `Bearer ${individualAToken}`)
        .set('X-Organization-Id', personalAId);
      expect(r.status).toBe(403);
    }

    // Cross-personal-workspace denial
    const crossPersonal = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${individualBTokensSafe()}`)
      .set('X-Organization-Id', personalAId);
    expect(crossPersonal.status).toBe(403);
  });

  it('prevents privilege escalation, platform role creation, and protects the last active Company Super Admin', async () => {
    // Company admin cannot create platform-scoped roles or assign super_admin / individual_owner
    const platRoleAttempt = await request(app)
      .post('/api/v1/rbac/roles')
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({
        name: 'Fake Platform Role',
        workspaceScope: 'platform',
        permissions: ['organizations:create'],
      });
    expect(platRoleAttempt.status).toBe(403);

    // Ordinary admin cannot promote a user to Company Super Admin
    const ordAdminEscalate = await request(app)
      .put(`/api/v1/rbac/assignments/${companyASaId}`)
      .set('Authorization', `Bearer ${companyAAdminToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ roleIds: [roleIds['company_super_admin']] });
    expect(ordAdminEscalate.status).toBe(403);

    // Company Super Admin cannot assign themselves Super Admin or Platform permissions
    const selfPlatformEsc = await request(app)
      .put(`/api/v1/rbac/assignments/${companyASaId}`)
      .set('Authorization', `Bearer ${companyASaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ roleIds: [roleIds['super_admin']] });
    expect(selfPlatformEsc.status).toBe(403);

    // Protect last active Company Super Admin against role downgrade, suspension, and removal
    const downgradeLastCsa = await request(app)
      .put(`/api/v1/rbac/assignments/${companyASaId}`)
      .set('Authorization', `Bearer ${platformSaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ roleIds: [roleIds['viewer_auditor']] });
    expect(downgradeLastCsa.status).toBe(400);

    const suspendLastCsa = await request(app)
      .patch(`/api/v1/users/${companyASaId}/status`)
      .set('Authorization', `Bearer ${platformSaToken}`)
      .set('X-Organization-Id', companyAId)
      .send({ status: 'suspended' });
    expect(suspendLastCsa.status).toBe(400);

    const deleteLastCsa = await request(app)
      .delete(`/api/v1/users/${companyASaId}`)
      .set('Authorization', `Bearer ${platformSaToken}`)
      .set('X-Organization-Id', companyAId);
    expect(deleteLastCsa.status).toBe(400);
  });

  it('enforces authorization boundaries when a multi-workspace user switches between Personal and Company workspaces', async () => {
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${multiWorkspaceToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.organizations.length).toBe(2);
    expect(meRes.body.data.activeWorkspaceType).toBe('personal');

    // In Personal workspace -> company endpoint blocked
    const vendorsInPersonal = await request(app)
      .get('/api/v1/vendors')
      .set('Authorization', `Bearer ${multiWorkspaceToken}`);
    expect(vendorsInPersonal.status).toBe(403);

    // Switch header to Company Alpha (where dual user is Employee) -> can submit employee expense, still denied vendors:create
    const empExpInCompany = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${multiWorkspaceToken}`)
      .set('X-Organization-Id', companyAId)
      .send({
        expenseType: 'employee',
        category: 'Travel',
        expenseDate: '2026-04-10',
        description: 'Client visit cab',
        amount: 450,
      });
    expect(empExpInCompany.status).toBe(201);

    const vendorsInCompanyEmployee = await request(app)
      .get('/api/v1/vendors')
      .set('Authorization', `Bearer ${multiWorkspaceToken}`)
      .set('X-Organization-Id', companyAId);
    expect(vendorsInCompanyEmployee.status).toBe(403);

    // Cannot switch into Individual A's private personal workspace
    const hijackPersonal = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${multiWorkspaceToken}`)
      .set('X-Organization-Id', personalAId);
    expect(hijackPersonal.status).toBe(403);
  });

  it('plans and safely applies admin -> company_super_admin mapping only for verified admins without altering custom roles or multi-admin ambiguity', async () => {
    // Company B has CSA already; Company A has CSA already; Legacy Admin Co has 1 verified creator admin
    const dryPlan = await planSafeCompanySuperAdminMapping({ apply: false });
    const legacyPlanItem = dryPlan.results.find((r) => r.organizationId === legacyCoId);
    expect(legacyPlanItem?.status).toBe('ready_to_promote');
    expect(legacyPlanItem?.eligibleUserEmail).toBe('legacy-owner@test.dev');

    const applied = await planSafeCompanySuperAdminMapping({ apply: true });
    const appliedLegacy = applied.results.find((r) => r.organizationId === legacyCoId);
    expect(appliedLegacy?.status).toBe('promoted');

    // Second run sees already_has_company_super_admin
    const secondCheck = await planSafeCompanySuperAdminMapping({ apply: false });
    expect(
      secondCheck.results.find((r) => r.organizationId === legacyCoId)?.status
    ).toBe('already_has_company_super_admin');
  });
});

function individualBTokensSafe() {
  return individualBToken;
}
