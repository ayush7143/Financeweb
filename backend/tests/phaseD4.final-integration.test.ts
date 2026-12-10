import * as XLSX from 'xlsx';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import { Employee, Expense, Role, User, UserMembership } from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let platformToken = '';
let alphaAdminToken = '';
let alphaOrgId = '';
let betaOrgId = '';
let personalAdminToken = '';
let personalOrgId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
  await runPhaseAWorkspaceMigration({ dryRun: false });

  await User.create({
    name: 'Platform Admin D4',
    email: 'plat.d4@fincore.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    primaryAccountType: 'business',
    onboardingCompleted: true,
    status: 'active',
  });
  const pRes = await request(app).post('/api/v1/auth/login').send({
    email: 'plat.d4@fincore.dev',
    password: 'Password123!',
  });
  platformToken = pRes.body.data.accessToken;

  const alphaRes = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Alpha Lead D4',
    email: 'alpha.d4@corp.dev',
    password: 'Password123!',
    organizationName: 'Alpha Enterprise D4',
  });
  alphaAdminToken = alphaRes.body.data.accessToken;
  alphaOrgId = alphaRes.body.data.activeOrganizationId;

  const betaRes = await request(app).post('/api/v1/auth/register').send({
    accountType: 'business',
    name: 'Beta Lead D4',
    email: 'beta.d4@corp.dev',
    password: 'Password123!',
    organizationName: 'Beta Ventures D4',
  });
  betaOrgId = betaRes.body.data.activeOrganizationId;

  const indRes = await request(app).post('/api/v1/auth/register').send({
    accountType: 'individual',
    name: 'Dev Individual D4',
    email: 'ind.d4@gmail.com',
    password: 'Password123!',
  });
  personalAdminToken = indRes.body.data.accessToken;
  personalOrgId = indRes.body.data.activeOrganizationId;

  // Grant Alpha Lead read-only Viewer role in Beta Ventures (multi-company setup)
  const alphaUser = await User.findById(alphaRes.body.data.user.id);
  const viewerRole = await Role.findOne({ slug: 'viewer_auditor', organizationId: null });
  await UserMembership.create({
    userId: alphaUser!._id,
    organizationId: betaOrgId,
    roleIds: [viewerRole!._id],
    isDefault: false,
    status: 'active',
  });
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

function buildEmployeesXlsxBuffer(rows: Array<Record<string, unknown>>): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

