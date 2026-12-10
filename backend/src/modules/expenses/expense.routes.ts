import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Expense, Vendor, Employee, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { uploadAttachment, verifyDiskAttachmentsMagicBytes } from '../../middleware/upload';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { calculateGstAndTds, toDecimal128 } from '../../utils/money';
import { currencyService } from '../../services/currency.service';
import { initiateApprovalRequest } from '../approvals/approval.service';
import { recordAuditLog } from '../audit/audit.service';
import { postExpenseApprovalJournal } from '../accounting/accounting.service';
import { checkBudgetThresholdsForExpense, checkTransactionAnomaly } from '../automation/automation.service';
import { createNotification } from '../notifications/notification.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType(['company', 'personal']),
  requireActiveSubscription
);

router.get(
  '/',
  requirePermission('expenses:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (req.auth!.access.isOwnScopedOnly) {
      filter.createdBy = req.auth!.userId;
    }

    if (req.query.expenseType) filter.expenseType = req.query.expenseType;
    if (req.query.approvalStatus) filter.approvalStatus = req.query.approvalStatus;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.vendorId) filter.vendorId = req.query.vendorId;
    if (req.query.employeeId) filter.employeeId = req.query.employeeId;

    if (req.query.startDate || req.query.endDate) {
      const dateCond: Record<string, Date> = {};
      if (req.query.startDate) dateCond.$gte = new Date(String(req.query.startDate));
      if (req.query.endDate) dateCond.$lte = new Date(String(req.query.endDate));
      filter.expenseDate = dateCond;
    }

    if (req.query.search) {
      const s = String(req.query.search).trim();
      filter.$or = [
        { expenseNumber: { $regex: s, $options: 'i' } },
        { description: { $regex: s, $options: 'i' } },
        { vendorName: { $regex: s, $options: 'i' } },
        { employeeName: { $regex: s, $options: 'i' } },
        { invoiceNumber: { $regex: s, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Expense.find(filter)
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .sort({ expenseDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Expense.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

const createExpenseSchema = z.object({
  expenseType: z.enum(['vendor', 'employee', 'salary', 'personal']),
  category: z.string().min(1).max(80).trim(),
  department: z.string().max(80).trim().optional(),
  expenseDate: z.coerce.date(),
  dueDate: z.coerce.date().optional(),
  description: z.string().min(2).max(500).trim(),
  remarks: z.string().max(500).trim().optional(),
  vendorId: z.string().optional().nullable(),
  vendorName: z.string().max(150).trim().optional(),
  employeeId: z.string().optional().nullable(),
  employeeName: z.string().max(150).trim().optional(),
  invoiceNumber: z.string().max(80).trim().optional(),
  gstin: z.string().max(20).trim().optional(),
  supplyType: z.enum(['intra_state', 'inter_state', 'exempt', 'zero_rated']).default('intra_state'),
  isTaxInclusive: z.boolean().default(false),
  isTaxable: z.boolean().default(true),
  currency: z.string().length(3).default('INR'),
  amount: z.coerce.number().positive(),
  gstRatePercent: z.coerce.number().min(0).max(100).default(0),
  tdsRatePercent: z.coerce.number().min(0).max(100).default(0),
  submitForApproval: z.boolean().default(true),
});

router.post(
  '/',
  requirePermission('expenses:create'),
  validate({ body: createExpenseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const body = req.body;
    const isPersonal = req.auth!.workspaceType === 'personal';

    if (isPersonal && (body.expenseType === 'vendor' || body.expenseType === 'salary')) {
      throw new ForbiddenError('Vendor and salary expenses are only permitted inside a company workspace');
    }

    if (body.expenseType === 'salary' && !req.auth!.access.permissions.includes('payroll:create') && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Use the Payroll module or hold payroll:create permission for salary expenses');
    }

    let resolvedVendorName = isPersonal ? undefined : body.vendorName;
    let resolvedGstin = isPersonal ? undefined : body.gstin;
    if (!isPersonal && body.vendorId) {
      const vendor = await Vendor.findOne({ _id: body.vendorId, organizationId: orgId });
      if (!vendor) throw new BadRequestError('Selected vendor not found in this organization');
      resolvedVendorName = vendor.companyName;
      resolvedGstin = resolvedGstin || vendor.gstin;
    }

    let resolvedEmployeeName = isPersonal ? undefined : body.employeeName;
    if (!isPersonal && body.employeeId) {
      const emp = await Employee.findOne({ _id: body.employeeId, organizationId: orgId });
      if (!emp) throw new BadRequestError('Selected employee not found in this organization');
      resolvedEmployeeName = emp.fullName;
    }

    const fxRate = await currencyService.getExchangeRate(body.currency, 'INR');
    const taxCalc = calculateGstAndTds({
      amount: body.amount,
      gstRatePercent: body.isTaxable ? body.gstRatePercent : 0,
      tdsRatePercent: body.tdsRatePercent,
      supplyType: body.isTaxable ? body.supplyType : 'exempt',
      isTaxInclusive: body.isTaxInclusive,
      exchangeRate: fxRate,
    });

    if (body.invoiceNumber && body.expenseType === 'vendor') {
      const dupFilter: Record<string, unknown> = {
        organizationId: orgId,
        invoiceNumber: body.invoiceNumber,
        approvalStatus: { $ne: 'Rejected' },
      };
      if (body.vendorId) dupFilter.vendorId = body.vendorId;
      else if (resolvedVendorName) dupFilter.vendorName = resolvedVendorName;

      const duplicateInv = await Expense.findOne(dupFilter);
      if (duplicateInv) {
        throw new ConflictError(
          `Duplicate vendor invoice "${body.invoiceNumber}" already recorded under ${duplicateInv.expenseNumber}`
        );
      }
    }

    const year = new Date(body.expenseDate).getFullYear();
    const expenseNumber = await getNextSequence(`expense:${orgId}:${year}`, `EXP-${year}`, 4);

    const expense = await Expense.create({
      organizationId: orgId,
      expenseNumber,
      expenseType: isPersonal ? 'personal' : body.expenseType,
      category: body.category,
      department: isPersonal ? undefined : body.department || req.auth!.access.department,
      expenseDate: body.expenseDate,
      dueDate: body.dueDate,
      description: body.description,
      remarks: body.remarks,
      vendorId: isPersonal ? null : body.vendorId || null,
      vendorName: resolvedVendorName,
      employeeId: isPersonal ? null : body.employeeId || null,
      employeeName: resolvedEmployeeName || (body.expenseType === 'employee' ? req.auth!.name : undefined),
      invoiceNumber: isPersonal ? undefined : body.invoiceNumber,
      gstin: resolvedGstin,
      supplyType: body.isTaxable ? body.supplyType : 'exempt',
      isTaxInclusive: body.isTaxInclusive,
      isTaxable: body.isTaxable,
      currency: body.currency.toUpperCase(),
      exchangeRate: toDecimal128(taxCalc.exchangeRate, 6),
      baseAmount: toDecimal128(taxCalc.baseAmount),
      cgstRate: toDecimal128(taxCalc.cgstRate),
      sgstRate: toDecimal128(taxCalc.sgstRate),
      igstRate: toDecimal128(taxCalc.igstRate),
      cgstAmount: toDecimal128(taxCalc.cgstAmount),
      sgstAmount: toDecimal128(taxCalc.sgstAmount),
      igstAmount: toDecimal128(taxCalc.igstAmount),
      totalTaxAmount: toDecimal128(taxCalc.totalTaxAmount),
      tdsRate: toDecimal128(taxCalc.tdsRate),
      tdsAmount: toDecimal128(taxCalc.tdsAmount),
      grossAmount: toDecimal128(taxCalc.grossAmount),
      netPayableAmount: toDecimal128(taxCalc.netPayableAmount),
      baseCurrencyBaseAmount: toDecimal128(taxCalc.baseCurrencyBaseAmount),
      baseCurrencyTaxAmount: toDecimal128(taxCalc.baseCurrencyTaxAmount),
      baseCurrencyGrossAmount: toDecimal128(taxCalc.baseCurrencyGrossAmount),
      baseCurrencyTdsAmount: toDecimal128(taxCalc.baseCurrencyTdsAmount),
      baseCurrencyNetPayable: toDecimal128(taxCalc.baseCurrencyNetPayable),
      approvalStatus: isPersonal ? 'Approved' : body.submitForApproval ? 'Pending' : 'Draft',
      paymentStatus: isPersonal ? 'Fully Paid' : 'Not Paid',
      createdBy: req.auth!.userId,
    });

    if (!isPersonal && body.submitForApproval) {
      await initiateApprovalRequest({
        organizationId: orgId,
        entityType: 'expense',
        entityId: expense._id.toString(),
        entityNumber: expense.expenseNumber,
        amount: taxCalc.baseCurrencyNetPayable,
        requestedBy: req.auth!.userId,
        actorName: req.auth!.name,
      });
    }

    await checkTransactionAnomaly({
      organizationId: orgId,
      category: expense.category,
      amount: taxCalc.baseCurrencyNetPayable,
      expenseNumber: expense.expenseNumber,
      expenseId: expense._id.toString(),
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'expense_created',
      module: 'expenses',
      recordId: expense._id.toString(),
      recordRef: expense.expenseNumber,
      newValues: {
        expenseType: expense.expenseType,
        netPayable: taxCalc.baseCurrencyNetPayable,
        currency: expense.currency,
      },
      req,
    });

    sendSuccess(res, expense, 201);
  })
);

router.get(
  '/:id',
  requirePermission('expenses:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email');
    if (!expense) throw new NotFoundError('Expense not found');

    if (req.auth!.access.isOwnScopedOnly && expense.createdBy?._id?.toString() !== req.auth!.userId) {
      throw new ForbiddenError('You can only view your own expenses');
    }

    sendSuccess(res, expense);
  })
);

router.put(
  '/:id',
  requirePermission('expenses:update'),
  validate({ body: createExpenseSchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');

    if (req.auth!.access.isOwnScopedOnly && expense.createdBy.toString() !== req.auth!.userId) {
      throw new ForbiddenError('You can only update your own expenses');
    }
    if (expense.approvalStatus === 'Approved' && expense.paymentStatus === 'Fully Paid') {
      throw new BadRequestError('Cannot modify a fully paid approved expense');
    }

    const prev = { description: expense.description, netPayable: expense.netPayableAmount.toString() };
    const body = req.body;

    if (body.category !== undefined) expense.category = body.category;
    if (body.department !== undefined) expense.department = body.department;
    if (body.expenseDate !== undefined) expense.expenseDate = body.expenseDate;
    if (body.dueDate !== undefined) expense.dueDate = body.dueDate;
    if (body.description !== undefined) expense.description = body.description;
    if (body.remarks !== undefined) expense.remarks = body.remarks;
    if (body.invoiceNumber !== undefined) expense.invoiceNumber = body.invoiceNumber;
    if (body.gstin !== undefined) expense.gstin = body.gstin;

    if (
      body.amount !== undefined ||
      body.gstRatePercent !== undefined ||
      body.tdsRatePercent !== undefined ||
      body.supplyType !== undefined ||
      body.isTaxInclusive !== undefined ||
      body.isTaxable !== undefined ||
      body.currency !== undefined
    ) {
      const currency = (body.currency || expense.currency).toUpperCase();
      const fxRate = await currencyService.getExchangeRate(currency, 'INR');
      const isTaxable = body.isTaxable ?? expense.isTaxable;
      const supplyType = isTaxable ? body.supplyType ?? expense.supplyType : 'exempt';
      const gstRate =
        body.gstRatePercent ??
        (supplyType === 'inter_state'
          ? Number(expense.igstRate.toString())
          : Number(expense.cgstRate.toString()) + Number(expense.sgstRate.toString()));

      const taxCalc = calculateGstAndTds({
        amount: body.amount ?? expense.baseAmount.toString(),
        gstRatePercent: isTaxable ? gstRate : 0,
        tdsRatePercent: body.tdsRatePercent ?? expense.tdsRate.toString(),
        supplyType,
        isTaxInclusive: body.isTaxInclusive ?? expense.isTaxInclusive,
        exchangeRate: fxRate,
      });

      expense.currency = currency;
      expense.supplyType = supplyType;
      expense.isTaxable = isTaxable;
      expense.exchangeRate = toDecimal128(taxCalc.exchangeRate, 6);
      expense.baseAmount = toDecimal128(taxCalc.baseAmount);
      expense.cgstRate = toDecimal128(taxCalc.cgstRate);
      expense.sgstRate = toDecimal128(taxCalc.sgstRate);
      expense.igstRate = toDecimal128(taxCalc.igstRate);
      expense.cgstAmount = toDecimal128(taxCalc.cgstAmount);
      expense.sgstAmount = toDecimal128(taxCalc.sgstAmount);
      expense.igstAmount = toDecimal128(taxCalc.igstAmount);
      expense.totalTaxAmount = toDecimal128(taxCalc.totalTaxAmount);
      expense.tdsRate = toDecimal128(taxCalc.tdsRate);
      expense.tdsAmount = toDecimal128(taxCalc.tdsAmount);
      expense.grossAmount = toDecimal128(taxCalc.grossAmount);
      expense.netPayableAmount = toDecimal128(taxCalc.netPayableAmount);
      expense.baseCurrencyBaseAmount = toDecimal128(taxCalc.baseCurrencyBaseAmount);
      expense.baseCurrencyTaxAmount = toDecimal128(taxCalc.baseCurrencyTaxAmount);
      expense.baseCurrencyGrossAmount = toDecimal128(taxCalc.baseCurrencyGrossAmount);
      expense.baseCurrencyTdsAmount = toDecimal128(taxCalc.baseCurrencyTdsAmount);
      expense.baseCurrencyNetPayable = toDecimal128(taxCalc.baseCurrencyNetPayable);
    }

    await expense.save();

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'expense_updated',
      module: 'expenses',
      recordId: expense._id.toString(),
      recordRef: expense.expenseNumber,
      previousValues: prev,
      newValues: { description: expense.description, netPayable: expense.netPayableAmount.toString() },
      req,
    });

    sendSuccess(res, expense);
  })
);

router.post(
  '/:id/attachments',
  requirePermission(['expenses:update', 'expenses:create']),
  uploadAttachment.array('files', 5),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');

    if (req.auth!.access.isOwnScopedOnly && expense.createdBy.toString() !== req.auth!.userId) {
      throw new ForbiddenError('Cannot attach files to another user expense');
    }

    const files = (req.files as Express.Multer.File[]) || [];
    verifyDiskAttachmentsMagicBytes(files);
    for (const file of files) {
      expense.attachments.push({
        name: file.originalname,
        url: `/uploads/${file.filename}`,
        mimeType: file.mimetype,
        size: file.size,
        uploadedAt: new Date(),
      });
    }
    await expense.save();
    sendSuccess(res, expense);
  })
);

