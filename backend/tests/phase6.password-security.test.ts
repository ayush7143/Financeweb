import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
  AuditLog,
  LoginHistory,
} from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgId: string;
let superAdminToken: string;
let adminToken: string;
let superAdminId: string;
let adminId: string;
let empId: string;
let empEmail = 'emp6@test.dev';
let roleIds: Record<string, string> = {};

async function loginUser(email: string, password: string) {
  return request(app).post('/api/v1/auth/login').send({ email, password });
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const org = await Organization.create({
    name: 'Phase6 Vault Corp',
    slug: 'phase6-vault-corp',
    status: 'active',
    defaultCurrency: 'INR',
    subscription: {
      plan: 'enterprise',
      status: 'active',
      maxUsers: 50,
      licenseKey: 'LIC-P6-001',
    },
  });
  orgId = org._id.toString();

  const roles = await Role.find({ organizationId: null });
  for (const r of roles) roleIds[r.slug] = r._id.toString();

  const sa = await User.create({
    name: 'Root SA 6',
    email: 'sa6@test.dev',
    password: 'Password123!',
    isSuperAdmin: true,
    status: 'active',
  });
  superAdminId = sa._id.toString();

  const adm = await User.create({
    name: 'Org Admin 6',
    email: 'admin6@test.dev',
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  adminId = adm._id.toString();
  await UserMembership.create({
    userId: adm._id,
    organizationId: org._id,
    roleIds: [roleIds['admin']],
    isDefault: true,
    status: 'active',
  });

  const emp = await User.create({
    name: 'Employee Six',
    email: empEmail,
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  empId = emp._id.toString();
  await UserMembership.create({
    userId: emp._id,
    organizationId: org._id,
    roleIds: [roleIds['employee']],
    isDefault: true,
    status: 'active',
  });

  const saRes = await loginUser('sa6@test.dev', 'Password123!');
  superAdminToken = saRes.body.data.accessToken;

  const admRes = await loginUser('admin6@test.dev', 'Password123!');
  adminToken = admRes.body.data.accessToken;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 6: Centralized Password Management, Forced Reset, Expiry & Delegation', () => {
  test('Admin is blocked from password management unless Super Admin explicitly grants permissions', async () => {
    const blockedReset = await request(app)
      .post(`/api/v1/users/${empId}/password-reset`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ mode: 'temporary_password' });
    expect(blockedReset.status).toBe(403);

    const blockedHistory = await request(app)
      .get(`/api/v1/users/${empId}/password-history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(blockedHistory.status).toBe(403);

    // Admin cannot self-grant password management permissions
    const selfGrant = await request(app)
      .put(`/api/v1/rbac/assignments/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        roleIds: [roleIds['admin']],
        directPermissions: ['users.password.reset', 'users.password.history'],
      });
    expect(selfGrant.status).toBe(403);
  });

  test('Super Admin temporary password revokes existing sessions, enforces password change on login, and keeps audit logs secret-free', async () => {
    // Log employee in before reset to create an active refresh session
    const preLogin = await loginUser(empEmail, 'Password123!');
    expect(preLogin.status).toBe(200);
    const oldRefresh = preLogin.body.data.refreshToken as string;

    const resetRes = await request(app)
      .post(`/api/v1/users/${empId}/password-reset`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        mode: 'temporary_password',
        expiresInHours: 12,
        revokeSessions: true,
        reason: 'Security rotation drill',
      });
    expect(resetRes.status).toBe(200);
    const tempPassword = resetRes.body.data.temporaryPassword as string;
    expect(typeof tempPassword).toBe('string');
    expect(tempPassword.length).toBeGreaterThanOrEqual(12);
    expect(resetRes.body.data.mustChangePassword).toBe(true);
    expect(resetRes.body.data.sessionsRevoked).toBeGreaterThanOrEqual(1);

    // Ensure plaintext temporary password is never persisted in AuditLog or LoginHistory
    const auditLogs = await AuditLog.find({ recordId: empId }).lean();
    const auditSerialized = JSON.stringify(auditLogs);
    expect(auditSerialized).not.toContain(tempPassword);

    const loginHist = await LoginHistory.find({ userId: empId }).lean();
    expect(JSON.stringify(loginHist)).not.toContain(tempPassword);

    // Prior refresh session is revoked
    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefresh });
    expect(refreshAfterReset.status).toBe(401);

    // Employee signs in with temporary password -> mustChangePassword = true
    const tempLogin = await loginUser(empEmail, tempPassword);
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.data.user.mustChangePassword).toBe(true);
    const restrictedAccessToken = tempLogin.body.data.accessToken as string;

    // Workspace APIs are blocked with 403 while mustChangePassword is true
    const blockedWorkspace = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${restrictedAccessToken}`)
      .set('X-Organization-Id', orgId);
    expect(blockedWorkspace.status).toBe(403);

    // Employee updates password -> mustChangePassword cleared -> workspace APIs unlocked
    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${restrictedAccessToken}`)
      .send({
        currentPassword: tempPassword,
        newPassword: 'UpdatedStrong99!',
      });
    expect(changeRes.status).toBe(200);

    const unlockedExpenses = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${restrictedAccessToken}`)
      .set('X-Organization-Id', orgId);
    expect(unlockedExpenses.status).toBe(200);
  });

  test('rejects login when temporary password has expired', async () => {
    const resetRes = await request(app)
      .post(`/api/v1/users/${empId}/password-reset`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ mode: 'temporary_password', expiresInHours: 1 });
    expect(resetRes.status).toBe(200);
    const tempPwd = resetRes.body.data.temporaryPassword as string;

    // Force expiration in DB to simulate elapsed time
    await User.updateOne(
      { _id: empId },
      { $set: { temporaryPasswordExpiresAt: new Date(Date.now() - 60_000) } }
    );

    const expiredLogin = await loginUser(empEmail, tempPwd);
    expect(expiredLogin.status).toBe(401);
    expect(expiredLogin.body.error.message).toMatch(/expired/i);
  });

  test('allows delegated Admin password reset & history view, while protecting Super Admin accounts', async () => {
    const grantRes = await request(app)
      .put(`/api/v1/rbac/assignments/${adminId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .set('X-Organization-Id', orgId)
      .send({
        roleIds: [roleIds['admin']],
        directPermissions: ['users.password.reset', 'users.password.history'],
        reason: 'Support desk escalation window',
      });
    expect(grantRes.status).toBe(200);

    // Delegated Admin can initiate reset link & inspect password history for Employee
    const admReset = await request(app)
      .post(`/api/v1/users/${empId}/password-reset`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ mode: 'reset_link', expiresInHours: 6 });
    expect(admReset.status).toBe(200);
    expect(admReset.body.data.mode).toBe('reset_link');

    const admHist = await request(app)
      .get(`/api/v1/users/${empId}/password-history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(admHist.status).toBe(200);
    expect(admHist.body.data.loginEvents.length).toBeGreaterThanOrEqual(2);

    // Delegated Admin is still blocked from managing Super Admin credentials
    const attackSa = await request(app)
      .post(`/api/v1/users/${superAdminId}/password-reset`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .send({ mode: 'temporary_password' });
    expect(attackSa.status).toBe(403);
  });
});
