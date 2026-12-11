import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { Organization, SubscriptionPlan } from '../src/models';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';

describe('Phase 6: Public Subscription Catalog API & Privacy Isolation', () => {
  let mongoServer: MongoMemoryServer;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await syncRbacCatalog();

    await SubscriptionPlan.create([
      {
        code: 'individual_standard',
        name: 'Individual Standard',
        workspaceType: 'individual',
        description: 'Personal finance workspace',
        features: ['Personal income & expenses', 'Monthly budgets'],
        enabledModules: ['dashboard', 'expenses', 'income', 'budgets', 'reports'],
        limits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
        rbacFeatures: {
          customRoles: false,
          auditLogs: false,
          multiStageApprovals: false,
          advancedReporting: false,
        },
        isDefault: true,
        isActive: true,
        sortOrder: 1,
        metadata: {
          isFree: true,
          price: 0,
          currency: 'INR',
          internalSecretMargin: 'DO_NOT_EXPOSE',
        },
      },
      {
        code: 'growth',
        name: 'Business Growth',
        workspaceType: 'business',
        description: 'Full company ERP',
        features: ['Payroll & GST', 'Double-entry ledger'],
        enabledModules: ['dashboard', 'expenses', 'payroll', 'accounting'],
        limits: { maxUsers: 50, maxEmployees: 150, maxMonthlyTransactions: 15000, storageQuotaMb: 10240 },
        rbacFeatures: {
          customRoles: true,
          auditLogs: false,
          multiStageApprovals: true,
          advancedReporting: true,
        },
        isDefault: false,
        isActive: true,
        sortOrder: 2,
        metadata: {
          monthlyPrice: 2499,
          yearlyPrice: 24990,
          currency: 'INR',
          recommended: true,
          internalCostBasis: 'CONFIDENTIAL',
        },
      },
      {
        code: 'legacy_retired',
        name: 'Legacy Retired',
        workspaceType: 'business',
        description: 'Inactive plan',
        features: [],
        enabledModules: [],
        limits: { maxUsers: 5, maxEmployees: 5, maxMonthlyTransactions: 100, storageQuotaMb: 100 },
        rbacFeatures: {
          customRoles: false,
          auditLogs: false,
          multiStageApprovals: false,
          advancedReporting: false,
        },
        isDefault: false,
        isActive: false,
        sortOrder: 99,
      },
    ]);

    await Organization.create({
      name: 'Private Org Should Never Leak',
      slug: 'private-org-leak-test',
      workspaceType: 'company',
      status: 'active',
      defaultCurrency: 'INR',
      subscription: {
        plan: 'growth',
        status: 'active',
        maxUsers: 50,
        licenseKey: 'LIC-PRIVATE-SECRET',
      },
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('serves active SubscriptionPlans publicly, supports workspace filtering, and omits inactive or private data', async () => {
    const allRes = await request(app).get('/api/v1/subscriptions/public/plans');
    expect(allRes.status).toBe(200);
    const plans = allRes.body.data as Array<{
      code: string;
      workspaceType: string;
      recommended: boolean;
      pricing: {
        isConfigured: boolean;
        isFree: boolean;
        currency: string | null;
        price: number | null;
        monthlyPrice: number | null;
        yearlyPrice: number | null;
      };
      metadata?: unknown;
    }>;

    expect(plans.map((p) => p.code)).toEqual(['growth', 'individual_standard']);
    expect(plans.find((p) => p.code === 'legacy_retired')).toBeUndefined();

    // Ensure internal metadata & private org/license data never appear
    const serialized = JSON.stringify(allRes.body);
    expect(serialized).not.toContain('DO_NOT_EXPOSE');
    expect(serialized).not.toContain('CONFIDENTIAL');
    expect(serialized).not.toContain('LIC-PRIVATE-SECRET');
    expect(serialized).not.toContain('Private Org Should Never Leak');

    const indRes = await request(app).get('/api/v1/subscriptions/public/plans?workspaceType=individual');
    expect(indRes.status).toBe(200);
    expect(indRes.body.data).toHaveLength(1);
    expect(indRes.body.data[0].code).toBe('individual_standard');
    expect(indRes.body.data[0].pricing.isFree).toBe(true);

    const bizRes = await request(app).get('/api/v1/subscriptions/public/plans?workspaceType=business');
    expect(bizRes.status).toBe(200);
    expect(bizRes.body.data).toHaveLength(1);
    expect(bizRes.body.data[0].code).toBe('growth');
    expect(bizRes.body.data[0].recommended).toBe(true);
    expect(bizRes.body.data[0].pricing.monthlyPrice).toBe(2499);
    expect(bizRes.body.data[0].pricing.yearlyPrice).toBe(24990);
    expect(bizRes.body.data[0].pricing.currency).toBe('INR');
  });

  it('keeps authenticated subscription management endpoints protected from anonymous callers', async () => {
    const privatePlans = await request(app).get('/api/v1/subscriptions/plans');
    expect(privatePlans.status).toBe(401);

    const currentSub = await request(app).get('/api/v1/subscriptions/current');
    expect(currentSub.status).toBe(401);

    const createPlan = await request(app).post('/api/v1/subscriptions/plans').send({
      code: 'hack',
      name: 'Hack',
      workspaceType: 'business',
    });
    expect(createPlan.status).toBe(401);
  });
});