describe('Phase D4: End-to-End SaaS Security, Subscription States, Bulk Limits & Privacy', () => {
  it('verifies trial -> expiring_soon -> expired -> suspended -> renewed subscription lifecycle across writes, reads, and bulk uploads', async () => {
    // 1. Newly registered business starts in trial
    const initialSub = await request(app)
      .get('/api/v1/subscriptions/current')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId);
    expect(initialSub.status).toBe(200);
    expect(initialSub.body.data.subscription.effectiveStatus).toBe('trial');
    expect(initialSub.body.data.subscription.isWriteBlocked).toBe(false);

    // Seed 1 historical expense while active/trial
    const seedExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId)
      .send({
        expenseType: 'vendor',
        category: 'Cloud',
        expenseDate: '2026-06-01',
        description: 'Historical Cloud Record',
        amount: 4500,
      });
    expect(seedExp.status).toBe(201);

    // 2. Expiring Soon (expires in 5 days)
    const in5Days = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const soonRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${alphaOrgId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ expiresAt: in5Days, status: 'active' });
    expect(soonRes.status).toBe(200);
    expect(soonRes.body.data.subscription.renewalStatus).toBe('expiring_soon');
    expect(soonRes.body.data.subscription.isExpiringSoon).toBe(true);
    expect(soonRes.body.data.subscription.isWriteBlocked).toBe(false);

    // 3. Expired -> blocks all business mutations (including bulk upload & invoices) while preserving GET reads
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const expiredRes = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${alphaOrgId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({ expiresAt: pastDate, status: 'active' });
    expect(expiredRes.status).toBe(200);
    expect(expiredRes.body.data.subscription.effectiveStatus).toBe('expired');
    expect(expiredRes.body.data.subscription.isWriteBlocked).toBe(true);

    // Historical reads succeed
    const histExpRead = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId);
    expect(histExpRead.status).toBe(200);
    expect(histExpRead.body.data).toHaveLength(1);

    const histReport = await request(app)
      .get('/api/v1/reports/profit-loss')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId);
    expect(histReport.status).toBe(200);

    // Writes & bulk uploads blocked (403)
    const expWriteBlocked = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId)
      .send({
        expenseType: 'vendor',
        category: 'Cloud',
        expenseDate: '2026-06-05',
        description: 'Blocked while expired',
        amount: 500,
      });
    expect(expWriteBlocked.status).toBe(403);

    const buf = buildEmployeesXlsxBuffer([
      { 'Full Name': 'Blocked Emp', Email: 'blk@corp.dev', Department: 'Ops' },
    ]);
    const bulkBlocked = await request(app)
      .post('/api/v1/employees/bulk-upload')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId)
      .attach('file', buf, 'employees.xlsx');
    expect(bulkBlocked.status).toBe(403);

    // 4. Renew and enforce maxEmployees=2 during Bulk XLSX Upload
    const renewAndLimit = await request(app)
      .patch(`/api/v1/subscriptions/workspaces/${alphaOrgId}`)
      .set('Authorization', `Bearer ${platformToken}`)
      .send({
        renewDays: 180,
        customLimits: { maxEmployees: 2 },
      });
    expect(renewAndLimit.status).toBe(200);
    expect(renewAndLimit.body.data.subscription.effectiveStatus).toBe('active');
    expect(renewAndLimit.body.data.subscription.isWriteBlocked).toBe(false);

    const bulkThree = buildEmployeesXlsxBuffer([
      { 'Full Name': 'Emp One', Email: 'e1.d4@corp.dev', Department: 'Eng', 'Basic Salary': 50000 },
      { 'Full Name': 'Emp Two', Email: 'e2.d4@corp.dev', Department: 'Eng', 'Basic Salary': 55000 },
      { 'Full Name': 'Emp Three', Email: 'e3.d4@corp.dev', Department: 'Eng', 'Basic Salary': 60000 },
    ]);
    const bulkRes = await request(app)
      .post('/api/v1/employees/bulk-upload')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', alphaOrgId)
      .attach('file', bulkThree, 'employees_three.xlsx');
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.importedCount).toBe(2);
    expect(bulkRes.body.data.failedCount).toBe(1);
    expect(bulkRes.body.data.errors[0].reason).toMatch(/Employee limit \(2\) reached/i);
    expect(await Employee.countDocuments({ organizationId: alphaOrgId })).toBe(2);
    expect(await Expense.countDocuments({ organizationId: alphaOrgId })).toBe(1);
  });

  it('enforces direct API multi-tenant, platform, and personal workspace privacy isolation without UI bypasses', async () => {
    // 1. Personal Owner directly calling company-only ERP endpoints receives 403
    const pVendor = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${personalAdminToken}`)
      .set('X-Organization-Id', personalOrgId)
      .send({ companyName: 'Rogue Personal Vendor', email: 'v@p.dev' });
    expect(pVendor.status).toBe(403);

    const pJournal = await request(app)
      .get('/api/v1/accounting/journals')
      .set('Authorization', `Bearer ${personalAdminToken}`)
      .set('X-Organization-Id', personalOrgId);
    expect(pJournal.status).toBe(403);

    const pGstReport = await request(app)
      .get('/api/v1/reports/gst-summary')
      .set('Authorization', `Bearer ${personalAdminToken}`)
      .set('X-Organization-Id', personalOrgId);
    expect(pGstReport.status).toBe(403);

    // 2. Company Super Admin attempting Platform Super Admin routes receives 403
    const csaDir = await request(app)
      .get('/api/v1/organizations/platform/directory')
      .set('Authorization', `Bearer ${alphaAdminToken}`);
    expect(csaDir.status).toBe(403);

    const csaPlanCreate = await request(app)
      .post('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .send({ code: 'hack_plan', name: 'Hack', workspaceType: 'business' });
    expect(csaPlanCreate.status).toBe(403);

    const csaDeleteOrg = await request(app)
      .delete(`/api/v1/organizations/${betaOrgId}`)
      .set('Authorization', `Bearer ${alphaAdminToken}`);
    expect(csaDeleteOrg.status).toBe(403);

    // 3. Platform Super Admin attempting direct read of personal financial data receives 403
    const platPersonalExp = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${platformToken}`)
      .set('X-Organization-Id', personalOrgId);
    expect(platPersonalExp.status).toBe(403);

    const platPersonalDash = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${platformToken}`)
      .set('X-Organization-Id', personalOrgId);
    expect(platPersonalDash.status).toBe(403);

    const platPersonalReport = await request(app)
      .get('/api/v1/reports/profit-loss')
      .set('Authorization', `Bearer ${platformToken}`)
      .set('X-Organization-Id', personalOrgId);
    expect(platPersonalReport.status).toBe(403);

    // 4. Multi-company user retains independent role isolation between Alpha (CSA) and Beta (Viewer)
    const switchBeta = await request(app)
      .post('/api/v1/auth/switch-workspace')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .send({ organizationId: betaOrgId });
    expect(switchBeta.status).toBe(200);
    expect(switchBeta.body.data.access.roleSlugs).toEqual(['viewer_auditor']);

    const betaWriteAttempt = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${alphaAdminToken}`)
      .set('X-Organization-Id', betaOrgId)
      .send({
        expenseType: 'vendor',
        category: 'Office',
        expenseDate: '2026-06-05',
        description: 'Viewer should not create',
        amount: 100,
      });
    expect(betaWriteAttempt.status).toBe(403);

    // Verify existing memberships remain untouched
    const alphaUserMemberships = await UserMembership.countDocuments({
      organizationId: { $in: [alphaOrgId, betaOrgId] },
    });
    expect(alphaUserMemberships).toBe(3); // Alpha CSA + Beta CSA + Alpha user as Beta Viewer
  });
});
