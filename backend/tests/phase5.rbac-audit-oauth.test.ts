import axios from 'axios';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { env } from '../src/config/env';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
  RoleAssignmentHistory,
  LoginHistory,
  AuditLog,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgId: string;
let superAdminToken: string;
let adminToken: string;
let viewerToken: string;
let adminUserId: string;
let superAdminUserId: string;
let roleIds: Record<string, string> = {};

async function loginAs(email: string, password = 'Password123!') {
  const resp = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(resp.status).toBe(200);
  return resp.body.data.accessToken as string;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
  env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';

  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const org = await Organization.create({
    name: 'Phase5 Security Corp',
    slug: 'phase5-security-corp',
    status: 'active',
    defaultCurrency: 'INR',
    subscription: {
      plan: 'enterprise',
      status: 'active',
      maxUsers: 50,
      licenseKey: 'LIC-P5-001',
    },
  });
  orgId = org._id.toString();

  const roles = await Role.find({ organizationId: null });
  for (const r of roles) roleIds[r.slug] = r._id.toString();

  const sa = await User.create({
    name: 'Root Super Admin',
    email: 'sa5@test.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    status: 'active',
  });
  superAdminUserId = sa._id.toString();

  const adm = await User.create({
    name: 'Org Admin User',
    email: 'admin5@test.dev',
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  adminUserId = adm._id.toString();
  await UserMembership.create({
    userId: adm._id,
    organizationId: org._id,
    roleIds: [roleIds['admin']],
    isDefault: true,
    status: 'active',
  });

  const viewer = await User.create({
    name: 'Read Only Viewer',
    email: 'viewer5@test.dev',
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  await UserMembership.create({
    userId: viewer._id,
    organizationId: org._id,
    roleIds: [roleIds['viewer_auditor']],
    isDefault: true,
    status: 'active',
  });

  superAdminToken = await loginAs('sa5@test.dev');
  adminToken = await loginAs('admin5@test.dev');
  viewerToken = await loginAs('viewer5@test.dev');
});

afterAll(async () => {
  jest.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 5: Super Admin Authority, Escalation Protection & Audit Delegation', () => {
  test('blocks non-SuperAdmin users from audit logs, login history, user activity, and role history by default', async () => {
    for (const token of [adminToken, viewerToken]) {
      const a1 = await request(app)
        .get('/api/v1/audit-logs')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', orgId);
      expect(a1.status).toBe(403);

      const a2 = await request(app)
        .get('/api/v1/audit-logs/login-history')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', orgId);
      expect(a2.status).toBe(403);

      const a3 = await request(app)
        .get('/api/v1/audit-logs/user-activity')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', orgId);
      expect(a3.status).toBe(403);

      const a4 = await request(app)
        .get('/api/v1/rbac/history')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Organization-Id', orgId);
      expect(a4.status).toBe(403);
    }

    // Super Admin can access all four audit & history endpoints
    const saLogs = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saLogs.status).toBe(200);

    const saLogin = await request(app)
      .get('/api/v1/audit-logs/login-history?loginMethod=password&result=success')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saLogin.status).toBe(200);
    expect(saLogin.body.data.length).toBeGreaterThanOrEqual(3);
  });

  test('prevents privilege escalation and Super Admin role downgrade/deletion', async () => {
    // Admin cannot grant themselves audit permissions
    const selfEsc = await request(app)
      .put(`/api/v1/rbac/assignments/${adminUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        roleIds: [roleIds['admin']],
        directPermissions: ['audit.login.read', 'audit.security.read'],
      });
    expect(selfEsc.status).toBe(403);

    // Super Admin system role cannot be downgraded or deleted
    const saDowngrade = await request(app)
      .put(`/api/v1/rbac/roles/${roleIds['super_admin']}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ isActive: false });
    expect(saDowngrade.status).toBe(403);

    const saDelete = await request(app)
      .delete(`/api/v1/rbac/roles/${roleIds['super_admin']}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId);
    expect(saDelete.status).toBe(403);

    // Last active Super Admin cannot be suspended
    const saSuspend = await request(app)
      .patch(`/api/v1/users/${superAdminUserId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ status: 'suspended' });
    expect(saSuspend.status).toBe(403);
  });

  test('allows Super Admin to delegate and revoke audit access, recording immutable history', async () => {
    const grantRes = await request(app)
      .put(`/api/v1/rbac/assignments/${adminUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        roleIds: [roleIds['admin']],
        directPermissions: ['audit.login.read', 'audit.roles.read'],
        reason: 'Temporary compliance review',
      });
    expect(grantRes.status).toBe(200);

    // Admin can now access login history and role history, but still not security logs
    const admLogin = await request(app)
      .get('/api/v1/audit-logs/login-history')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(admLogin.status).toBe(200);

    const admRoleHist = await request(app)
      .get('/api/v1/rbac/history?action=admin_access_changed')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(admRoleHist.status).toBe(200);
    expect(admRoleHist.body.data.length).toBeGreaterThanOrEqual(1);
    expect(admRoleHist.body.data[0].actingUserEmail).toBe('sa5@test.dev');
    expect(admRoleHist.body.data[0].targetUserEmail).toBe('admin5@test.dev');

    const admSecurityBlocked = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(admSecurityBlocked.status).toBe(403);

    // Revoke delegated audit permissions
    const revokeRes = await request(app)
      .put(`/api/v1/rbac/assignments/${adminUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        roleIds: [roleIds['admin']],
        directPermissions: [],
        reason: 'Audit window closed',
      });
    expect(revokeRes.status).toBe(200);

    const admLoginAfterRevoke = await request(app)
      .get('/api/v1/audit-logs/login-history')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(admLoginAfterRevoke.status).toBe(403);

    // Immutability checks on history collections
    await expect(RoleAssignmentHistory.deleteMany({})).rejects.toThrow(/immutable/i);
    await expect(LoginHistory.deleteMany({})).rejects.toThrow(/immutable/i);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/immutable/i);
  });

  test('supports duplicating custom roles and updating permission matrix with history tracking', async () => {
    const createRes = await request(app)
      .post('/api/v1/rbac/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        name: 'Treasury Analyst',
        description: 'Custom treasury role',
        permissions: ['dashboard:read', 'payments:read', 'reports:read'],
      });
    expect(createRes.status).toBe(201);
    const customId = createRes.body.data._id;

    const dupRes = await request(app)
      .post(`/api/v1/rbac/roles/${customId}/duplicate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ name: 'Treasury Lead' });
    expect(dupRes.status).toBe(201);
    expect(dupRes.body.data.name).toBe('Treasury Lead');
    expect(dupRes.body.data.permissions).toContain('payments:read');

    const updRes = await request(app)
      .put(`/api/v1/rbac/roles/${dupRes.body.data._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ permissions: ['dashboard:read', 'payments:read', 'payments:export', 'reports:read'] });
    expect(updRes.status).toBe(200);

    const hist = await request(app)
      .get('/api/v1/rbac/history?action=permission_matrix_modified')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(hist.status).toBe(200);
    expect(hist.body.data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Phase 5: Verified Google ID Token Authentication & Account Protection', () => {
  test('links existing active user, rejects suspended users, and rejects invalid/expired tokens', async () => {
    const axiosGetSpy = jest.spyOn(axios, 'get');

    // 1. Valid Google token for existing user -> safely links without duplicate & sets isSuperAdmin=false
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-sub-viewer-001',
        email: 'viewer5@test.dev',
        email_verified: 'true',
        name: 'Read Only Viewer',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const okRes = await request(app).post('/api/v1/auth/google/token').send({ idToken: 'valid-google-token-placeholder-123456' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.user.isSuperAdmin).toBe(false);
    expect(okRes.body.data.accessToken).toBeTruthy();

    // Prevent duplicate user accounts
    const userCount = await User.countDocuments({ email: 'viewer5@test.dev' });
    expect(userCount).toBe(1);

    // 2. Wrong audience / expired token rejected
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-sub-bad',
        email: 'viewer5@test.dev',
        email_verified: 'true',
        aud: 'wrong-client-id',
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) - 10),
      },
    });
    const badRes = await request(app).post('/api/v1/auth/google/token').send({ idToken: 'expired-or-wrong-aud-token-123456' });
    expect(badRes.status).toBe(401);

    // 3. Suspended account rejected
    await User.updateOne({ email: 'viewer5@test.dev' }, { $set: { status: 'suspended' } });
    axiosGetSpy.mockResolvedValueOnce({
      data: {
        sub: 'google-sub-viewer-001',
        email: 'viewer5@test.dev',
        email_verified: 'true',
        aud: env.GOOGLE_CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor(Date.now() / 1000) + 3600),
      },
    });
    const suspRes = await request(app).post('/api/v1/auth/google/token').send({ idToken: 'valid-token-for-suspended-user-123456' });
    expect(suspRes.status).toBe(401);
  });
});
