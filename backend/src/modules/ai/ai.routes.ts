import { Router, Request, Response } from 'express';
import { OpenAI } from 'openai';
import * as ss from 'simple-statistics';
import { z } from 'zod';
import { env } from '../../config/env';
import { Expense, Income } from '../../models';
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
import { addMoney, subMoney } from '../../utils/money';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType(['company', 'personal']),
  requireActiveSubscription
);

const openai = env.OPENAI_API_KEY ? new OpenAI({ apiKey: env.OPENAI_API_KEY }) : null;

router.get(
  '/forecast',
  requirePermission('reports:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const horizon = Math.min(12, Math.max(1, Number(req.query.months) || 3));

    const expenses = await Expense.find({
      organizationId: orgId,
      approvalStatus: { $ne: 'Rejected' },
    }).sort({ expenseDate: 1 });

    const monthlyMap = new Map<string, number>();
    for (const e of expenses) {
      const d = new Date(e.expenseDate);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const current = monthlyMap.get(key) || 0;
      monthlyMap.set(key, Number(addMoney(current, e.baseCurrencyNetPayable).toFixed(2)));
    }

    const historical = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    const points: Array<[number, number]> = historical.map((h, i) => [i, h.amount]);
    const now = new Date();
    const forecast: Array<{ month: string; predictedAmount: number }> = [];

    if (points.length >= 2) {
      const reg = ss.linearRegression(points);
      const line = ss.linearRegressionLine(reg);
      for (let i = 1; i <= horizon; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const pred = Math.max(0, Number(line(points.length - 1 + i).toFixed(2)));
        forecast.push({ month: key, predictedAmount: pred });
      }
    } else {
      const avg = points.length === 1 ? points[0][1] : 0;
      for (let i = 1; i <= horizon; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        forecast.push({ month: key, predictedAmount: avg });
      }
    }

    sendSuccess(res, {
      historical,
      forecast,
      methodology: points.length >= 2 ? 'linear_regression' : 'baseline_average',
    });
  })
);

router.post(
  '/ask',
  requirePermission('dashboard:read'),
  validate({ body: z.object({ message: z.string().min(1).max(1000) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const [expenses, incomes] = await Promise.all([
      Expense.find({ organizationId: orgId, approvalStatus: { $ne: 'Rejected' } })
        .sort({ expenseDate: -1 })
        .limit(50),
      Income.find({ organizationId: orgId, status: 'Received' }).sort({ date: -1 }).limit(50),
    ]);

    const totalExpenses = addMoney(...expenses.map((e) => e.baseCurrencyNetPayable));
    const totalIncome = addMoney(...incomes.map((i) => i.baseCurrencyAmount));
    const netProfit = subMoney(totalIncome, totalExpenses);

    if (!openai) {
      sendSuccess(res, {
        answer: `Financial Snapshot: Total Income is ₹${totalIncome.toFixed(2)}, Total Expenses are ₹${totalExpenses.toFixed(2)}, and Net P&L is ₹${netProfit.toFixed(2)}. (Configure OPENAI_API_KEY on the backend for conversational AI analysis.)`,
      });
      return;
    }

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are a concise corporate finance analyst. Active organization totals: Income ₹${totalIncome.toFixed(2)}, Expenses ₹${totalExpenses.toFixed(2)}, Net P&L ₹${netProfit.toFixed(2)}.`,
        },
        { role: 'user', content: req.body.message },
      ],
      max_tokens: 400,
    });

    sendSuccess(res, { answer: completion.choices[0]?.message?.content || 'No response.' });
  })
);

export default router;
