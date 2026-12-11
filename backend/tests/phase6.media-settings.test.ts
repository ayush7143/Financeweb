import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { MediaAsset, Organization, Role, User, UserMembership } from '../src/models';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';

function makePngBuffer(width = 64, height = 64): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA (transparent PNG)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0x00, 0x00, 0x00, 0x0d]),
    Buffer.from('IHDR', 'ascii'),
    ihdr,
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from('IEND', 'ascii'),
    Buffer.from([0xae, 0x42, 0x60, 0x82]),
  ]);
}

function makeWebpBuffer(width = 128, height = 64): Buffer {
  const buf = Buffer.alloc(32);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(24, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(12, 16);
  buf[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return buf;
}

describe('Phase 6: Persistent Media Storage, Profile Photo & Company Logo', () => {
  let mongoServer: MongoMemoryServer;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await syncRbacCatalog();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('uploads, replaces, persists across login, validates, and removes personal profile pictures', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      accountType: 'individual',
      name: 'Meera Kapoor',
      email: 'meera.media@fincorp.dev',
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.data.accessToken as string;
    const personalOrgId = reg.body.data.activeOrganizationId as string;
    const userId = reg.body.data.user.id as string;

    // Upload PNG avatar
    const pngUpload = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', makePngBuffer(120, 120), { filename: 'avatar.png', contentType: 'image/png' });

    expect(pngUpload.status).toBe(200);
    const firstUrl = pngUpload.body.data.user.profileImageUrl as string;
    expect(firstUrl).toMatch(/^\/api\/v1\/media\/[0-9a-f-]{36}$/i);
    expect(pngUpload.body.data.user.avatarUrl).toBe(firstUrl);

    // Fetch persistent asset directly and verify headers
    const assetResp = await request(app).get(firstUrl);
    expect(assetResp.status).toBe(200);
    expect(assetResp.headers['content-type']).toContain('image/png');
    expect(assetResp.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(assetResp.headers['x-content-type-options']).toBe('nosniff');

    // Replace with WebP avatar -> previous asset should be pruned cleanly
    const webpUpload = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', makeWebpBuffer(96, 96), { filename: 'avatar.webp', contentType: 'image/webp' });

    expect(webpUpload.status).toBe(200);
    const secondUrl = webpUpload.body.data.user.profileImageUrl as string;
    expect(secondUrl).not.toBe(firstUrl);

    const oldAssetCheck = await request(app).get(firstUrl);
    expect(oldAssetCheck.status).toBe(404);

    // Verify persistence after logout + fresh login
    const relogin = await request(app).post('/api/v1/auth/login').send({
      email: 'meera.media@fincorp.dev',
      password: 'Password123!',
    });
    expect(relogin.status).toBe(200);
    expect(relogin.body.data.user.profileImageUrl).toBe(secondUrl);
    expect(relogin.body.data.organizations[0].organization.logoUrl).toBeUndefined();

    // Validation: reject spoofed EXE renamed as PNG, tiny dimensions, unsupported MIME, and >2MB size
    const spoofed = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', Buffer.from('MZfakeexecutablepayload'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(spoofed.status).toBe(400);

    const tooSmall = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', makePngBuffer(8, 8), { filename: 'tiny.png', contentType: 'image/png' });
    expect(tooSmall.status).toBe(400);

    const badMime = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', Buffer.from('<svg></svg>'), {
        filename: 'vector.svg',
        contentType: 'image/svg+xml',
      });
    expect(badMime.status).toBe(400);

    const tooLarge = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', Buffer.alloc(2 * 1024 * 1024 + 50, 1), {
        filename: 'huge.png',
        contentType: 'image/png',
      });
    expect(tooLarge.status).toBe(400);

    // Individual owner cannot upload company logo onto a personal workspace
    const personalLogoAttempt = await request(app)
      .post(`/api/v1/organizations/${personalOrgId}/logo`)
      .set('Authorization', `Bearer ${token}`)
      .attach('logo', makePngBuffer(128, 64), { filename: 'logo.png', contentType: 'image/png' });
    expect(personalLogoAttempt.status).toBe(403);

    // Remove profile photo -> clears field and deletes MongoDB asset
    const deleted = await request(app)
      .delete('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.user.profileImageUrl).toBeUndefined();

    const remainingUserAssets = await MediaAsset.countDocuments({
      ownerType: 'user',
      ownerId: userId,
    });
    expect(remainingUserAssets).toBe(0);
    expect((await request(app).get(secondUrl)).status).toBe(404);
  });

  it('enforces tenant isolation & RBAC on company logo upload/replace/remove and keeps user photo separate', async () => {
    const bizA = await request(app).post('/api/v1/auth/register').send({
      accountType: 'business',
      name: 'Rohan Sharma',
      email: 'rohan.orga@fincorp.dev',
      password: 'Password123!',
      organizationName: 'Acme Corp Alpha',
    });
    expect(bizA.status).toBe(201);
    const tokenA = bizA.body.data.accessToken as string;
    const orgAId = bizA.body.data.activeOrganizationId as string;

    const bizB = await request(app).post('/api/v1/auth/register').send({
      accountType: 'business',
      name: 'Vikram Patel',
      email: 'vikram.orgb@fincorp.dev',
      password: 'Password123!',
      organizationName: 'Beta Ventures Ltd',
    });
    expect(bizB.status).toBe(201);
    const tokenB = bizB.body.data.accessToken as string;
    const orgBId = bizB.body.data.activeOrganizationId as string;

    // Upload personal avatar for Rohan AND company logo for Acme Corp Alpha
    const userPhotoRes = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('photo', makePngBuffer(100, 100), { filename: 'rohan.png', contentType: 'image/png' });
    expect(userPhotoRes.status).toBe(200);
    const userPhotoUrl = userPhotoRes.body.data.user.profileImageUrl as string;

    const logoRes = await request(app)
      .post(`/api/v1/organizations/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Organization-Id', orgAId)
      .attach('logo', makeWebpBuffer(320, 120), { filename: 'acme-logo.webp', contentType: 'image/webp' });
    expect(logoRes.status).toBe(200);
    const logoUrlA = logoRes.body.data.logoUrl as string;
    expect(logoUrlA).toMatch(/^\/api\/v1\/media\/[0-9a-f-]{36}$/i);
    expect(logoUrlA).not.toBe(userPhotoUrl);

    // Cross-organization isolation: Org B admin cannot modify or delete Org A's logo
    const crossTenantUpload = await request(app)
      .post(`/api/v1/organizations/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-Organization-Id', orgBId)
      .attach('logo', makePngBuffer(120, 60), { filename: 'hack.png', contentType: 'image/png' });
    expect(crossTenantUpload.status).toBe(403);

    const crossTenantDelete = await request(app)
      .delete(`/api/v1/organizations/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('X-Organization-Id', orgBId);
    expect(crossTenantDelete.status).toBe(403);

    // RBAC permission check: Employee in Org A cannot modify Org A logo
    const empRole = await Role.findOne({ slug: 'employee', organizationId: null });
    const empUser = await User.create({
      name: 'Org A Employee',
      email: 'emp.orga@fincorp.dev',
      password: 'Password123!',
      authProvider: 'local',
      primaryAccountType: 'business',
      onboardingCompleted: true,
      status: 'active',
    });
    await UserMembership.create({
      userId: empUser._id,
      organizationId: orgAId,
      roleIds: empRole ? [empRole._id] : [],
      isDefault: true,
      status: 'active',
    });
    const empLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'emp.orga@fincorp.dev',
      password: 'Password123!',
    });
    expect(empLogin.status).toBe(200);
    const empLogoAttempt = await request(app)
      .post(`/api/v1/organizations/${orgAId}/logo`)
      .set('Authorization', `Bearer ${empLogin.body.data.accessToken}`)
      .set('X-Organization-Id', orgAId)
      .attach('logo', makePngBuffer(120, 60), { filename: 'emp.png', contentType: 'image/png' });
    expect(empLogoAttempt.status).toBe(403);

    // Re-login as Org A admin confirms both separate fields persist independently
    const reloginA = await request(app).post('/api/v1/auth/login').send({
      email: 'rohan.orga@fincorp.dev',
      password: 'Password123!',
    });
    expect(reloginA.status).toBe(200);
    expect(reloginA.body.data.user.profileImageUrl).toBe(userPhotoUrl);
    const persistedOrgA = reloginA.body.data.organizations.find(
      (entry: { organization: { _id: string } }) => entry.organization._id === orgAId
    );
    expect(persistedOrgA.organization.logoUrl).toBe(logoUrlA);

    // Removing Org A logo preserves user's personal profileImageUrl
    const removeLogoRes = await request(app)
      .delete(`/api/v1/organizations/${orgAId}/logo`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Organization-Id', orgAId);
    expect(removeLogoRes.status).toBe(200);
    expect(removeLogoRes.body.data.logoUrl).toBeUndefined();

    const updatedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Organization-Id', orgAId);
    expect(updatedMe.status).toBe(200);
    expect(updatedMe.body.data.user.profileImageUrl).toBe(userPhotoUrl);
    const orgDoc = await Organization.findById(orgAId);
    expect(orgDoc?.logoUrl).toBeUndefined();
  });
});
