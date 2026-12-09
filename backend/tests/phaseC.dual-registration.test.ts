import axios from 'axios';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { env } from '../src/config/env';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { runPhaseAWorkspaceMigration } from '../src/services/migration.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
  ApprovalWorkflow,
} from '../src/models';
import { provisionPersonalWorkspace } from '../src/modules/auth/workspaceProvisioning';

let mongod: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env.GOOGLE_CLIENT_ID = 'test-google-phasec.apps.googleusercontent.com';
  env.GOOGLE_CLIENT_SECRET = 'test-google-secret-phasec';

  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
  await runPhaseAWorkspaceMigration({ dryRun: false });
});

afterAll(async () => {
  jest.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase C Dual Registration & Google OAuth Onboarding', () => {
  it('provisions an isolated Personal Workspace and individual_owner role for Individual registration without company fields', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      accountType: 'individual',
      name: '  Meera Joshi  ',
      email: 'Meera.Joshi@Personal.dev',
      password: 'Password123',
      isSuperAdmin: true,
      role: 'super_admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.isSuperAdmin).toBe(false);
    expect(res.body.data.user.primaryAccountType).toBe('individual');
    expect(res.body.data.user.onboardingCompleted).toBe(true);
    expect(res.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(res.body.data.activeWorkspaceType).toBe('personal');
    expect(res.body.data.access.roleSlugs).toEqual(['individual_owner']);

    const personalOrg = await Organization.findById(res.body.data.activeOrganizationId);
    expect(personalOrg?.workspaceType).toBe('personal');
    expect(personalOrg?.ownerUserId?.toString()).toBe(String(res.body.data.user.id));

    const token = res.body.data.accessToken as string;

    // Personal finance works immediately
    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        expenseType: 'personal',
        category: 'Utilities',
        expenseDate: '2026-05-01',
        description: 'Broadband bill',
        amount: 999,
      });
    expect(expRes.status).toBe(201);

    // Company modules blocked with 403
    const payrollBlocked = await request(app)
      .get('/api/v1/payroll/runs')
      .set('Authorization', `Bearer ${token}`);
    expect(payrollBlocked.status).toBe(403);
  });

  it('requires company name and provisions full Business Organization + company_super_admin on Business registration', async () => {
    const missingOrg = await request(app).post('/api/v1/auth/register').send({
      accountType: 'business',
      name: 'Karan Kapoor',
      email: 'karan@acme-biz.dev',
      password: 'Password123',
    });
    expect(missingOrg.status).toBe(400);
    expect(missingOrg.body.error.details.organizationName).toBeDefined();

    const bizRes = await request(app).post('/api/v1/auth/register').send({
      accountType: 'business',
      name: 'Karan Kapoor',
      email: 'karan@acme-biz.dev',
      password: 'Password123',
      organizationName: 'Kapoor Logistics Pvt Ltd',
      businessEmail: 'finance@kapoorlogistics.in',
      contactPerson: 'Karan Kapoor',
      phone: '+91 98200 12345',
      country: 'India',
      businessType: 'Private Limited',
      gstin: '27aabck9999f1z2',
      addressLine1: 'Plot 42, MIDC Andheri',
      city: 'Mumbai',
      isSuperAdmin: true,
    });

    expect(bizRes.status).toBe(201);
    expect(bizRes.body.data.user.isSuperAdmin).toBe(false);
    expect(bizRes.body.data.user.primaryAccountType).toBe('business');
    expect(bizRes.body.data.activeWorkspaceType).toBe('company');
    expect(bizRes.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(bizRes.body.data.access.roleSlugs).toEqual(['company_super_admin']);

    const org = await Organization.findById(bizRes.body.data.activeOrganizationId);
    expect(org?.name).toBe('Kapoor Logistics Pvt Ltd');
    expect(org?.workspaceType).toBe('company');
    expect(org?.ownerUserId).toBeNull();
    expect(org?.email).toBe('finance@kapoorlogistics.in');
    expect(org?.contactPerson).toBe('Karan Kapoor');
    expect(org?.phone).toBe('+91 98200 12345');
    expect(org?.businessType).toBe('Private Limited');
    expect(org?.gstin).toBe('27AABCK9999F1Z2');
    expect(org?.address?.country).toBe('India');
    expect(org?.address?.city).toBe('Mumbai');

    const workflows = await ApprovalWorkflow.countDocuments({ organizationId: org!._id });
    expect(workflows).toBeGreaterThanOrEqual(1);

    const token = bizRes.body.data.accessToken as string;
    const vendorCreate = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyName: 'Freight Partner Co', email: 'ap@freight.test' });
    expect(vendorCreate.status).toBe(201);

    // Company Super Admin still cannot access Platform Super Admin endpoints
    const platBlocked = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Rogue Org' });
    expect(platBlocked.status).toBe(403);
  });

  it('routes new Google OAuth signups through workspace onboarding for both Individual and Business modes', async () => {
    const axiosGetSpy = jest.spyOn(axios, 'get');

    // Google signup #1 -> chooses Individual workspace onboarding
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-phasec-ind-01',
        email: 'oauth.ind@gmail.com',
        email_verified: 'true',
        name: 'OAuth Saver',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const g1 = await request(app)
      .post('/api/v1/auth/google/token')
      .send({ idToken: 'valid-google-oauth-token-ind-12345' });
    expect(g1.status).toBe(200);
    expect(g1.body.data.needsWorkspaceOnboarding).toBe(true);
    expect(g1.body.data.organizations).toHaveLength(0);
    expect(g1.body.data.user.isSuperAdmin).toBe(false);

    const onb1 = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .set('Authorization', `Bearer ${g1.body.data.accessToken}`)
      .send({ accountType: 'individual' });
    expect(onb1.status).toBe(201);
    expect(onb1.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(onb1.body.data.activeWorkspaceType).toBe('personal');
    expect(onb1.body.data.access.roleSlugs).toEqual(['individual_owner']);

    // Duplicate personal workspace onboarding prevented
    const dupPersonal = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .set('Authorization', `Bearer ${g1.body.data.accessToken}`)
      .send({ accountType: 'individual' });
    expect(dupPersonal.status).toBe(409);

    // Google signup #2 -> chooses Business onboarding
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-phasec-biz-02',
        email: 'oauth.founder@startup.io',
        email_verified: 'true',
        name: 'OAuth Founder',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const g2 = await request(app)
      .post('/api/v1/auth/google/token')
      .send({ idToken: 'valid-google-oauth-token-biz-12345' });
    expect(g2.status).toBe(200);
    expect(g2.body.data.needsWorkspaceOnboarding).toBe(true);

    const onb2 = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .set('Authorization', `Bearer ${g2.body.data.accessToken}`)
      .send({
        accountType: 'business',
        organizationName: 'LaunchPad SaaS Labs',
        country: 'India',
        businessType: 'Startup / SaaS',
      });
    expect(onb2.status).toBe(201);
    expect(onb2.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(onb2.body.data.activeWorkspaceType).toBe('company');
    expect(onb2.body.data.access.roleSlugs).toEqual(['company_super_admin']);

    const dbFounder = await User.findOne({ email: 'oauth.founder@startup.io' });
    expect(dbFounder?.onboardingCompleted).toBe(true);
    expect(dbFounder?.primaryAccountType).toBe('business');

    // Duplicate business onboarding retry prevented cleanly with 409
    const dupBusiness = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .set('Authorization', `Bearer ${g2.body.data.accessToken}`)
      .send({
        accountType: 'business',
        organizationName: 'LaunchPad Duplicate',
      });
    expect(dupBusiness.status).toBe(409);
  });

  it('enforces duplicate email check, onboarding ownership/auth, helper idempotency, existing Google user retention, and legacy company login compatibility', async () => {
    const axiosGetSpy = jest.spyOn(axios, 'get');

    // 1. Legacy company registration (omitting accountType) still creates a Company Workspace & allows login
    const legacyReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Legacy Co Founder',
      email: 'legacy.founder@co.dev',
      password: 'Password123',
      organizationName: 'Legacy Co Enterprises',
    });
    expect(legacyReg.status).toBe(201);
    expect(legacyReg.body.data.activeWorkspaceType).toBe('company');
    expect(legacyReg.body.data.access.roleSlugs).toEqual(['company_super_admin']);

    // Duplicate email rejected with 409 (case-insensitive)
    const dupEmail = await request(app).post('/api/v1/auth/register').send({
      accountType: 'individual',
      name: 'Duplicate Email',
      email: 'LEGACY.FOUNDER@CO.DEV',
      password: 'Password123',
    });
    expect(dupEmail.status).toBe(409);

    // Subsequent password login works and retains company workspace
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'legacy.founder@co.dev',
      password: 'Password123',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(loginRes.body.data.activeWorkspaceType).toBe('company');

    // 2. Helper idempotency: repeated provisionPersonalWorkspace call returns the exact same Personal Workspace
    const legacyUser = await User.findById(legacyReg.body.data.user.id);
    const p1 = await provisionPersonalWorkspace(legacyUser!);
    const p2 = await provisionPersonalWorkspace(legacyUser!);
    expect(p1._id.toString()).toBe(p2._id.toString());
    const personalCount = await Organization.countDocuments({
      workspaceType: 'personal',
      ownerUserId: legacyUser!._id,
    });
    expect(personalCount).toBe(1);

    // 3. Unauthenticated onboarding request rejected with 401
    const unauthOnb = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .send({ accountType: 'individual' });
    expect(unauthOnb.status).toBe(401);

    // 4. Existing user with assigned company membership retains credentials, memberships, and roles when signing in with Google
    const fmRole = await Role.findOne({ slug: 'finance_manager', organizationId: null });
    const existingCo = await Organization.findById(legacyReg.body.data.activeOrganizationId);
    const existingMember = await User.create({
      name: 'Existing Finance Lead',
      email: 'fm.existing@co.dev',
      password: 'Password123',
      authProvider: 'local',
      isSuperAdmin: false,
      primaryAccountType: 'business',
      onboardingCompleted: true,
      status: 'active',
    });
    const originalPasswordHash = existingMember.password;
    await UserMembership.create({
      userId: existingMember._id,
      organizationId: existingCo!._id,
      roleIds: [fmRole!._id],
      isDefault: true,
      status: 'active',
    });

    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-existing-fm-99',
        email: 'fm.existing@co.dev',
        email_verified: 'true',
        name: 'Existing Finance Lead',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const existingGoogleLogin = await request(app)
      .post('/api/v1/auth/google/token')
      .send({ idToken: 'valid-existing-google-token-123456' });
    expect(existingGoogleLogin.status).toBe(200);
    expect(existingGoogleLogin.body.data.needsWorkspaceOnboarding).toBe(false);
    expect(existingGoogleLogin.body.data.activeOrganizationId).toBe(existingCo!._id.toString());
    expect(existingGoogleLogin.body.data.access.roleSlugs).toEqual(['finance_manager']);

    const refreshedMember = await User.findById(existingMember._id).select('+password');
    expect(refreshedMember?.password).toBe(originalPasswordHash);
    const memberCount = await UserMembership.countDocuments({ userId: existingMember._id });
    expect(memberCount).toBe(1);

    // 5. Authenticated onboarding cannot hijack/provision a workspace for another userId or elevate privileges
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-hijack-attempt-01',
        email: 'hijack.test@gmail.com',
        email_verified: 'true',
        name: 'Hijack Attempt',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const newOAuth = await request(app)
      .post('/api/v1/auth/google/token')
      .send({ idToken: 'valid-hijack-test-token-123456' });
    expect(newOAuth.status).toBe(200);

    const hijackOnb = await request(app)
      .post('/api/v1/auth/onboarding/workspace')
      .set('Authorization', `Bearer ${newOAuth.body.data.accessToken}`)
      .send({
        accountType: 'individual',
        userId: existingMember._id.toString(),
        ownerUserId: existingMember._id.toString(),
        isSuperAdmin: true,
        role: 'super_admin',
      });
    expect(hijackOnb.status).toBe(201);
    expect(hijackOnb.body.data.user.id).toBe(newOAuth.body.data.user.id);
    expect(hijackOnb.body.data.user.isSuperAdmin).toBe(false);
    // Victim user received zero new memberships/workspaces
    expect(await UserMembership.countDocuments({ userId: existingMember._id })).toBe(1);
    expect(
      await Organization.countDocuments({ workspaceType: 'personal', ownerUserId: existingMember._id })
    ).toBe(0);
  });
});
