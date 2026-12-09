import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { Organization, User, UserMembership } from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Phase 6 Registration, Validation Errors & 404 Route Guard', () => {
  it('returns 200 on GET / and GET /api/v1 and 204 on GET /favicon.ico instead of 404', async () => {
    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.success).toBe(true);
    expect(rootRes.body.data.apiBase).toBe('/api/v1');

    const v1Res = await request(app).get('/api/v1');
    expect(v1Res.status).toBe(200);
    expect(v1Res.body.success).toBe(true);

    const favRes = await request(app).get('/favicon.ico');
    expect(favRes.status).toBe(204);
  });

  it('rejects missing required fields with 400 and field-level details', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.message).toContain('Validation failed');
    expect(res.body.error.details.name).toBeDefined();
    expect(res.body.error.details.email).toBeDefined();
    expect(res.body.error.details.password).toBeDefined();
  });

  it('rejects invalid email and weak password (missing lowercase) with clear error details', async () => {
    const badEmail = await request(app).post('/api/v1/auth/register').send({
      name: 'Aarav Mehta',
      email: 'not-an-email',
      password: 'Password123',
      organizationName: 'Acme Corp',
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.details.email?.[0]).toContain('valid email');
    expect(badEmail.body.error.message).toContain('email');

    const noLower = await request(app).post('/api/v1/auth/register').send({
      name: 'Aarav Mehta',
      email: 'aarav@acme.dev',
      password: 'PASSWORD123',
      organizationName: 'Acme Corp',
    });
    expect(noLower.status).toBe(400);
    expect(noLower.body.error.details.password?.[0]).toContain('lowercase');
    expect(noLower.body.error.message).toContain('lowercase');

    const whitespaceName = await request(app).post('/api/v1/auth/register').send({
      name: '  A  ',
      email: 'aarav@acme.dev',
      password: 'Password123',
    });
    expect(whitespaceName.status).toBe(400);
    expect(whitespaceName.body.error.details.name?.[0]).toContain('at least 2 characters');
  });

  it('registers a valid user in MongoDB with bcrypt hash, strips privileged client fields, blocks duplicate email, and allows login', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: '  Priya Nair  ',
      email: 'Priya.Nair@Acme.dev',
      password: 'Password123',
      organizationName: '  Acme Finance Pvt Ltd  ',
      isSuperAdmin: true,
      role: 'super_admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.user.email).toBe('priya.nair@acme.dev');
    expect(res.body.data.user.isSuperAdmin).toBe(false);
    expect(res.body.data.access.isSuperAdmin).toBe(false);
    expect(res.body.data.organizations.length).toBe(1);

    const dbUser = await User.findOne({ email: 'priya.nair@acme.dev' }).select('+password');
    expect(dbUser).not.toBeNull();
    expect(dbUser!.isSuperAdmin).toBe(false);
    expect(dbUser!.password).not.toBe('Password123');
    expect(dbUser!.password?.startsWith('$2')).toBe(true);

    const dbOrg = await Organization.findOne({ name: 'Acme Finance Pvt Ltd' });
    expect(dbOrg).not.toBeNull();

    const membership = await UserMembership.findOne({
      userId: dbUser!._id,
      organizationId: dbOrg!._id,
    });
    expect(membership).not.toBeNull();

    // Duplicate email rejected with 409 Conflict
    const dupRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Priya Duplicate',
      email: 'priya.nair@acme.dev',
      password: 'Password123',
      organizationName: 'Another Corp',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // Registered user can log in immediately and access /auth/me
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'priya.nair@acme.dev',
      password: 'Password123',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('priya.nair@acme.dev');
  });
});
