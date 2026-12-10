import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Vendor, Expense, Invoice, Payment, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { uploadAttachment, uploadExcelMemory, verifyDiskAttachmentsMagicBytes } from '../../middleware/upload';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { toDecimal, addMoney, subMoney } from '../../utils/money';
import { recordAuditLog } from '../audit/audit.service';
import {
  buildExcelTemplateBuffer,
  parseUploadedSpreadsheet,
  pickField,
  pickNumericField,
} from '../../utils/bulkExcel';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

function sanitizeVendorForCaller(vendorDoc: unknown, canReadBank: boolean) {
  const obj =
    typeof (vendorDoc as { toJSON?: () => Record<string, unknown> }).toJSON === 'function'
      ? (vendorDoc as { toJSON: () => Record<string, unknown> }).toJSON()
      : (vendorDoc as Record<string, unknown>);

  if (!canReadBank && obj.bankDetails && typeof obj.bankDetails === 'object') {
    const bd = obj.bankDetails as Record<string, string | undefined>;
    const acct = bd.accountNumber || '';
    obj.bankDetails = {
      accountHolderName: bd.accountHolderName,
      accountNumber: acct ? `****${acct.slice(-4)}` : undefined,
      ifscCode: bd.ifscCode,
      bankName: bd.bankName,
      restricted: true,
    };
  }
  return obj;
}

