import crypto from 'crypto';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { ensureDefaultWorkflows } from '../src/modules/approvals/approval.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
  AuditLog,
  Payment,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgId: string;
let tokens: Record<string, string> = {};
let refreshTokens: Record<string, string> = {};
let userIds: Record<string, string> = {};
let roleIds: Record<string, string> = {};

async function loginAs(email: string, password = 'Password123!') {
  const resp = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(resp.status).toBe(200);
  return {
    accessToken: resp.body.data.accessToken as string,
    refreshToken: resp.body.data.refreshToken as string,
  };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const org = await Organization.create({
    name: 'Test Corp',
    slug: 'test-corp',
    status: 'active',
    gstin: '27AABCT1234F1Z5',
    defaultCurrency: 'INR',
    subscription: {
      plan: 'enterprise',
      status: 'active',
      maxUsers: 50,
      licenseKey: 'LIC-TEST-001',
    },
  });
  orgId = org._id.toString();

  const roles = await Role.find({ organizationId: null });
  for (const r of roles) {
    roleIds[r.slug] = r._id.toString();
  }

  const seedUsers = [
    { key: 'super_admin', email: 'sa@test.dev', name: 'Super Admin', super: true },
    { key: 'admin', email: 'admin@test.dev', name: 'Org Admin', super: false },
    { key: 'finance_manager', email: 'fm@test.dev', name: 'Finance Manager', super: false },
    { key: 'accountant', email: 'acc@test.dev', name: 'Accountant', super: false },
    { key: 'hr_payroll_manager', email: 'hr@test.dev', name: 'HR Lead', super: false },
    { key: 'employee', email: 'emp1@test.dev', name: 'Employee One', super: false },
    { key: 'employee2', email: 'emp2@test.dev', name: 'Employee Two', super: false },
    { key: 'viewer_auditor', email: 'auditor@test.dev', name: 'Viewer Auditor', super: false },
  ];

  for (const u of seedUsers) {
    const created = await User.create({
      name: u.name,
      email: u.email,
      password: 'Password123!',
      isSuperAdmin: u.super,
      authProvider: 'local',
      status: 'active',
    });
    userIds[u.key] = created._id.toString();
    const roleSlug = u.key === 'employee2' ? 'employee' : u.key;
    await UserMembership.create({
      userId: created._id,
      organizationId: org._id,
      roleIds: [roleIds[roleSlug]],
      isDefault: true,
      status: 'active',
    });
    const t = await loginAs(u.email);
    tokens[u.key] = t.accessToken;
    refreshTokens[u.key] = t.refreshToken;
  }

  await ensureDefaultWorkflows(org._id, userIds['admin']);
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Security, Authentication & RBAC Enforcement', () => {
  test('rejects unauthenticated access to all protected financial endpoints', async () => {
    const res1 = await request(app).get('/api/v1/expenses');
    const res2 = await request(app).get('/api/v1/reports/profit-loss');
    const res3 = await request(app).get('/api/v1/users');
    const res4 = await request(app).get('/api/v1/payroll/runs');

    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);
    expect(res3.status).toBe(401);
    expect(res4.status).toBe(401);
  });

  test('prevents privilege escalation via registration body', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Attacker',
      email: 'attacker@test.dev',
      password: 'Password123!',
      role: 'super_admin',
      isSuperAdmin: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.user.isSuperAdmin).toBe(false);
    expect(res.body.data.access.isSuperAdmin).toBe(false);
  });

  test('rotates refresh token and rejects reuse of old refresh token', async () => {
    const oldRefresh = refreshTokens['accountant'];
    const r1 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(r1.status).toBe(200);
    expect(r1.body.data.refreshToken).toBeDefined();
    expect(r1.body.data.refreshToken).not.toBe(oldRefresh);
    refreshTokens['accountant'] = r1.body.data.refreshToken;
    tokens['accountant'] = r1.body.data.accessToken;

    const r2 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(r2.status).toBe(401);
  });

  test('enforces role boundaries across Super Admin, Admin, Accountant, HR, Employee, Viewer', async () => {
    // Super Admin can create organization; Admin cannot
    const adminCreateOrg = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${tokens['admin']}`)
      .send({ name: 'Unauthorized Org' });
    expect(adminCreateOrg.status).toBe(403);

    const saCreateOrg = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${tokens['super_admin']}`)
      .send({ name: 'Second Subsidiary' });
    expect(saCreateOrg.status).toBe(201);

    // Accountant cannot create users or approve expenses
    const accUsers = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens['accountant']}`)
      .set('X-Organization-Id', orgId)
      .send({
        name: 'Test',
        email: 'x@test.dev',
        password: 'Password123!',
        roleIds: [roleIds['employee']],
      });
    expect(accUsers.status).toBe(403);

    // Viewer cannot create or delete expenses
    const viewerCreate = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${tokens['viewer_auditor']}`)
      .set('X-Organization-Id', orgId)
      .send({
        expenseType: 'vendor',
        category: 'Other',
        expenseDate: new Date().toISOString(),
        description: 'Blocked write',
        amount: 100,
      });
    expect(viewerCreate.status).toBe(403);

    // Viewer cannot access audit logs by default (Super Admin only unless explicitly delegated),
    // but CAN read permitted financial reports
    const viewerAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${tokens['viewer_auditor']}`)
      .set('X-Organization-Id', orgId);
    expect(viewerAudit.status).toBe(403);

    const viewerReport = await request(app)
      .get('/api/v1/reports/profit-loss?year=2026')
      .set('Authorization', `Bearer ${tokens['viewer_auditor']}`)
      .set('X-Organization-Id', orgId);
    expect(viewerReport.status).toBe(200);
  });

  test('supports custom role creation with permission inheritance', async () => {
    const roleRes = await request(app)
      .post('/api/v1/rbac/roles')
      .set('Authorization', `Bearer ${tokens['admin']}`)
      .set('X-Organization-Id', orgId)
      .send({
        name: 'Expense Approver Junior',
        inheritsFrom: roleIds['viewer_auditor'],
        permissions: ['expenses:approve'],
      });
    expect(roleRes.status).toBe(201);
    expect(roleRes.body.data.slug).toBe('expense_approver_junior');
  });
});

describe('End-to-End Finance, Approvals, Payroll, Payments & Reporting', () => {
  let vendorId: string;
  let expenseId: string;
  let approvalReqId: string;
  let invoiceId: string;

  test('restricts vendor bank details to authorized permission holders', async () => {
    const createVendor = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({
        companyName: 'Alpha Cloud Corp',
        gstin: '27AAACA1234A1Z1',
        bankDetails: {
          accountHolderName: 'Alpha Cloud Corp',
          accountNumber: '123456789012',
          ifscCode: 'ICIC0000123',
          bankName: 'ICICI Bank',
        },
      });
    expect(createVendor.status).toBe(201);
    vendorId = createVendor.body.data._id;

    // Finance Manager sees full accountNumber; Viewer sees masked accountNumber
    const fmList = await request(app)
      .get('/api/v1/vendors')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId);
    expect(fmList.body.data[0].bankDetails.accountNumber).toBe('123456789012');

    const viewerList = await request(app)
      .get('/api/v1/vendors')
      .set('Authorization', `Bearer ${tokens['viewer_auditor']}`)
      .set('X-Organization-Id', orgId);
    expect(viewerList.body.data[0].bankDetails.accountNumber).toBe('****9012');
    expect(viewerList.body.data[0].bankDetails.restricted).toBe(true);
  });

  test('enforces employee record isolation and multi-stage approval workflow', async () => {
    // Employee 1 submits reimbursement
    const empExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${tokens['employee']}`)
      .set('X-Organization-Id', orgId)
      .send({
        expenseType: 'employee',
        category: 'Travel',
        expenseDate: new Date().toISOString(),
        description: 'Client visit flight',
        amount: 8500,
        gstRatePercent: 5,
        supplyType: 'intra_state',
        submitForApproval: true,
      });
    expect(empExp.status).toBe(201);
    expenseId = empExp.body.data._id;

    // Employee 2 CANNOT view Employee 1's expense
    const emp2Get = await request(app)
      .get(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${tokens['employee2']}`)
      .set('X-Organization-Id', orgId);
    expect(emp2Get.status).toBe(403);

    const emp2List = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${tokens['employee2']}`)
      .set('X-Organization-Id', orgId);
    expect(emp2List.body.data.length).toBe(0);

    // Fetch pending approval request
    const reqList = await request(app)
      .get('/api/v1/approvals/requests')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId);
    expect(reqList.status).toBe(200);
    approvalReqId = reqList.body.data[0]._id;

    // Stage 1: Finance Manager approves -> moves to Under Review (Stage 2)
    const stage1 = await request(app)
      .post(`/api/v1/approvals/requests/${approvalReqId}/decide`)
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({ decision: 'approve', comment: 'Verified receipt' });
    expect(stage1.status).toBe(200);
    expect(stage1.body.data.status).toBe('Pending');
    expect(stage1.body.data.currentStageIndex).toBe(1);

    // Stage 2: Admin approves -> Approved!
    const stage2 = await request(app)
      .post(`/api/v1/approvals/requests/${approvalReqId}/decide`)
      .set('Authorization', `Bearer ${tokens['admin']}`)
      .set('X-Organization-Id', orgId)
      .send({ decision: 'approve', comment: 'Final approval' });
    expect(stage2.status).toBe(200);
    expect(stage2.body.data.status).toBe('Approved');

    const expAfter = await request(app)
      .get(`/api/v1/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${tokens['employee']}`)
      .set('X-Organization-Id', orgId);
    expect(expAfter.body.data.approvalStatus).toBe('Approved');
  });

  test('enforces payment idempotency, duplicate detection, and invoice PDF generation', async () => {
    const idempKey = 'idem-key-reimburse-001';
    const p1 = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .set('Idempotency-Key', idempKey)
      .send({
        paymentDirection: 'outbound',
        paymentCategory: 'employee_reimbursement',
        expenseId,
        amount: 8925,
        paymentMethod: 'neft_rtgs',
        paymentReference: 'UTR-EMP-1001',
      });
    expect(p1.status).toBe(201);

    // Replay with same Idempotency-Key returns same payment without creating duplicate
    const p2 = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .set('Idempotency-Key', idempKey)
      .send({
        paymentDirection: 'outbound',
        paymentCategory: 'employee_reimbursement',
        expenseId,
        amount: 8925,
        paymentMethod: 'neft_rtgs',
        paymentReference: 'UTR-EMP-1001',
      });
    expect(p2.status).toBe(200);
    expect(p2.body.meta.idempotentReplay).toBe(true);

    // Different idempotency key but identical paymentReference + amount triggers 409 Conflict
    const pDup = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({
        paymentDirection: 'outbound',
        paymentCategory: 'vendor_payment',
        vendorId,
        amount: 8925,
        paymentMethod: 'neft_rtgs',
        paymentReference: 'UTR-EMP-1001',
      });
    expect(pDup.status).toBe(409);

    const count = await Payment.countDocuments({ organizationId: orgId });
    expect(count).toBe(1);

    // Create invoice & download PDF
    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${tokens['accountant']}`)
      .set('X-Organization-Id', orgId)
      .send({
        invoiceType: 'customer',
        partyName: 'Enterprise Client Ltd',
        issueDate: new Date().toISOString(),
        dueDate: new Date(Date.now() + 86400000 * 30).toISOString(),
        supplyType: 'intra_state',
        lineItems: [{ description: 'SaaS Subscription', quantity: 1, unitPrice: 100000, gstRate: 18 }],
      });
    expect(invRes.status).toBe(201);
    invoiceId = invRes.body.data._id;

    const pdfRes = await request(app)
      .get(`/api/v1/invoices/${invoiceId}/pdf`)
      .set('Authorization', `Bearer ${tokens['accountant']}`)
      .set('X-Organization-Id', orgId);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });

  test('executes payroll run -> approval -> disbursement and verifies P&L & immutable audit logs', async () => {
    const empCreate = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${tokens['hr_payroll_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({
        fullName: 'Payroll Test Staff',
        email: 'staff@test.dev',
        department: 'Engineering',
        salaryStructure: {
          basicSalary: 50000,
          hra: 20000,
          allowances: 5000,
          pfDeduction: 3000,
          taxDeduction: 7000,
          otherDeductions: 0,
        },
      });
    expect(empCreate.status).toBe(201);

    const runCreate = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${tokens['hr_payroll_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({ month: 12, year: 2026, submitForApproval: false });
    expect(runCreate.status).toBe(201);
    const runId = runCreate.body.data.run._id;
    expect(runCreate.body.data.run.totalNetPayable).toBe(65000);

    const runApprove = await request(app)
      .post(`/api/v1/payroll/runs/${runId}/approve`)
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId);
    expect(runApprove.status).toBe(200);

    const runDisburse = await request(app)
      .post(`/api/v1/payroll/runs/${runId}/disburse`)
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId)
      .send({ paymentMethod: 'bank_transfer' });
    expect(runDisburse.status).toBe(200);
    expect(runDisburse.body.data.run.status).toBe('Paid');

    // Dashboard & P&L report reconcile real ledger values (8925 + 65000 = 73925 expenses)
    const dash = await request(app)
      .get('/api/v1/dashboard/summary?year=2026')
      .set('Authorization', `Bearer ${tokens['finance_manager']}`)
      .set('X-Organization-Id', orgId);
    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.totalExpenses).toBe(73925);

    const pl = await request(app)
      .get('/api/v1/reports/profit-loss?year=2026')
      .set('Authorization', `Bearer ${tokens['accountant']}`)
      .set('X-Organization-Id', orgId);
    expect(pl.status).toBe(200);
    expect(pl.body.data.summary.totalExpenses).toBe(73925);

    // Audit log immutability check
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/immutable/i);
    await expect(AuditLog.updateMany({}, { $set: { action: 'tampered' } })).rejects.toThrow(
      /immutable/i
    );

    // Verified payment webhook signature check
    const payment = await Payment.findOne({ organizationId: orgId });
    const webhookBody = {
      paymentId: payment!._id.toString(),
      status: 'Completed',
      gatewayEventId: 'evt-001',
    };
    const sig = crypto
      .createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET || 'dev-webhook-secret-change-in-prod')
      .update(JSON.stringify(webhookBody))
      .digest('hex');

    const badSigRes = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', 'bad-signature')
      .send(webhookBody);
    expect(badSigRes.status).toBe(401);

    const okSigRes = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', sig)
      .send(webhookBody);
    expect(okSigRes.status).toBe(200);
  });
});
