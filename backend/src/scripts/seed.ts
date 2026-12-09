import crypto from 'crypto';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { syncRbacCatalog } from '../modules/rbac/rbac.service';
import { ensureDefaultWorkflows } from '../modules/approvals/approval.service';
import {
  Organization,
  Role,
  User,
  UserMembership,
  Vendor,
  Employee,
  Expense,
  Income,
  Invoice,
  Payment,
  Budget,
  getNextSequence,
} from '../models';
import { calculateGstAndTds, toDecimal128 } from '../utils/money';

async function seed() {
  await connectDatabase();
  await syncRbacCatalog();

  let org = await Organization.findOne({ slug: 'acme-fintech' });
  if (!org) {
    org = await Organization.create({
      name: 'Acme FinTech Pvt Ltd',
      slug: 'acme-fintech',
      status: 'active',
      email: 'finance@acmefintech.example',
      gstin: '27AABCA1234F1Z5',
      pan: 'AABCA1234F',
      stateCode: '27',
      address: {
        line1: '402 BKC Financial Towers',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400051',
        country: 'India',
      },
      defaultCurrency: 'INR',
      fiscalYearStartMonth: 4,
      subscription: {
        plan: 'enterprise',
        status: 'active',
        maxUsers: 250,
        licenseKey: `LIC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      },
    });
  }

  const roleSlugs = [
    'super_admin',
    'admin',
    'finance_manager',
    'accountant',
    'hr_payroll_manager',
    'employee',
    'viewer_auditor',
  ];
  const roles = await Role.find({ slug: { $in: roleSlugs }, organizationId: null });
  const roleMap = new Map(roles.map((r) => [r.slug, r._id]));

  const usersToSeed = [
    { name: 'Platform Super Admin', email: 'superadmin@fincore.dev', slug: 'super_admin', isSuperAdmin: true, dept: 'Executive' },
    { name: 'Org Admin', email: 'admin@fincore.dev', slug: 'admin', isSuperAdmin: false, dept: 'Administration' },
    { name: 'Finance Manager', email: 'finance@fincore.dev', slug: 'finance_manager', isSuperAdmin: false, dept: 'Finance' },
    { name: 'Senior Accountant', email: 'accountant@fincore.dev', slug: 'accountant', isSuperAdmin: false, dept: 'Accounting' },
    { name: 'HR & Payroll Lead', email: 'hr@fincore.dev', slug: 'hr_payroll_manager', isSuperAdmin: false, dept: 'Human Resources' },
    { name: 'Rohan Sharma', email: 'employee@fincore.dev', slug: 'employee', isSuperAdmin: false, dept: 'Engineering' },
    { name: 'External Auditor', email: 'auditor@fincore.dev', slug: 'viewer_auditor', isSuperAdmin: false, dept: 'Audit' },
  ];

  const createdUsers: Record<string, string> = {};
  for (const u of usersToSeed) {
    let user = await User.findOne({ email: u.email });
    if (!user) {
      user = await User.create({
        name: u.name,
        email: u.email,
        password: 'Password123!',
        authProvider: 'local',
        isSuperAdmin: u.isSuperAdmin,
        status: 'active',
      });
    }
    createdUsers[u.slug] = user._id.toString();

    const roleId = roleMap.get(u.slug);
    if (roleId) {
      await UserMembership.updateOne(
        { userId: user._id, organizationId: org._id },
        {
          $setOnInsert: {
            roleIds: [roleId],
            department: u.dept,
            isDefault: true,
            status: 'active',
          },
        },
        { upsert: true }
      );
    }
  }

  await ensureDefaultWorkflows(org._id, createdUsers['admin']);

  const existingVendors = await Vendor.countDocuments({ organizationId: org._id });
  if (existingVendors === 0) {
    const v1 = await Vendor.create({
      organizationId: org._id,
      vendorCode: await getNextSequence(`vendor:${org._id}`, 'VND', 4),
      companyName: 'CloudScale Infrastructure Pvt Ltd',
      contactPerson: 'Vikram Mehta',
      email: 'billing@cloudscale.example',
      gstin: '27AAACC1234D1Z9',
      stateCode: '27',
      paymentTermsDays: 30,
      defaultCategory: 'Software/Licenses',
      bankDetails: {
        accountHolderName: 'CloudScale Infrastructure Pvt Ltd',
        accountNumber: '50200019283746',
        ifscCode: 'HDFC0000123',
        bankName: 'HDFC Bank',
      },
      createdBy: createdUsers['finance_manager'],
    });

    const emp1 = await Employee.create({
      organizationId: org._id,
      userId: createdUsers['employee'],
      employeeCode: await getNextSequence(`employee:${org._id}`, 'EMP', 4),
      fullName: 'Rohan Sharma',
      email: 'employee@fincore.dev',
      department: 'Engineering',
      designation: 'Senior Engineer',
      salaryStructure: {
        basicSalary: toDecimal128(80000),
        hra: toDecimal128(32000),
        allowances: toDecimal128(18000),
        pfDeduction: toDecimal128(3600),
        taxDeduction: toDecimal128(12000),
        otherDeductions: toDecimal128(0),
        currency: 'INR',
      },
      createdBy: createdUsers['hr_payroll_manager'],
    });

    const calc = calculateGstAndTds({
      amount: 50000,
      gstRatePercent: 18,
      tdsRatePercent: 10,
      supplyType: 'intra_state',
      isTaxInclusive: false,
    });

    const exp1 = await Expense.create({
      organizationId: org._id,
      expenseNumber: await getNextSequence(`expense:${org._id}:2026`, 'EXP-2026', 4),
      expenseType: 'vendor',
      category: 'Software/Licenses',
      department: 'Engineering',
      expenseDate: new Date(),
      description: 'Monthly Production Cloud Hosting',
      vendorId: v1._id,
      vendorName: v1.companyName,
      invoiceNumber: 'CS-2026-881',
      gstin: v1.gstin,
      supplyType: 'intra_state',
      isTaxInclusive: false,
      isTaxable: true,
      currency: 'INR',
      exchangeRate: toDecimal128(1, 6),
      baseAmount: toDecimal128(calc.baseAmount),
      cgstRate: toDecimal128(calc.cgstRate),
      sgstRate: toDecimal128(calc.sgstRate),
      igstRate: toDecimal128(calc.igstRate),
      cgstAmount: toDecimal128(calc.cgstAmount),
      sgstAmount: toDecimal128(calc.sgstAmount),
      igstAmount: toDecimal128(calc.igstAmount),
      totalTaxAmount: toDecimal128(calc.totalTaxAmount),
      tdsRate: toDecimal128(calc.tdsRate),
      tdsAmount: toDecimal128(calc.tdsAmount),
      grossAmount: toDecimal128(calc.grossAmount),
      netPayableAmount: toDecimal128(calc.netPayableAmount),
      baseCurrencyBaseAmount: toDecimal128(calc.baseCurrencyBaseAmount),
      baseCurrencyTaxAmount: toDecimal128(calc.baseCurrencyTaxAmount),
      baseCurrencyGrossAmount: toDecimal128(calc.baseCurrencyGrossAmount),
      baseCurrencyTdsAmount: toDecimal128(calc.baseCurrencyTdsAmount),
      baseCurrencyNetPayable: toDecimal128(calc.baseCurrencyNetPayable),
      approvalStatus: 'Approved',
      paymentStatus: 'Fully Paid',
      paidAmount: toDecimal128(calc.baseCurrencyNetPayable),
      paymentDate: new Date(),
      transactionReference: 'UTR-992837123',
      createdBy: createdUsers['accountant'],
      approvedBy: createdUsers['finance_manager'],
      approvedAt: new Date(),
    });

    await Payment.create({
      organizationId: org._id,
      paymentNumber: await getNextSequence(`payment:${org._id}:2026`, 'TXN-2026', 4),
      paymentDirection: 'outbound',
      paymentCategory: 'vendor_payment',
      expenseId: exp1._id,
      vendorId: v1._id,
      amount: toDecimal128(calc.netPayableAmount),
      currency: 'INR',
      exchangeRate: toDecimal128(1, 6),
      baseCurrencyAmount: toDecimal128(calc.baseCurrencyNetPayable),
      paymentMethod: 'neft_rtgs',
      paymentReference: 'UTR-992837123',
      status: 'Completed',
      reconciled: true,
      reconciledAt: new Date(),
      createdBy: createdUsers['finance_manager'],
    });

    await Income.create({
      organizationId: org._id,
      incomeNumber: await getNextSequence(`income:${org._id}:2026`, 'INC-2026', 4),
      date: new Date(),
      source: 'Enterprise SaaS Subscriptions',
      category: 'Recurring Revenue',
      customerName: 'Global Retail Corp',
      currency: 'INR',
      exchangeRate: toDecimal128(1, 6),
      originalAmount: toDecimal128(450000),
      gstAmount: toDecimal128(81000),
      totalAmount: toDecimal128(531000),
      baseCurrencyAmount: toDecimal128(531000),
      paymentMethod: 'Bank Transfer',
      referenceNumber: 'NEFT-INC-4410',
      status: 'Received',
      createdBy: createdUsers['accountant'],
    });

    await Invoice.create({
      organizationId: org._id,
      invoiceNumber: await getNextSequence(`invoice:${org._id}:2026`, 'CINV-2026', 4),
      invoiceType: 'customer',
      partyName: 'Global Retail Corp',
      partyGstin: '27AAACG9876B1Z2',
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      currency: 'INR',
      exchangeRate: toDecimal128(1, 6),
      supplyType: 'intra_state',
      lineItems: [
        {
          description: 'Annual FinCore Platform License',
          hsnSac: '998314',
          quantity: 1,
          unitPrice: toDecimal128(450000),
          gstRate: 18,
          baseAmount: toDecimal128(450000),
          taxAmount: toDecimal128(81000),
          totalAmount: toDecimal128(531000),
        },
      ],
      subTotal: toDecimal128(450000),
      cgstAmount: toDecimal128(40500),
      sgstAmount: toDecimal128(40500),
      igstAmount: toDecimal128(0),
      totalTaxAmount: toDecimal128(81000),
      tdsRate: toDecimal128(0),
      tdsAmount: toDecimal128(0),
      totalAmount: toDecimal128(531000),
      paidAmount: toDecimal128(531000),
      balanceDue: toDecimal128(0),
      status: 'Paid',
      createdBy: createdUsers['accountant'],
    });

    await Budget.create({
      organizationId: org._id,
      name: 'Annual Cloud & Software Budget',
      fiscalYear: new Date().getFullYear(),
      periodType: 'yearly',
      category: 'Software/Licenses',
      department: 'Engineering',
      allocatedAmount: toDecimal128(500000),
      alertThresholdPercent: 80,
      createdBy: createdUsers['finance_manager'],
    });

    // Silence unused var lint
    void emp1;
  }

  console.log('Seed completed successfully.');
  await disconnectDatabase();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