router.get(
  '/',
  requirePermission('vendors:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search as string)?.trim();
    const status = (req.query.status as string)?.trim();

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { companyName: { $regex: search, $options: 'i' } },
        { vendorCode: { $regex: search, $options: 'i' } },
        { gstin: { $regex: search, $options: 'i' } },
        { contactPerson: { $regex: search, $options: 'i' } },
      ];
    }

    const [vendors, total] = await Promise.all([
      Vendor.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Vendor.countDocuments(filter),
    ]);

    const canReadBank =
      req.auth!.isSuperAdmin || req.auth!.access.permissions.includes('vendors:read_bank');

    // Compute billed / paid / outstanding per vendor
    const vendorIds = vendors.map((v) => v._id);
    const [expenses, payments] = await Promise.all([
      Expense.find({
        organizationId: orgId,
        vendorId: { $in: vendorIds },
        approvalStatus: { $ne: 'Rejected' },
      }).select('vendorId baseCurrencyNetPayable paidAmount'),
      Payment.find({
        organizationId: orgId,
        vendorId: { $in: vendorIds },
        status: 'Completed',
      }).select('vendorId baseCurrencyAmount'),
    ]);

    const enriched = vendors.map((v) => {
      const vExpenses = expenses.filter((e) => e.vendorId?.toString() === v._id.toString());
      const vPayments = payments.filter((p) => p.vendorId?.toString() === v._id.toString());
      const totalBilled = addMoney(...vExpenses.map((e) => e.baseCurrencyNetPayable));
      const totalPaid = addMoney(...vPayments.map((p) => p.baseCurrencyAmount));
      const outstanding = subMoney(totalBilled, totalPaid);

      return {
        ...sanitizeVendorForCaller(v, canReadBank),
        totalBilled: Number(totalBilled.toFixed(2)),
        totalPaid: Number(totalPaid.toFixed(2)),
        outstandingBalance: Number(
          (outstanding.isNegative() ? toDecimal(0) : outstanding).toFixed(2)
        ),
      };
    });

    sendPaginated(res, enriched, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

const vendorBodySchema = z.object({
  companyName: z.string().min(2).max(150).trim(),
  contactPerson: z.string().max(100).trim().optional(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(30).trim().optional(),
  gstin: z.string().max(20).trim().optional(),
  pan: z.string().max(20).trim().optional(),
  stateCode: z.string().max(5).trim().optional(),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
  defaultCategory: z.string().max(80).trim().optional(),
  status: z.enum(['active', 'inactive', 'blocked']).default('active'),
  billingAddress: z
    .object({
      line1: z.string().optional(),
      line2: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postalCode: z.string().optional(),
      country: z.string().optional(),
    })
    .optional(),
  bankDetails: z
    .object({
      accountHolderName: z.string().optional(),
      accountNumber: z.string().optional(),
      ifscCode: z.string().optional(),
      bankName: z.string().optional(),
      branch: z.string().optional(),
    })
    .optional(),
});

router.post(
  '/',
  requirePermission('vendors:create'),
  validate({ body: vendorBodySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const vendorCode = await getNextSequence(`vendor:${orgId}`, 'VND', 4);

    const vendor = await Vendor.create({
      ...req.body,
      email: req.body.email || undefined,
      organizationId: orgId,
      vendorCode,
      createdBy: req.auth!.userId,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'vendor_created',
      module: 'vendors',
      recordId: vendor._id.toString(),
      recordRef: `${vendor.vendorCode} - ${vendor.companyName}`,
      newValues: { companyName: vendor.companyName, gstin: vendor.gstin },
      req,
    });

    sendSuccess(res, vendor, 201);
  })
);

router.get(
  '/bulk-template',
  requirePermission('vendors:create'),
  asyncHandler(async (_req: Request, res: Response) => {
    const buffer = buildExcelTemplateBuffer('Vendors', [
      {
        'Company Name': 'Acme Cloud Services Pvt Ltd',
        'Contact Person': 'Vikram Mehta',
        Email: 'billing@acmecloud.example',
        Phone: '+91 98765 43210',
        GSTIN: '27AAACC1234D1Z9',
        PAN: 'AAACC1234D',
        'State Code': '27',
        'Payment Terms Days': 30,
        'Default Category': 'Software/Licenses',
        Status: 'active',
        'Bank Name': 'HDFC Bank',
        'Account Number': '50200012345678',
        'IFSC Code': 'HDFC0000123',
        'Billing Address Line 1': '101 Tech Park',
        City: 'Mumbai',
        State: 'Maharashtra',
        'Postal Code': '400001',
        Country: 'India',
      },
    ]);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="vendors_import_template.xlsx"');
    res.send(buffer);
  })
);

router.post(
  '/bulk-upload',
  requirePermission('vendors:create'),
  uploadExcelMemory.single('file'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new BadRequestError('Excel (.xlsx) or CSV (.csv) file is required');
    const orgId = req.auth!.organizationId!;
    const rows = parseUploadedSpreadsheet(req.file);

    const existingVendors = await Vendor.find({ organizationId: orgId })
      .select('companyName gstin')
      .lean();
    const seenCompanyNames = new Set(
      existingVendors.map((v) => String(v.companyName || '').trim().toLowerCase()).filter(Boolean)
    );
    const seenGstins = new Set(
      existingVendors.map((v) => String(v.gstin || '').trim().toUpperCase()).filter(Boolean)
    );

    const errors: Array<{ row: number; label: string; reason: string; type: 'duplicate' | 'validation' }> = [];
    const created: Array<{ _id: string; vendorCode: string; companyName: string }> = [];
    let skippedCount = 0;

    for (const { rowNumber, fields } of rows) {
      const companyName = pickField(fields, ['Company Name', 'Vendor Name', 'Vendor', 'Name', 'companyName']);
      const label = companyName || `Row ${rowNumber}`;

      const rawStatus = (pickField(fields, ['Status', 'status']) || 'active').toLowerCase();
      const normalizedStatus = ['active', 'inactive', 'blocked'].includes(rawStatus)
        ? (rawStatus as 'active' | 'inactive' | 'blocked')
        : 'active';

      const bankAcc = pickField(fields, ['Account Number', 'Bank Account', 'accountNumber']);
      const bankName = pickField(fields, ['Bank Name', 'bankName']);
      const ifscCode = pickField(fields, ['IFSC Code', 'IFSC', 'ifscCode']);
      const addressLine1 = pickField(fields, ['Billing Address Line 1', 'Address', 'Line 1', 'line1']);

      const candidate = {
        companyName: companyName || '',
        contactPerson: pickField(fields, ['Contact Person', 'Contact', 'contactPerson']),
        email: pickField(fields, ['Email', 'Work Email', 'Billing Email', 'email']) || '',
        phone: pickField(fields, ['Phone', 'Phone Number', 'Mobile', 'phone']),
        gstin: pickField(fields, ['GSTIN', 'GST Number', 'gstin']),
        pan: pickField(fields, ['PAN', 'PAN Number', 'pan']),
        stateCode: pickField(fields, ['State Code', 'stateCode']),
        paymentTermsDays: pickNumericField(fields, ['Payment Terms Days', 'Payment Terms', 'paymentTermsDays'], 30),
        defaultCategory: pickField(fields, ['Default Category', 'Category', 'defaultCategory']) || 'General',
        status: normalizedStatus,
        billingAddress:
          addressLine1 || pickField(fields, ['City', 'State', 'Postal Code'])
            ? {
                line1: addressLine1,
                city: pickField(fields, ['City', 'city']),
                state: pickField(fields, ['State', 'state']),
                postalCode: pickField(fields, ['Postal Code', 'Pincode', 'ZIP', 'postalCode']),
                country: pickField(fields, ['Country', 'country']) || 'India',
              }
            : undefined,
        bankDetails:
          bankAcc || bankName || ifscCode
            ? {
                accountHolderName: pickField(fields, ['Account Holder Name', 'accountHolderName']) || companyName,
                bankName,
                accountNumber: bankAcc,
                ifscCode,
              }
            : undefined,
      };

      const parsed = vendorBodySchema.safeParse(candidate);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
        errors.push({ row: rowNumber, label, reason: msg, type: 'validation' });
        continue;
      }

      const normCompany = parsed.data.companyName.trim().toLowerCase();
      const normGstin = parsed.data.gstin?.trim().toUpperCase();
      if (seenCompanyNames.has(normCompany) || (normGstin && seenGstins.has(normGstin))) {
        skippedCount++;
        errors.push({
          row: rowNumber,
          label: parsed.data.companyName,
          reason: normGstin && seenGstins.has(normGstin)
            ? `Duplicate GSTIN (${normGstin})`
            : 'Duplicate vendor company name already exists',
          type: 'duplicate',
        });
        continue;
      }

      const vendorCode = await getNextSequence(`vendor:${orgId}`, 'VND', 4);
      const vendor = await Vendor.create({
        ...parsed.data,
        email: parsed.data.email || undefined,
        organizationId: orgId,
        vendorCode,
        createdBy: req.auth!.userId,
      });

      seenCompanyNames.add(normCompany);
      if (normGstin) seenGstins.add(normGstin);
      created.push({
        _id: vendor._id.toString(),
        vendorCode: vendor.vendorCode,
        companyName: vendor.companyName,
      });
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'vendors_bulk_imported',
      module: 'vendors',
      newValues: {
        fileName: req.file.originalname,
        totalRows: rows.length,
        importedCount: created.length,
        skippedCount,
        failedCount: errors.filter((e) => e.type === 'validation').length,
      },
      req,
    });

    sendSuccess(res, {
      totalRows: rows.length,
      importedCount: created.length,
      skippedCount,
      failedCount: errors.filter((e) => e.type === 'validation').length,
      errors,
      created,
    });
  })
);