router.post(
  '/:id/submit',
  requirePermission('expenses:create'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');
    if (req.auth!.access.isOwnScopedOnly && expense.createdBy.toString() !== req.auth!.userId) {
      throw new ForbiddenError('Cannot submit another user expense');
    }
    if (expense.approvalStatus !== 'Draft') {
      throw new BadRequestError('Only Draft expenses can be submitted');
    }
    expense.approvalStatus = 'Pending';
    await expense.save();

    await initiateApprovalRequest({
      organizationId: orgId,
      entityType: 'expense',
      entityId: expense._id.toString(),
      entityNumber: expense.expenseNumber,
      amount: expense.baseCurrencyNetPayable.toString(),
      requestedBy: req.auth!.userId,
      actorName: req.auth!.name,
    });
    sendSuccess(res, expense);
  })
);

router.post(
  '/:id/approve',
  requirePermission('expenses:approve'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');
    if (expense.approvalStatus === 'Approved') {
      throw new BadRequestError('Expense is already approved');
    }

    expense.approvalStatus = 'Approved';
    expense.approvedBy = req.auth!.userId as unknown as typeof expense.approvedBy;
    expense.approvedAt = new Date();
    expense.rejectionReason = undefined;
    await expense.save();

    await postExpenseApprovalJournal({
      organizationId: orgId,
      expenseId: expense._id.toString(),
      expenseNumber: expense.expenseNumber,
      expenseType: expense.expenseType,
      expenseDate: expense.expenseDate,
      baseAmount: expense.baseCurrencyBaseAmount.toString(),
      taxAmount: expense.baseCurrencyTaxAmount.toString(),
      tdsAmount: expense.baseCurrencyTdsAmount.toString(),
      netPayable: expense.baseCurrencyNetPayable.toString(),
      actorId: req.auth!.userId,
    });

    await checkBudgetThresholdsForExpense(orgId, expense.category, expense.expenseDate);

    await createNotification({
      organizationId: orgId,
      userId: expense.createdBy,
      type: 'approval',
      category: 'approvalEvents',
      title: `Expense Approved: ${expense.expenseNumber}`,
      message: `Your expense ${expense.expenseNumber} has been approved.`,
      link: '/expenses',
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'expense_approved',
      module: 'expenses',
      recordId: expense._id.toString(),
      recordRef: expense.expenseNumber,
      req,
    });

    sendSuccess(res, expense);
  })
);

