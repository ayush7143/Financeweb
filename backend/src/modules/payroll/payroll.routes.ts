import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  Employee,
  PayrollRun,
  SalaryRecord,
  Expense,
  Payment,
  getNextSequence,
} from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { BadRequestError, NotFoundError, ConflictError } from '../../utils/errors';
import { addMoney, subMoney, toDecimal, toDecimal128 } from '../../utils/money';
import { withTransaction } from '../../config/database';
import { initiateApprovalRequest } from '../approvals/approval.service';
import { recordAuditLog } from '../audit/audit.service';
import { postExpenseApprovalJournal, postPaymentJournal } from '../accounting/accounting.service';
import { notifyRoleMembers } from '../notifications/notification.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/runs',
  requirePermission('payroll:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    if (req.auth!.access.isOwnScopedOnly) {
      const emp = await Employee.findOne({ organizationId: orgId, userId: req.auth!.userId });
      if (!emp) {
        sendSuccess(res, []);
        return;
      }
      const ownRecords = await SalaryRecord.find({
        organizationId: orgId,
        employeeId: emp._id,
      }).sort({ year: -1, month: -1 });
      sendSuccess(res, ownRecords);
      return;
    }

    const runs = await PayrollRun.find({ organizationId: orgId })
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ year: -1, month: -1, createdAt: -1 });
    sendSuccess(res, runs);
  })
);

router.get(
  '/my-payslips',
  requirePermission('payroll:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const emp = await Employee.findOne({ organizationId: orgId, userId: req.auth!.userId });
    if (!emp) {
      sendSuccess(res, []);
      return;
    }
    const records = await SalaryRecord.find({
      organizationId: orgId,
      employeeId: emp._id,
    }).sort({ year: -1, month: -1 });
    sendSuccess(res, records);
  })
);

router.get(
  '/runs/:id',
  requirePermission('payroll:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: orgId });
    if (!run) throw new NotFoundError('Payroll run not found');

    const records = await SalaryRecord.find({ payrollRunId: run._id, organizationId: orgId }).sort({
      employeeName: 1,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'sensitive_payroll_viewed',
      module: 'payroll',
      recordId: run._id.toString(),
      recordRef: run.runNumber,
      req,
    });

    sendSuccess(res, { run, records });
  })
);

const createPayrollSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  notes: z.string().max(500).optional(),
  submitForApproval: z.boolean().default(true),
  items: z
    .array(
      z.object({
        employeeId: z.string(),
        bonuses: z.coerce.number().min(0).default(0),
        otherDeductions: z.coerce.number().min(0).optional(),
        remarks: z.string().optional(),
      })
    )
    .optional(),
});

