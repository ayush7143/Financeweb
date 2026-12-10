import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Payment, Expense, Invoice, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, NotFoundError, UnauthorizedError } from '../../utils/errors';
import { addMoney, roundMoney, subMoney, toDecimal, toDecimal128 } from '../../utils/money';
import { withTransaction } from '../../config/database';
import { currencyService } from '../../services/currency.service';
import { recordAuditLog } from '../audit/audit.service';
import { postPaymentJournal } from '../accounting/accounting.service';
import { createNotification, notifyRoleMembers } from '../notifications/notification.service';
import { env } from '../../config/env';

const router = Router();

// Verified gateway webhook endpoint (HMAC-SHA256 verified, no user JWT)
router.post(
  '/webhook',
  asyncHandler(async (req: Request, res: Response) => {
    const sig = req.headers['x-webhook-signature'];
    if (!sig || typeof sig !== 'string') {
      throw new UnauthorizedError('Missing webhook signature');
    }

    const expected = crypto
      .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
      .update(JSON.stringify(req.body))
      .digest('hex');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedError('Invalid webhook signature');
    }

    const { paymentId, status, gatewayEventId, failureReason } = req.body;
    if (!paymentId || !['Completed', 'Failed', 'Reversed'].includes(status)) {
      throw new BadRequestError('Invalid webhook payload');
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) throw new NotFoundError('Payment not found');

    // Prevent replay of same gatewayEventId
    if (gatewayEventId && payment.gatewayEventId === gatewayEventId) {
      sendSuccess(res, { message: 'Event already processed', payment });
      return;
    }

    payment.status = status;
    payment.gatewayEventId = gatewayEventId;
    if (failureReason) payment.failureReason = failureReason;
    await payment.save();

    if (payment.expenseId && status === 'Failed') {
      await Expense.findByIdAndUpdate(payment.expenseId, { paymentStatus: 'Failed' });
      await notifyRoleMembers(payment.organizationId, 'finance_manager', {
        type: 'payment',
        category: 'paymentEvents',
        title: `Payment Failed: ${payment.paymentNumber}`,
        message: `Gateway reported failure for ${payment.paymentNumber}: ${failureReason || 'Unknown reason'}`,
        link: '/payments',
      });
    } else if (status === 'Completed') {
      await postPaymentJournal({
        organizationId: payment.organizationId.toString(),
        paymentId: payment._id.toString(),
        paymentNumber: payment.paymentNumber,
        paymentDirection: payment.paymentDirection,
        paymentCategory: payment.paymentCategory,
        amount: payment.baseCurrencyAmount.toString(),
        paidAt: payment.paidAt || new Date(),
        actorId: payment.createdBy.toString(),
      });
    }

    await recordAuditLog({
      organizationId: payment.organizationId,
      action: `payment_webhook_${status.toLowerCase()}`,
      module: 'payments',
      recordId: payment._id.toString(),
      recordRef: payment.paymentNumber,
      newValues: { status, gatewayEventId },
      req,
    });

    sendSuccess(res, payment);
  })
);

