import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Budget, Expense } from '../../models';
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
import { NotFoundError } from '../../utils/errors';
import { addMoney, toDecimal, toDecimal128 } from '../../utils/money';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType(['company', 'personal']),
  requireActiveSubscription
);

router.get(
  '/',
  requirePermission('budgets:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const fiscalYear = Number(req.query.fiscalYear) || new Date().getFullYear();

    const budgets = await Budget.find({ organizationId: orgId, fiscalYear }).sort({ category: 1 });

    // Compute actual spending per budget period & category
    const expenses = await Expense.find({
      organizationId: orgId,
      approvalStatus: { $ne: 'Rejected' },
      expenseDate: {
        $gte: new Date(fiscalYear, 0, 1),
        $lte: new Date(fiscalYear, 11, 31, 23, 59, 59),
      },
    }).select('category department expenseDate baseCurrencyNetPayable');

    const enriched = budgets.map((b) => {
      const matching = expenses.filter((e) => {
        if (e.category.toLowerCase() !== b.category.toLowerCase()) return false;
        if (b.department && e.department !== b.department) return false;
        const d = new Date(e.expenseDate);
        if (b.periodType === 'monthly' && b.month && d.getMonth() + 1 !== b.month) return false;
        if (b.periodType === 'quarterly' && b.quarter) {
          const q = Math.floor(d.getMonth() / 3) + 1;
          if (q !== b.quarter) return false;
        }
        return true;
      });

      const actual = addMoney(...matching.map((m) => m.baseCurrencyNetPayable));
      const allocated = toDecimal(b.allocatedAmount);
      const variance = allocated.minus(actual);
      const utilizationPercent = allocated.gt(0)
        ? Number(actual.div(allocated).times(100).toFixed(2))
        : 0;

      return {
        ...b.toJSON(),
        actualAmount: Number(actual.toFixed(2)),
        variance: Number(variance.toFixed(2)),
        utilizationPercent,
        isOverBudget: actual.gt(allocated),
        isNearThreshold: utilizationPercent >= b.alertThresholdPercent,
      };
    });

    sendSuccess(res, enriched);
  })
);

const budgetSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  fiscalYear: z.coerce.number().int().min(2000).max(2100),
  periodType: z.enum(['monthly', 'quarterly', 'yearly']),
  month: z.coerce.number().int().min(1).max(12).optional(),
  quarter: z.coerce.number().int().min(1).max(4).optional(),
  category: z.string().min(1).max(80).trim(),
  department: z.string().max(80).trim().optional(),
  allocatedAmount: z.coerce.number().positive(),
  alertThresholdPercent: z.coerce.number().int().min(1).max(100).default(80),
  notes: z.string().max(400).optional(),
});

router.post(
  '/',
  requirePermission('budgets:create'),
  validate({ body: budgetSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const budget = await Budget.create({
      ...req.body,
      organizationId: req.auth!.organizationId,
      allocatedAmount: toDecimal128(req.body.allocatedAmount),
      createdBy: req.auth!.userId,
    });
    sendSuccess(res, budget, 201);
  })
);

router.put(
  '/:id',
  requirePermission('budgets:update'),
  validate({ body: budgetSchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const budget = await Budget.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!budget) throw new NotFoundError('Budget not found');

    const { allocatedAmount, ...rest } = req.body;
    Object.assign(budget, rest);
    if (allocatedAmount !== undefined) {
      budget.allocatedAmount = toDecimal128(allocatedAmount);
    }
    await budget.save();
    sendSuccess(res, budget);
  })
);

router.delete(
  '/:id',
  requirePermission('budgets:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const deleted = await Budget.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!deleted) throw new NotFoundError('Budget not found');
    sendSuccess(res, { message: 'Budget deleted' });
  })
);

export default router;