router.post(
  '/runs',
  requirePermission('payroll:create'),
  validate({ body: createPayrollSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const { month, year, notes, submitForApproval, items } = req.body;

    const activeEmployees = await Employee.find({ organizationId: orgId, status: 'active' });
    if (activeEmployees.length === 0) {
      throw new BadRequestError('No active employees found in this organization');
    }

    const overrideMap = new Map<
      string,
      { bonuses?: number; otherDeductions?: number; remarks?: string }
    >();
    for (const item of items || []) {
      overrideMap.set(item.employeeId, item);
    }

    const runNumber = await getNextSequence(
      `payroll:${orgId}:${year}`,
      `PAY-${year}-${String(month).padStart(2, '0')}`,
      3
    );

    let totalGross = toDecimal(0);
    let totalBonuses = toDecimal(0);
    let totalDeductions = toDecimal(0);
    let totalNetPayable = toDecimal(0);

    const salaryDocs: Array<Record<string, unknown>> = [];

    for (const emp of activeEmployees) {
      const ov = overrideMap.get(emp._id.toString());
      const basic = toDecimal(emp.salaryStructure.basicSalary);
      const hra = toDecimal(emp.salaryStructure.hra);
      const allowances = toDecimal(emp.salaryStructure.allowances);
      const bonuses = toDecimal(ov?.bonuses ?? 0);
      const gross = addMoney(basic, hra, allowances, bonuses);

      const pf = toDecimal(emp.salaryStructure.pfDeduction);
      const tax = toDecimal(emp.salaryStructure.taxDeduction);
      const otherDed = toDecimal(ov?.otherDeductions ?? emp.salaryStructure.otherDeductions);
      const deductions = addMoney(pf, tax, otherDed);
      const rawNet = subMoney(gross, deductions);
      const netPayable = rawNet.isNegative() ? toDecimal(0) : rawNet;

      totalGross = addMoney(totalGross, gross);
      totalBonuses = addMoney(totalBonuses, bonuses);
      totalDeductions = addMoney(totalDeductions, deductions);
      totalNetPayable = addMoney(totalNetPayable, netPayable);

      salaryDocs.push({
        organizationId: orgId,
        employeeId: emp._id,
        employeeName: emp.fullName,
        department: emp.department,
        month,
        year,
        basicSalary: toDecimal128(basic),
        hra: toDecimal128(hra),
        allowances: toDecimal128(allowances),
        bonuses: toDecimal128(bonuses),
        grossSalary: toDecimal128(gross),
        pfDeduction: toDecimal128(pf),
        taxDeduction: toDecimal128(tax),
        otherDeductions: toDecimal128(otherDed),
        totalDeductions: toDecimal128(deductions),
        netPayable: toDecimal128(netPayable),
        currency: emp.salaryStructure.currency || 'INR',
        paymentStatus: 'Pending',
        remarks: ov?.remarks,
        createdBy: req.auth!.userId,
      });
    }

    const run = await PayrollRun.create({
      organizationId: orgId,
      runNumber,
      month,
      year,
      status: submitForApproval ? 'Pending Approval' : 'Draft',
      totalGross: toDecimal128(totalGross),
      totalBonuses: toDecimal128(totalBonuses),
      totalDeductions: toDecimal128(totalDeductions),
      totalNetPayable: toDecimal128(totalNetPayable),
      employeeCount: salaryDocs.length,
      notes,
      createdBy: req.auth!.userId,
    });

    const records = await SalaryRecord.insertMany(
      salaryDocs.map((d) => ({ ...d, payrollRunId: run._id }))
    );

    if (submitForApproval) {
      await initiateApprovalRequest({
        organizationId: orgId,
        entityType: 'payroll',
        entityId: run._id.toString(),
        entityNumber: run.runNumber,
        amount: totalNetPayable.toFixed(2),
        requestedBy: req.auth!.userId,
        actorName: req.auth!.name,
      });
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'payroll_run_created',
      module: 'payroll',
      recordId: run._id.toString(),
      recordRef: run.runNumber,
      newValues: { employeeCount: run.employeeCount, totalNetPayable: totalNetPayable.toFixed(2) },
      req,
    });

    sendSuccess(res, { run, records }, 201);
  })
);

router.post(
  '/runs/:id/approve',
  requirePermission(['payroll:approve', 'approvals:approve']),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: orgId });
    if (!run) throw new NotFoundError('Payroll run not found');
    if (run.status === 'Paid' || run.status === 'Cancelled') {
      throw new BadRequestError(`Cannot approve payroll run in status ${run.status}`);
    }

    run.status = 'Approved';
    run.approvedBy = req.auth!.userId as unknown as typeof run.approvedBy;
    run.approvedAt = new Date();
    await run.save();

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'payroll_approved',
      module: 'payroll',
      recordId: run._id.toString(),
      recordRef: run.runNumber,
      req,
    });

    sendSuccess(res, run);
  })
);