router.post(
  '/:id/reject',
  requirePermission('expenses:reject'),
  validate({ body: z.object({ reason: z.string().min(2).max(500) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');

    expense.approvalStatus = 'Rejected';
    expense.rejectionReason = req.body.reason;
    await expense.save();

    await createNotification({
      organizationId: orgId,
      userId: expense.createdBy,
      type: 'rejection',
      category: 'approvalEvents',
      title: `Expense Rejected: ${expense.expenseNumber}`,
      message: `Rejected: ${req.body.reason}`,
      link: '/expenses',
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'expense_rejected',
      module: 'expenses',
      recordId: expense._id.toString(),
      recordRef: expense.expenseNumber,
      newValues: { reason: req.body.reason },
      req,
    });

    sendSuccess(res, expense);
  })
);

router.delete(
  '/:id',
  requirePermission('expenses:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const expense = await Expense.findOne({ _id: req.params.id, organizationId: orgId });
    if (!expense) throw new NotFoundError('Expense not found');

    if (req.auth!.access.isOwnScopedOnly && expense.createdBy.toString() !== req.auth!.userId) {
      throw new ForbiddenError('You can only delete your own expenses');
    }
    if (expense.paymentStatus === 'Fully Paid') {
      throw new BadRequestError('Cannot delete a fully paid expense');
    }

    await expense.deleteOne();

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'expense_deleted',
      module: 'expenses',
      recordId: expense._id.toString(),
      recordRef: expense.expenseNumber,
      req,
    });

    sendSuccess(res, { message: 'Expense deleted' });
  })
);

export default router;
