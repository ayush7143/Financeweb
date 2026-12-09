import request from 'supertest';
import * as XLSX from 'xlsx';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { syncRbacCatalog } from '../src/modules/rbac/rbac.service';
import { Organization, Role, User, UserMembership, Vendor, Employee, AuditLog } from '../src/models';

let mongod: MongoMemoryServer;
const app = createApp();

let orgId: string;
let adminToken: string;
let empToken: string;
let roleIds: Record<string, string> = {};

function makeXlsxBuffer(sheetName: string, rows: Array<Record<string, unknown>>): Buffer {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await syncRbacCatalog();

  const org = await Organization.create({
    name: 'Bulk Import Org',
    slug: 'bulk-import-org',
    status: 'active',
    defaultCurrency: 'INR',
    subscription: { plan: 'enterprise', status: 'active', maxUsers: 50, licenseKey: 'LIC-BLK-001' },
  });
  orgId = org._id.toString();

  const roles = await Role.find({ organizationId: null });
  for (const r of roles) roleIds[r.slug] = r._id.toString();

  const admin = await User.create({
    name: 'Bulk Admin',
    email: 'bulkadmin@test.dev',
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  await UserMembership.create({
    userId: admin._id,
    organizationId: org._id,
    roleIds: [roleIds['admin']],
    isDefault: true,
    status: 'active',
  });

  const emp = await User.create({
    name: 'Standard Employee',
    email: 'bulkemp@test.dev',
    password: 'Password123!',
    isSuperAdmin: false,
    status: 'active',
  });
  await UserMembership.create({
    userId: emp._id,
    organizationId: org._id,
    roleIds: [roleIds['employee']],
    isDefault: true,
    status: 'active',
  });

  const admLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'bulkadmin@test.dev', password: 'Password123!' });
  adminToken = admLogin.body.data.accessToken;

  const empLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'bulkemp@test.dev', password: 'Password123!' });
  empToken = empLogin.body.data.accessToken;
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('Bulk Excel/CSV Upload for Vendors & Employees', () => {
  test('downloads sample XLSX templates and enforces RBAC create permissions', async () => {
    const vTpl = await request(app)
      .get('/api/v1/vendors/bulk-template')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(vTpl.status).toBe(200);
    expect(vTpl.headers['content-type']).toContain('spreadsheetml.sheet');

    const eTpl = await request(app)
      .get('/api/v1/employees/bulk-template')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId);
    expect(eTpl.status).toBe(200);
    expect(eTpl.headers['content-type']).toContain('spreadsheetml.sheet');

    const empBlocked = await request(app)
      .post('/api/v1/vendors/bulk-upload')
      .set('Authorization', `Bearer ${empToken}`)
      .set('X-Organization-Id', orgId)
      .attach('file', Buffer.from('Company Name\nDenied\n'), 'vendors.csv');
    expect(empBlocked.status).toBe(403);
  });

  test('bulk imports valid Vendors from XLSX, skips duplicates, reports invalid rows, and blocks spoofed EXEs', async () => {
    const xlsxBuf = makeXlsxBuffer('Vendors', [
      {
        'Company Name': 'Nova Cloud Infra',
        'Contact Person': 'Ananya Rao',
        Email: 'billing@novacloud.dev',
        GSTIN: '27AAACN1111A1Z5',
        'Bank Name': 'HDFC Bank',
        'Account Number': '502000987654',
        'IFSC Code': 'HDFC0000123',
      },
      {
        'Company Name': 'Nova Cloud Infra', // Duplicate in file
        Email: 'dup@novacloud.dev',
      },
      {
        'Company Name': 'X', // Too short -> validation failure
        Email: 'bad@novacloud.dev',
      },
      {
        'Company Name': 'Zenith Logistics Ltd',
        Email: 'ap@zenithlogistics.dev',
        GSTIN: '29AAACZ2222B1Z1',
      },
    ]);

    const res = await request(app)
      .post('/api/v1/vendors/bulk-upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .attach('file', xlsxBuf, 'vendors.xlsx');

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(2);
    expect(res.body.data.skippedCount).toBe(1);
    expect(res.body.data.failedCount).toBe(1);

    const dbCount = await Vendor.countDocuments({ organizationId: orgId });
    expect(dbCount).toBe(2);

    const audit = await AuditLog.findOne({ organizationId: orgId, action: 'vendors_bulk_imported' });
    expect(audit).toBeTruthy();

    // Reject spoofed Windows executable disguised as .xlsx
    const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const spoofed = await request(app)
      .post('/api/v1/vendors/bulk-upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .attach('file', exeBuf, 'malware.xlsx');
    expect(spoofed.status).toBe(400);
  });

  test('bulk imports Employees from XLSX with Decimal128 salary fields and duplicate email protection', async () => {
    const xlsxBuf = makeXlsxBuffer('Employees', [
      {
        'Full Name': 'Rohan Kulkarni',
        Email: 'rohan@company.dev',
        Department: 'Engineering',
        Designation: 'Staff Engineer',
        'Basic Salary': 85000,
        HRA: 34000,
        Allowances: 15000,
        'PF Deduction': 4200,
        'Tax Deduction': 12000,
      },
      {
        'Full Name': 'Rohan Duplicate',
        Email: 'rohan@company.dev', // Duplicate email
        Department: 'Engineering',
      },
      {
        'Full Name': 'Missing Email User',
        Email: 'not-an-email',
        Department: 'Operations',
      },
      {
        'Full Name': 'Meera Nair',
        Email: 'meera@company.dev',
        Department: 'Finance',
        'Basic Salary': 60000,
      },
    ]);

    const res = await request(app)
      .post('/api/v1/employees/bulk-upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Organization-Id', orgId)
      .attach('file', xlsxBuf, 'employees.xlsx');

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(2);
    expect(res.body.data.skippedCount).toBe(1);
    expect(res.body.data.failedCount).toBe(1);

    const rohan = await Employee.findOne({ organizationId: orgId, email: 'rohan@company.dev' });
    expect(rohan).toBeTruthy();
    expect(rohan!.employeeCode).toMatch(/^EMP-/);
    expect(rohan!.salaryStructure.basicSalary.toString()).toBe('85000.00');

    const audit = await AuditLog.findOne({ organizationId: orgId, action: 'employees_bulk_imported' });
    expect(audit).toBeTruthy();
  });
});