router.post(
  '/runs/:id/disburse',
  requirePermission(['payroll:manage', 'payments:create']),
  validate({
    body: z.object({
      paymentMethod: z
        .enum(['bank_transfer', 'neft_rtgs', 'upi', 'cheque', 'cash', 'gateway'])
        .default('bank_transfer'),
      paymentReference: z.string().min(2).max(120).optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const run = await PayrollRun.findOne({ _id: req.params.id, organizationId: orgId });
    if (!run) throw new NotFoundError('Payroll run not found');
    if (run.status === 'Paid') {
      throw new ConflictError('Payroll run has already been disbursed');
    }
    if (run.status !== 'Approved') {
      throw new BadRequestError('Payroll run must be Approved before disbursement');
    }

    const result = await withTransaction(async (session) => {
      const expenseNumber = await getNextSequence(`expense:${orgId}`, 'EXP', 5, session);
      const paymentNumber = await getNextSequence(`payment:${orgId}`, 'TXN', 5, session);
      const paymentRef = req.body.paymentReference || `PAYOUT-${run.runNumber}`;

      const [expense] = await Expense.create(
        [
          {
            organizationId: orgId,
            expenseNumber,
            expenseType: 'salary',
            category: 'Payroll & Salaries',
            expenseDate: new Date(),
            description: `Payroll disbursement for ${run.month}/${run.year} (${run.runNumber})`,
            payrollRunId: run._id,
            supplyType: 'exempt',
            isTaxInclusive: false,
            isTaxable: false,
            currency: 'INR',
            exchangeRate: toDecimal128(1, 6),
            baseAmount: run.totalNetPayable,
            grossAmount: run.totalNetPayable,
            netPayableAmount: run.totalNetPayable,
            baseCurrencyBaseAmount: run.totalNetPayable,
            baseCurrencyGrossAmount: run.totalNetPayable,
            baseCurrencyNetPayable: run.totalNetPayable,
            approvalStatus: 'Approved',
            paymentStatus: 'Fully Paid',
            paidAmount: run.totalNetPayable,
            paymentDate: new Date(),
            transactionReference: paymentRef,
            createdBy: req.auth!.userId,
            approvedBy: req.auth!.userId,
            approvedAt: new Date(),
          },
        ],
        { session: session || undefined }
      );

      const [payment] = await Payment.create(
        [
          {
            organizationId: orgId,
            paymentNumber,
            paymentDirection: 'outbound',
            paymentCategory: 'salary_payout',
            expenseId: expense._id,
            payrollRunId: run._id,
            amount: run.totalNetPayable,
            currency: 'INR',
            exchangeRate: toDecimal128(1, 6),
            baseCurrencyAmount: run.totalNetPayable,
            paymentMethod: req.body.paymentMethod,
            paymentReference: paymentRef,
            idempotencyKey: `payroll-disburse-${run._id.toString()}`,
            status: 'Completed',
            paidAt: new Date(),
            createdBy: req.auth!.userId,
          },
        ],
        { session: session || undefined }
      );

      run.status = 'Paid';
      run.paidAt = new Date();
      await run.save({ session: session || undefined });

      await SalaryRecord.updateMany(
        { payrollRunId: run._id, organizationId: orgId },
        {
          $set: {
            paymentStatus: 'Paid',
            paymentDate: new Date(),
            paymentReference: paymentRef,
          },
        },
        { session: session || undefined }
      );

      return { run, expense, payment };
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'payroll_disbursed',
      module: 'payroll',
      recordId: run._id.toString(),
      recordRef: run.runNumber,
      req,
    });

    await postExpenseApprovalJournal({
      organizationId: orgId,
      expenseId: result.expense._id.toString(),
      expenseNumber: result.expense.expenseNumber,
      expenseType: 'salary',
      expenseDate: result.expense.expenseDate,
      baseAmount: result.expense.baseCurrencyNetPayable.toString(),
      taxAmount: '0.00',
      tdsAmount: '0.00',
      netPayable: result.expense.baseCurrencyNetPayable.toString(),
      actorId: req.auth!.userId,
    });

    await postPaymentJournal({
      organizationId: orgId,
      paymentId: result.payment._id.toString(),
      paymentNumber: result.payment.paymentNumber,
      paymentDirection: 'outbound',
      paymentCategory: 'salary_payout',
      amount: result.payment.baseCurrencyAmount.toString(),
      paidAt: result.payment.paidAt || new Date(),
      actorId: req.auth!.userId,
    });

    await notifyRoleMembers(orgId, 'hr_payroll_manager', {
      type: 'payment',
      category: 'payrollEvents',
      title: `Payroll Disbursed: ${run.runNumber}`,
      message: `Payroll ${run.runNumber} (${run.employeeCount} employees) has been disbursed.`,
      link: '/payroll',
    });

    sendSuccess(res, result);
  })
);

export default router;
