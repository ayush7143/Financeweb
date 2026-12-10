import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Expense, Invoice } from '../../models';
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
import { calculateGstAndTds, addMoney, toDecimal } from '../../utils/money';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

const calcSchema = z.object({
  amount: z.coerce.number().min(0),
  gstRatePercent: z.coerce.number().min(0).max(100).default(18),
  tdsRatePercent: z.coerce.number().min(0).max(100).default(0),
  supplyType: z.enum(['intra_state', 'inter_state', 'exempt', 'zero_rated']).default('intra_state'),
  isTaxInclusive: z.boolean().default(false),
  exchangeRate: z.coerce.number().positive().default(1),
});

router.post(
  '/calculate',
  requirePermission(['tax:read', 'expenses:create', 'invoices:create']),
  validate({ body: calcSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = calculateGstAndTds(req.body);
    sendSuccess(res, result);
  })
);

router.get(
  '/summary',
  requirePermission(['tax:read', 'reports:read']),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const year = Number(req.query.year) || new Date().getFullYear();
    const startDate = req.query.startDate
      ? new Date(String(req.query.startDate))
      : new Date(year, 0, 1);
    const endDate = req.query.endDate
      ? new Date(String(req.query.endDate))
      : new Date(year, 11, 31, 23, 59, 59, 999);
    if (req.query.endDate) {
      endDate.setHours(23, 59, 59, 999);
    }

    const [expenses, invoices] = await Promise.all([
      Expense.find({
        organizationId: orgId,
        expenseDate: { $gte: startDate, $lte: endDate },
        approvalStatus: { $ne: 'Rejected' },
      }),
      Invoice.find({
        organizationId: orgId,
        issueDate: { $gte: startDate, $lte: endDate },
        status: { $ne: 'Cancelled' },
      }),
    ]);

    const inputCgst = addMoney(...expenses.map((e) => e.cgstAmount));
    const inputSgst = addMoney(...expenses.map((e) => e.sgstAmount));
    const inputIgst = addMoney(...expenses.map((e) => e.igstAmount));
    const inputTotalGst = addMoney(...expenses.map((e) => e.totalTaxAmount));
    const tdsPayable = addMoney(...expenses.map((e) => e.tdsAmount));

    const taxableExpenseTotal = addMoney(
      ...expenses.filter((e) => e.isTaxable).map((e) => e.baseCurrencyBaseAmount)
    );
    const nonTaxableExpenseTotal = addMoney(
      ...expenses.filter((e) => !e.isTaxable).map((e) => e.baseCurrencyBaseAmount)
    );

    const customerInvoices = invoices.filter((i) => i.invoiceType === 'customer');
    const outputCgst = addMoney(...customerInvoices.map((i) => i.cgstAmount));
    const outputSgst = addMoney(...customerInvoices.map((i) => i.sgstAmount));
    const outputIgst = addMoney(...customerInvoices.map((i) => i.igstAmount));
    const outputTotalGst = addMoney(...customerInvoices.map((i) => i.totalTaxAmount));
    const netGstLiability = outputTotalGst.minus(inputTotalGst);

    sendSuccess(res, {
      period: { startDate, endDate },
      inputTaxCredit: {
        cgst: Number(inputCgst.toFixed(2)),
        sgst: Number(inputSgst.toFixed(2)),
        igst: Number(inputIgst.toFixed(2)),
        total: Number(inputTotalGst.toFixed(2)),
      },
      outputTax: {
        cgst: Number(outputCgst.toFixed(2)),
        sgst: Number(outputSgst.toFixed(2)),
        igst: Number(outputIgst.toFixed(2)),
        total: Number(outputTotalGst.toFixed(2)),
      },
      netGstPayable: Number(
        (netGstLiability.isNegative() ? toDecimal(0) : netGstLiability).toFixed(2)
      ),
      tdsDeductedTotal: Number(tdsPayable.toFixed(2)),
      taxableExpenses: Number(taxableExpenseTotal.toFixed(2)),
      nonTaxableExpenses: Number(nonTaxableExpenseTotal.toFixed(2)),
      expenseCount: expenses.length,
    });
  })
);

export default router;
