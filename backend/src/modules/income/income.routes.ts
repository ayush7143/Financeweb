import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Income, getNextSequence } from '../../models';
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
import { NotFoundError } from '../../utils/errors';
import { roundMoney, toDecimal, toDecimal128 } from '../../utils/money';
import { currencyService } from '../../services/currency.service';
import { recordAuditLog } from '../audit/audit.service';
import { postIncomeJournal } from '../accounting/accounting.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType(['company', 'personal']),
  requireActiveSubscription
);

router.get(
  '/',
  requirePermission('income:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      Income.find(filter)
        .sort({ date: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Income.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

const incomeSchema = z.object({
  date: z.coerce.date(),
  source: z.string().min(2).max(150).trim(),
  category: z.string().min(1).max(80).trim(),
  customerName: z.string().max(150).trim().optional(),
  currency: z.string().length(3).default('INR'),
  originalAmount: z.coerce.number().positive(),
  gstAmount: z.coerce.number().min(0).default(0),
  paymentMethod: z.string().min(2).max(60).trim(),
  referenceNumber: z.string().max(100).trim().optional(),
  status: z.enum(['Received', 'Pending', 'Cancelled']).default('Received'),
  remarks: z.string().max(500).trim().optional(),
});

router.post(
  '/',
  requirePermission('income:create'),
  validate({ body: incomeSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const body = req.body;
    const fxRate = await currencyService.getExchangeRate(body.currency, 'INR');
    const total = roundMoney(toDecimal(body.originalAmount).plus(body.gstAmount), 2);
    const baseAmt = roundMoney(total.times(fxRate), 2);
    const year = new Date(body.date).getFullYear();
    const incomeNumber = await getNextSequence(`income:${orgId}:${year}`, `INC-${year}`, 4);

    const income = await Income.create({
      ...body,
      organizationId: orgId,
      incomeNumber,
      currency: body.currency.toUpperCase(),
      exchangeRate: toDecimal128(fxRate, 6),
      originalAmount: toDecimal128(body.originalAmount),
      gstAmount: toDecimal128(body.gstAmount),
      totalAmount: toDecimal128(total),
      baseCurrencyAmount: toDecimal128(baseAmt),
      createdBy: req.auth!.userId,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'income_created',
      module: 'income',
      recordId: income._id.toString(),
      recordRef: income.incomeNumber,
      newValues: { source: income.source, baseCurrencyAmount: baseAmt.toFixed(2) },
      req,
    });

    if (income.status === 'Received' && req.auth!.workspaceType !== 'personal') {
      await postIncomeJournal({
        organizationId: orgId,
        incomeId: income._id.toString(),
        incomeNumber: income.incomeNumber,
        date: income.date,
        baseAmount: roundMoney(toDecimal(body.originalAmount).times(fxRate), 2).toFixed(2),
        gstAmount: roundMoney(toDecimal(body.gstAmount).times(fxRate), 2).toFixed(2),
        totalAmount: baseAmt.toFixed(2),
        actorId: req.auth!.userId,
      });
    }

    sendSuccess(res, income, 201);
  })
);

router.put(
  '/:id',
  requirePermission('income:update'),
  validate({ body: incomeSchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const income = await Income.findOne({ _id: req.params.id, organizationId: orgId });
    if (!income) throw new NotFoundError('Income record not found');

    const body = req.body;
    if (body.date !== undefined) income.date = body.date;
    if (body.source !== undefined) income.source = body.source;
    if (body.category !== undefined) income.category = body.category;
    if (body.customerName !== undefined) income.customerName = body.customerName;
    if (body.paymentMethod !== undefined) income.paymentMethod = body.paymentMethod;
    if (body.referenceNumber !== undefined) income.referenceNumber = body.referenceNumber;
    if (body.status !== undefined) income.status = body.status;
    if (body.remarks !== undefined) income.remarks = body.remarks;

    if (body.originalAmount !== undefined || body.gstAmount !== undefined || body.currency !== undefined) {
      const currency = (body.currency || income.currency).toUpperCase();
      const fxRate = await currencyService.getExchangeRate(currency, 'INR');
      const orig = body.originalAmount ?? income.originalAmount.toString();
      const gst = body.gstAmount ?? income.gstAmount.toString();
      const total = roundMoney(toDecimal(orig).plus(gst), 2);
      const baseAmt = roundMoney(total.times(fxRate), 2);
      income.currency = currency;
      income.exchangeRate = toDecimal128(fxRate, 6);
      income.originalAmount = toDecimal128(orig);
      income.gstAmount = toDecimal128(gst);
      income.totalAmount = toDecimal128(total);
      income.baseCurrencyAmount = toDecimal128(baseAmt);
    }

    await income.save();
    sendSuccess(res, income);
  })
);

router.delete(
  '/:id',
  requirePermission('income:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const deleted = await Income.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!deleted) throw new NotFoundError('Income record not found');
    sendSuccess(res, { message: 'Income record deleted' });
  })
);

export default router;