router.get(
  '/:id',
  requirePermission('vendors:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    if (!mongoose.isValidObjectId(req.params.id)) throw new NotFoundError('Vendor not found');
    const vendor = await Vendor.findOne({ _id: req.params.id, organizationId: orgId });
    if (!vendor) throw new NotFoundError('Vendor not found');

    const canReadBank =
      req.auth!.isSuperAdmin || req.auth!.access.permissions.includes('vendors:read_bank');

    const [expenses, invoices, payments] = await Promise.all([
      Expense.find({ organizationId: orgId, vendorId: vendor._id }).sort({ expenseDate: -1 }).limit(50),
      Invoice.find({ organizationId: orgId, vendorId: vendor._id }).sort({ issueDate: -1 }).limit(50),
      Payment.find({ organizationId: orgId, vendorId: vendor._id }).sort({ paidAt: -1 }).limit(50),
    ]);

    if (canReadBank && vendor.bankDetails?.accountNumber) {
      await recordAuditLog({
        organizationId: orgId,
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        userRole: req.auth!.access.roleSlugs.join(','),
        action: 'sensitive_vendor_bank_viewed',
        module: 'vendors',
        recordId: vendor._id.toString(),
        recordRef: `${vendor.vendorCode} - ${vendor.companyName}`,
        req,
      });
    }

    sendSuccess(res, {
      vendor: sanitizeVendorForCaller(vendor, canReadBank),
      expenses,
      invoices,
      payments,
    });
  })
);

router.put(
  '/:id',
  requirePermission('vendors:update'),
  validate({ body: vendorBodySchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const vendor = await Vendor.findOne({ _id: req.params.id, organizationId: orgId });
    if (!vendor) throw new NotFoundError('Vendor not found');

    const prev = { companyName: vendor.companyName, gstin: vendor.gstin, status: vendor.status };
    Object.assign(vendor, req.body);
    await vendor.save();

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'vendor_updated',
      module: 'vendors',
      recordId: vendor._id.toString(),
      recordRef: vendor.companyName,
      previousValues: prev,
      newValues: { companyName: vendor.companyName, gstin: vendor.gstin, status: vendor.status },
      req,
    });

    sendSuccess(res, vendor);
  })
);

router.post(
  '/:id/documents',
  requirePermission('vendors:update'),
  uploadAttachment.array('documents', 5),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const vendor = await Vendor.findOne({ _id: req.params.id, organizationId: orgId });
    if (!vendor) throw new NotFoundError('Vendor not found');

    const files = (req.files as Express.Multer.File[]) || [];
    verifyDiskAttachmentsMagicBytes(files);
    for (const file of files) {
      vendor.documents.push({
        name: file.originalname,
        url: `/uploads/${file.filename}`,
        mimeType: file.mimetype,
        size: file.size,
        uploadedAt: new Date(),
      });
    }
    await vendor.save();
    sendSuccess(res, vendor);
  })
);

router.delete(
  '/:id',
  requirePermission('vendors:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const vendor = await Vendor.findOneAndDelete({ _id: req.params.id, organizationId: orgId });
    if (!vendor) throw new NotFoundError('Vendor not found');

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'vendor_deleted',
      module: 'vendors',
      recordId: vendor._id.toString(),
      recordRef: vendor.companyName,
      req,
    });

    sendSuccess(res, { message: 'Vendor deleted' });
  })
);

export default router;
