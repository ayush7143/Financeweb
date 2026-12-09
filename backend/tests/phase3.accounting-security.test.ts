import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { validateMagicBytes } from '../src/middleware/upload';
import {
  Organization,
  Role,
  User,
  UserMembership,
  JournalEntry,
  Expense,
  Notification,
  AuditLog,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgAId: string;
let orgBId: string;
let accToken: string;
let fmToken: string;
let adminToken: string;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const [orgA, orgB] = await Organization.create([
    {
      name: 'Org Alpha',
      slug: 'org-alpha',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'enterprise', status: 'active', maxUsers: 50, licenseKey: 'LIC-A' },
    },
    {
      name: 'Org Beta',
      slug: 'org-beta',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: { plan: 'enterprise', status: 'active', maxUsers: 50, licenseKey: 'LIC-B' },
    },
  ]);
  orgAId = orgA._id.toString();
  orgBId = orgB._id.toString();

  const roles = await Role.find({ organizationId: null });
  const roleMap = new Map(roles.map((r) => [r.slug, r._id]));

  const createMember = async (email: string, name: string, slug: string) => {
    const u = await User.create({
      name,
      email,
      password: 'Password123!',
      authProvider: 'local',
      status: 'active',
    });
    await UserMembership.create({
      userId: u._id,
      organizationId: orgA._id,
      roleIds: [roleMap.get(slug)!],
      isDefault: true,
      status: 'active',
    });
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123!' });
    return res.body.data.accessToken as string;
  };

  accToken = await createMember('acc-p3@test.dev', 'Accountant P3', 'accountant');
  fmToken = await createMember('fm-p3@test.dev', 'Finance Manager P3', 'finance_manager');
  adminToken = await createMember('admin-p3@test.dev', 'Admin P3', 'admin');
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Double-Entry Accounting, Trial Balance & Balance Sheet', () => {
  let manualJournalId: string;

  test('rejects unbalanced journal entries and posts balanced ones with immutable reversal', async () => {
    const badRes = await request(app)
      .post('/api/v1/accounting/journals')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        entryDate: new Date().toISOString(),
        description: 'Unbalanced entry',
        lines: [
          { accountCode: '5000', debit: 1000, credit: 0 },
          { accountCode: '1010', debit: 0, credit: 900 },
        ],
      });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post('/api/v1/accounting/journals')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        entryDate: new Date().toISOString(),
        description: 'Initial Capital Contribution',
        lines: [
          { accountCode: '1010', debit: 100000, credit: 0 },
          { accountCode: '3000', debit: 0, credit: 100000 },
        ],
      });
    expect(okRes.status).toBe(201);
    manualJournalId = okRes.body.data._id;

    // Reverse journal entry
    const revRes = await request(app)
      .post(`/api/v1/accounting/journals/${manualJournalId}/reverse`)
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId)
      .send({ reason: 'Entered under wrong date' });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.original.status).toBe('Reversed');

    // Second reversal blocked
    const dupRev = await request(app)
      .post(`/api/v1/accounting/journals/${manualJournalId}/reverse`)
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId)
      .send({ reason: 'Duplicate reverse' });
    expect(dupRev.status).toBe(409);

    // Direct deletion blocked
    await expect(JournalEntry.deleteMany({})).rejects.toThrow(/immutable/i);
  });

  test('auto-posts journals for income, expense approval, and payment and balances Trial Balance & Balance Sheet', async () => {
    // Re-post capital
    await request(app)
      .post('/api/v1/accounting/journals')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        entryDate: new Date().toISOString(),
        description: 'Share Capital',
        lines: [
          { accountCode: '1010', debit: 200000, credit: 0 },
          { accountCode: '3000', debit: 0, credit: 200000 },
        ],
      });

    // Record income (with GST)
    const incRes = await request(app)
      .post('/api/v1/income')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        date: new Date().toISOString(),
        source: 'Enterprise Retainer',
        category: 'Services',
        originalAmount: 50000,
        gstAmount: 9000,
        paymentMethod: 'Bank Transfer',
      });
    expect(incRes.status).toBe(201);

    // Create & approve vendor expense (with GST & TDS)
    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        expenseType: 'vendor',
        category: 'Software/Licenses',
        expenseDate: new Date().toISOString(),
        description: 'Cloud License',
        vendorName: 'CloudCo',
        invoiceNumber: 'INV-CC-001',
        amount: 10000,
        gstRatePercent: 18,
        tdsRatePercent: 10,
        supplyType: 'intra_state',
        submitForApproval: false,
      });
    expect(expRes.status).toBe(201);

    const appRes = await request(app)
      .post(`/api/v1/expenses/${expRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId);
    expect(appRes.status).toBe(200);

    // Pay expense
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        paymentDirection: 'outbound',
        paymentCategory: 'vendor_payment',
        expenseId: expRes.body.data._id,
        amount: 10800,
        paymentMethod: 'neft_rtgs',
        paymentReference: 'UTR-ACC-101',
      });
    expect(payRes.status).toBe(201);

    const tbRes = await request(app)
      .get('/api/v1/accounting/trial-balance')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId);
    expect(tbRes.status).toBe(200);
    expect(tbRes.body.data.totals.isBalanced).toBe(true);
    expect(tbRes.body.data.totals.totalDebit).toBe(tbRes.body.data.totals.totalCredit);

    const bsRes = await request(app)
      .get('/api/v1/accounting/balance-sheet')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId);
    expect(bsRes.status).toBe(200);
    expect(bsRes.body.data.totals.isBalanced).toBe(true);
    expect(bsRes.body.data.totals.totalAssets).toBe(bsRes.body.data.totals.totalLiabilitiesAndEquity);
  });
});

describe('Security Hardening, Lockout, Tenant File Isolation & Automation', () => {
  test('locks account after 5 failed login attempts and records audit log', async () => {
    await User.create({
      name: 'Lockout Victim',
      email: 'lockout@test.dev',
      password: 'Password123!',
      authProvider: 'local',
      status: 'active',
    });

    for (let i = 0; i < 5; i++) {
      const fail = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'lockout@test.dev', password: 'WrongPassword!' });
      expect(fail.status).toBe(401);
    }

    // Even valid password is now blocked while locked
    const lockedAttempt = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@test.dev', password: 'Password123!' });
    expect(lockedAttempt.status).toBe(401);
    expect(lockedAttempt.body.error.message).toMatch(/locked/i);

    const lockAudit = await AuditLog.findOne({ action: 'account_locked', userEmail: 'lockout@test.dev' });
    expect(lockAudit).not.toBeNull();
  });

  test('blocks cross-organization access, cross-org uploads, and spoofed executable files', async () => {
    const crossOrg = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgBId);
    expect(crossOrg.status).toBe(403);

    const crossFile = await request(app)
      .get(`/uploads/${orgBId}__secret-receipt.pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgAId);
    expect(crossFile.status).toBe(403);

    // Executable MZ header disguised as .pdf is rejected
    expect(validateMagicBytes(Buffer.from('MZ\x90\x00exe'), 'invoice.pdf')).toBe(false);
    expect(validateMagicBytes(Buffer.from('%PDF-1.7\n...'), 'invoice.pdf')).toBe(true);

    // Health & readiness probes
    const health = await request(app).get('/api/v1/health/ready');
    expect(health.status).toBe(200);
    expect(health.body.data.db).toBe('connected');
  });

  test('detects duplicate vendor invoices, budget thresholds, transaction anomalies, and runs recurring templates idempotently', async () => {
    // Duplicate invoice number check
    const dupInv = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        expenseType: 'vendor',
        category: 'Software/Licenses',
        expenseDate: new Date().toISOString(),
        description: 'Duplicate bill',
        vendorName: 'CloudCo',
        invoiceNumber: 'INV-CC-001',
        amount: 10000,
      });
    expect(dupInv.status).toBe(409);

    // Budget creation + threshold alert on expense approval
    await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        name: 'Travel Cap',
        fiscalYear: new Date().getFullYear(),
        periodType: 'yearly',
        category: 'Travel',
        allocatedAmount: 5000,
        alertThresholdPercent: 80,
      });

    // Seed 3 small travel expenses to trigger anomaly on 4th huge expense
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${accToken}`)
        .set('X-Organization-Id', orgAId)
        .send({
          expenseType: 'employee',
          category: 'Travel',
          expenseDate: new Date().toISOString(),
          description: `Cab ${i}`,
          amount: 500,
          submitForApproval: false,
        });
    }

    const hugeTravel = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        expenseType: 'employee',
        category: 'Travel',
        expenseDate: new Date().toISOString(),
        description: 'Charter Flight Anomaly',
        amount: 4500,
        submitForApproval: false,
      });
    expect(hugeTravel.status).toBe(201);

    await request(app)
      .post(`/api/v1/expenses/${hugeTravel.body.data._id}/approve`)
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId);

    const alerts = await Notification.find({ organizationId: orgAId });
    expect(alerts.some((a) => a.title.includes('Anomaly Alert'))).toBe(true);
    expect(alerts.some((a) => a.title.includes('Budget Alert'))).toBe(true);

    // Recurring schedule idempotency
    await request(app)
      .post('/api/v1/automation/recurring')
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId)
      .send({
        name: 'Monthly Office Lease',
        templateType: 'expense',
        frequency: 'monthly',
        nextRunDate: new Date(Date.now() - 3600 * 1000).toISOString(),
        payload: { amount: 25000, category: 'Rent', description: 'Office Lease' },
      });

    const run1 = await request(app)
      .post('/api/v1/automation/run-due')
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId);
    expect(run1.status).toBe(200);
    expect(run1.body.data.recurringCreated).toBe(1);

    // Re-running immediately produces 0 new items (idempotent)
    const run2 = await request(app)
      .post('/api/v1/automation/run-due')
      .set('Authorization', `Bearer ${fmToken}`)
      .set('X-Organization-Id', orgAId);
    expect(run2.status).toBe(200);
    expect(run2.body.data.recurringCreated).toBe(0);

    const leaseCount = await Expense.countDocuments({
      organizationId: orgAId,
      description: { $regex: 'Office Lease' },
    });
    expect(leaseCount).toBe(1);

    // Notification preferences update
    const prefRes = await request(app)
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${fmToken}`)
      .send({ emailEnabled: false, budgetAlerts: true });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.emailEnabled).toBe(false);
  });
});