router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/',
  requirePermission('payments:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentCategory) filter.paymentCategory = req.query.paymentCategory;
    if (req.query.reconciled !== undefined) filter.reconciled = req.query.reconciled === 'true';

    const [items, total] = await Promise.all([
      Payment.find(filter)
        .populate('vendorId', 'companyName vendorCode')
        .populate('employeeId', 'fullName employeeCode')
        .sort({ paidAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Payment.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

const createPaymentSchema = z.object({
  paymentDirection: z.enum(['outbound', 'inbound']).default('outbound'),
  paymentCategory: z.enum([
    'vendor_payment',
    'employee_reimbursement',
    'salary_payout',
    'customer_receipt',
  ]),
  expenseId: z.string().optional().nullable(),
  invoiceId: z.string().optional().nullable(),
  vendorId: z.string().optional().nullable(),
  employeeId: z.string().optional().nullable(),
  amount: z.coerce.number().positive(),
  currency: z.string().length(3).default('INR'),
  paymentMethod: z.enum([
    'bank_transfer',
    'upi',
    'neft_rtgs',
    'card',
    'cheque',
    'cash',
    'gateway',
  ]),
  paymentReference: z.string().min(2).max(120).trim(),
  idempotencyKey: z.string().min(4).max(128).trim().optional(),
  status: z.enum(['Pending', 'Processing', 'Completed', 'Failed']).default('Completed'),
  failureReason: z.string().max(300).optional(),
  paidAt: z.coerce.date().optional(),
  notes: z.string().max(400).optional(),
});

router.post(
  '/',
  requirePermission('payments:create'),
  validate({ body: createPaymentSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const body = req.body;
    const idempotencyKey =
      (req.headers['idempotency-key'] as string | undefined)?.trim() || body.idempotencyKey;

    if (idempotencyKey) {
      const existingByKey = await Payment.findOne({ organizationId: orgId, idempotencyKey });
      if (existingByKey) {
        sendSuccess(res, existingByKey, 200, { idempotentReplay: true });
        return;
      }
    }

    // Duplicate transaction detection (same reference + amount + non-failed status)
    const duplicate = await Payment.findOne({
      organizationId: orgId,
      paymentReference: body.paymentReference,
      amount: toDecimal128(body.amount),
      status: { $in: ['Pending', 'Processing', 'Completed'] },
    });
    if (duplicate) {
      throw new ConflictError(
        `Duplicate transaction detected for reference "${body.paymentReference}" and identical amount`
      );
    }

    const fxRate = await currencyService.getExchangeRate(body.currency, 'INR');
    const baseCurrencyAmt = roundMoney(toDecimal(body.amount).times(fxRate), 2);

    const created = await withTransaction(async (session) => {
      let resolvedVendorId = body.vendorId || null;
      let resolvedEmployeeId = body.employeeId || null;

      if (body.expenseId) {
        const expense = await Expense.findOne({
          _id: body.expenseId,
          organizationId: orgId,
        }).session(session);
        if (!expense) throw new NotFoundError('Referenced expense not found');
        if (expense.approvalStatus !== 'Approved') {
          throw new BadRequestError('Expense must be Approved before payment can be processed');
        }
        resolvedVendorId = resolvedVendorId || expense.vendorId || null;
        resolvedEmployeeId = resolvedEmployeeId || expense.employeeId || null;

        if (body.status === 'Completed') {
          const newPaid = addMoney(expense.paidAmount, baseCurrencyAmt);
          const netPayable = toDecimal(expense.baseCurrencyNetPayable);
          if (newPaid.gt(netPayable.plus(0.01))) {
            throw new BadRequestError('Payment exceeds remaining expense payable amount');
          }
          expense.paidAmount = toDecimal128(newPaid);
          expense.paymentDate = body.paidAt || new Date();
          expense.transactionReference = body.paymentReference;
          expense.paymentStatus = newPaid.gte(netPayable) ? 'Fully Paid' : 'Partially Paid';
          await expense.save({ session: session || undefined });
        } else if (body.status === 'Failed') {
          expense.paymentStatus = 'Failed';
          await expense.save({ session: session || undefined });
        }
      }

      if (body.invoiceId) {
        const invoice = await Invoice.findOne({
          _id: body.invoiceId,
          organizationId: orgId,
        }).session(session);
        if (!invoice) throw new NotFoundError('Referenced invoice not found');
        resolvedVendorId = resolvedVendorId || invoice.vendorId || null;

        if (body.status === 'Completed') {
          const newPaid = addMoney(invoice.paidAmount, body.amount);
          const total = toDecimal(invoice.totalAmount);
          if (newPaid.gt(total.plus(0.01))) {
            throw new BadRequestError('Payment exceeds invoice balance due');
          }
          const balance = subMoney(total, newPaid);
          invoice.paidAmount = toDecimal128(newPaid);
          invoice.balanceDue = toDecimal128(balance.isNegative() ? 0 : balance);
          invoice.status = balance.lte(0) ? 'Paid' : 'Partially Paid';
          await invoice.save({ session: session || undefined });
        }
      }

      const year = new Date().getFullYear();
      const paymentNumber = await getNextSequence(`payment:${orgId}:${year}`, `TXN-${year}`, 4, session);

      const [payment] = await Payment.create(
        [
          {
            organizationId: orgId,
            paymentNumber,
            paymentDirection: body.paymentDirection,
            paymentCategory: body.paymentCategory,
            expenseId: body.expenseId || null,
            invoiceId: body.invoiceId || null,
            vendorId: resolvedVendorId,
            employeeId: resolvedEmployeeId,
            amount: toDecimal128(body.amount),
            currency: body.currency.toUpperCase(),
            exchangeRate: toDecimal128(fxRate, 6),
            baseCurrencyAmount: toDecimal128(baseCurrencyAmt),
            paymentMethod: body.paymentMethod,
            paymentReference: body.paymentReference,
            idempotencyKey,
            status: body.status,
            failureReason: body.failureReason,
            paidAt: body.paidAt || new Date(),
            notes: body.notes,
            createdBy: req.auth!.userId,
          },
        ],
        { session: session || undefined }
      );

      return payment;
    });

    if (created.status === 'Completed') {
      await postPaymentJournal({
        organizationId: orgId,
        paymentId: created._id.toString(),
        paymentNumber: created.paymentNumber,
        paymentDirection: created.paymentDirection,
        paymentCategory: created.paymentCategory,
        amount: created.baseCurrencyAmount.toString(),
        paidAt: created.paidAt || new Date(),
        actorId: req.auth!.userId,
      });
      await createNotification({
        organizationId: orgId,
        userId: req.auth!.userId,
        type: 'payment',
        category: 'paymentEvents',
        title: `Payment Completed: ${created.paymentNumber}`,
        message: `Payment ${created.paymentNumber} (${created.paymentReference}) completed.`,
        link: '/payments',
      });
    } else if (created.status === 'Failed') {
      await notifyRoleMembers(orgId, 'finance_manager', {
        type: 'payment',
        category: 'paymentEvents',
        title: `Payment Failed: ${created.paymentNumber}`,
        message: `Payment ${created.paymentNumber} failed: ${created.failureReason || 'Check gateway logs'}`,
        link: '/payments',
      });
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'payment_created',
      module: 'payments',
      recordId: created._id.toString(),
      recordRef: created.paymentNumber,
      newValues: {
        amount: baseCurrencyAmt.toFixed(2),
        status: created.status,
        reference: created.paymentReference,
      },
      req,
    });

    sendSuccess(res, created, 201);
  })
);

router.patch(
  '/:id/reconcile',
  requirePermission(['payments:update', 'payments:manage']),
  validate({ body: z.object({ reconciled: z.boolean() }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const payment = await Payment.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!payment) throw new NotFoundError('Payment not found');

    payment.reconciled = req.body.reconciled;
    payment.reconciledAt = req.body.reconciled ? new Date() : undefined;
    payment.reconciledBy = req.body.reconciled
      ? (req.auth!.userId as unknown as typeof payment.reconciledBy)
      : undefined;
    await payment.save();

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'payment_reconciled',
      module: 'payments',
      recordId: payment._id.toString(),
      recordRef: payment.paymentNumber,
      newValues: { reconciled: payment.reconciled },
      req,
    });

    sendSuccess(res, payment);
  })
);

router.patch(
  '/:id/retry',
  requirePermission('payments:update'),
  asyncHandler(async (req: Request, res: Response) => {
    const payment = await Payment.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!payment) throw new NotFoundError('Payment not found');
    if (payment.status !== 'Failed') {
      throw new BadRequestError('Only Failed payments can be retried');
    }

    payment.status = 'Completed';
    payment.failureReason = undefined;
    payment.paidAt = new Date();
    await payment.save();

    if (payment.expenseId) {
      const expense = await Expense.findById(payment.expenseId);
      if (expense) {
        const newPaid = addMoney(expense.paidAmount, payment.baseCurrencyAmount);
        expense.paidAmount = toDecimal128(newPaid);
        expense.paymentStatus = newPaid.gte(toDecimal(expense.baseCurrencyNetPayable))
          ? 'Fully Paid'
          : 'Partially Paid';
        await expense.save();
      }
    }

    sendSuccess(res, payment);
  })
);

export default router;
