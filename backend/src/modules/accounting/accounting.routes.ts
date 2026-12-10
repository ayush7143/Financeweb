import { Router, Request, Response } from 'express';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { Account, JournalEntry } from '../../models';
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
import { toDecimal } from '../../utils/money';
import {
  ensureChartOfAccounts,
  postJournalEntry,
  reverseJournalEntry,
} from './accounting.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/accounts',
  requirePermission('accounting:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    await ensureChartOfAccounts(orgId);
    const accounts = await Account.find({ organizationId: orgId }).sort({ code: 1 });
    sendSuccess(res, accounts);
  })
);

router.post(
  '/accounts',
  requirePermission('accounting:manage'),
  validate({
    body: z.object({
      code: z.string().min(2).max(20).trim(),
      name: z.string().min(2).max(120).trim(),
      type: z.enum(['Asset', 'Liability', 'Equity', 'Income', 'Expense']),
      subType: z.string().max(80).trim().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const account = await Account.create({
      ...req.body,
      organizationId: req.auth!.organizationId,
      isSystem: false,
      isActive: true,
    });
    sendSuccess(res, account, 201);
  })
);

router.get(
  '/journals',
  requirePermission('accounting:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (req.query.sourceType) filter.sourceType = req.query.sourceType;
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      JournalEntry.find(filter)
        .populate('createdBy', 'name email')
        .sort({ entryDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      JournalEntry.countDocuments(filter),
    ]);

    sendPaginated(res, items, { page, limit, total, totalPages: Math.ceil(total / limit) });
  })
);

router.post(
  '/journals',
  requirePermission('accounting:create'),
  validate({
    body: z.object({
      entryDate: z.coerce.date(),
      description: z.string().min(2).max(300).trim(),
      lines: z
        .array(
          z.object({
            accountCode: z.string().optional(),
            accountId: z.string().optional(),
            debit: z.coerce.number().min(0).default(0),
            credit: z.coerce.number().min(0).default(0),
            memo: z.string().max(200).optional(),
          })
        )
        .min(2),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const entry = await postJournalEntry({
      organizationId: req.auth!.organizationId!,
      entryDate: req.body.entryDate,
      description: req.body.description,
      sourceType: 'manual',
      lines: req.body.lines,
      createdBy: req.auth!.userId,
    });
    sendSuccess(res, entry, 201);
  })
);

router.post(
  '/journals/:id/reverse',
  requirePermission(['accounting:manage', 'accounting:create']),
  validate({ body: z.object({ reason: z.string().min(3).max(300).trim() }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await reverseJournalEntry({
      organizationId: req.auth!.organizationId!,
      journalId: String(req.params.id),
      reason: req.body.reason,
      actorId: req.auth!.userId,
    });
    sendSuccess(res, result, 201);
  })
);

router.get(
  '/ledger',
  requirePermission('accounting:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const accountCode = req.query.accountCode ? String(req.query.accountCode) : undefined;
    const journals = await JournalEntry.find({ organizationId: orgId })
      .sort({ entryDate: 1, createdAt: 1 })
      .lean();

    const rows: Array<Record<string, unknown>> = [];
    for (const j of journals) {
      for (const l of j.lines) {
        if (accountCode && l.accountCode !== accountCode) continue;
        rows.push({
          journalId: j._id,
          journalNumber: j.journalNumber,
          entryDate: j.entryDate,
          description: j.description,
          sourceType: j.sourceType,
          status: j.status,
          accountCode: l.accountCode,
          accountName: l.accountName,
          accountType: l.accountType,
          debit: Number(toDecimal(l.debit).toFixed(2)),
          credit: Number(toDecimal(l.credit).toFixed(2)),
          memo: l.memo,
        });
      }
    }

    sendSuccess(res, rows);
  })
);

router.get(
  '/trial-balance',
  requirePermission('accounting:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const coa = await ensureChartOfAccounts(orgId);
    const asOf = req.query.asOf ? new Date(String(req.query.asOf)) : new Date();

    const journals = await JournalEntry.find({
      organizationId: orgId,
      entryDate: { $lte: asOf },
    }).lean();

    const balances = new Map<
      string,
      {
        accountCode: string;
        accountName: string;
        accountType: string;
        debitTotal: Decimal;
        creditTotal: Decimal;
      }
    >();

    for (const acc of coa.values()) {
      balances.set(acc.code, {
        accountCode: acc.code,
        accountName: acc.name,
        accountType: acc.type,
        debitTotal: new Decimal(0),
        creditTotal: new Decimal(0),
      });
    }

    for (const j of journals) {
      for (const l of j.lines) {
        const entry = balances.get(l.accountCode) || {
          accountCode: l.accountCode,
          accountName: l.accountName,
          accountType: l.accountType,
          debitTotal: new Decimal(0),
          creditTotal: new Decimal(0),
        };
        entry.debitTotal = entry.debitTotal.plus(toDecimal(l.debit));
        entry.creditTotal = entry.creditTotal.plus(toDecimal(l.credit));
        balances.set(l.accountCode, entry);
      }
    }

    let grandDebit = new Decimal(0);
    let grandCredit = new Decimal(0);

    const accounts = Array.from(balances.values())
      .map((b) => {
        grandDebit = grandDebit.plus(b.debitTotal);
        grandCredit = grandCredit.plus(b.creditTotal);
        const net = b.debitTotal.minus(b.creditTotal);
        return {
          accountCode: b.accountCode,
          accountName: b.accountName,
          accountType: b.accountType,
          totalDebit: Number(b.debitTotal.toFixed(2)),
          totalCredit: Number(b.creditTotal.toFixed(2)),
          netBalance: Number(net.toFixed(2)),
        };
      })
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode));

    sendSuccess(res, {
      asOf,
      accounts,
      totals: {
        totalDebit: Number(grandDebit.toFixed(2)),
        totalCredit: Number(grandCredit.toFixed(2)),
        isBalanced: grandDebit.toDecimalPlaces(2).equals(grandCredit.toDecimalPlaces(2)),
      },
    });
  })
);

router.get(
  '/balance-sheet',
  requirePermission('accounting:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const asOf = req.query.asOf ? new Date(String(req.query.asOf)) : new Date();
    const journals = await JournalEntry.find({
      organizationId: orgId,
      entryDate: { $lte: asOf },
    }).lean();

    const acctSums = new Map<string, { code: string; name: string; type: string; debit: Decimal; credit: Decimal }>();

    for (const j of journals) {
      for (const l of j.lines) {
        const cur = acctSums.get(l.accountCode) || {
          code: l.accountCode,
          name: l.accountName,
          type: l.accountType,
          debit: new Decimal(0),
          credit: new Decimal(0),
        };
        cur.debit = cur.debit.plus(toDecimal(l.debit));
        cur.credit = cur.credit.plus(toDecimal(l.credit));
        acctSums.set(l.accountCode, cur);
      }
    }

    const assets: Array<{ code: string; name: string; balance: number }> = [];
    const liabilities: Array<{ code: string; name: string; balance: number }> = [];
    const equity: Array<{ code: string; name: string; balance: number }> = [];

    let totalAssets = new Decimal(0);
    let totalLiabilities = new Decimal(0);
    let totalEquity = new Decimal(0);
    let totalIncome = new Decimal(0);
    let totalExpense = new Decimal(0);

    for (const a of acctSums.values()) {
      if (a.type === 'Asset') {
        const bal = a.debit.minus(a.credit);
        totalAssets = totalAssets.plus(bal);
        assets.push({ code: a.code, name: a.name, balance: Number(bal.toFixed(2)) });
      } else if (a.type === 'Liability') {
        const bal = a.credit.minus(a.debit);
        totalLiabilities = totalLiabilities.plus(bal);
        liabilities.push({ code: a.code, name: a.name, balance: Number(bal.toFixed(2)) });
      } else if (a.type === 'Equity') {
        const bal = a.credit.minus(a.debit);
        totalEquity = totalEquity.plus(bal);
        equity.push({ code: a.code, name: a.name, balance: Number(bal.toFixed(2)) });
      } else if (a.type === 'Income') {
        totalIncome = totalIncome.plus(a.credit.minus(a.debit));
      } else if (a.type === 'Expense') {
        totalExpense = totalExpense.plus(a.debit.minus(a.credit));
      }
    }

    const currentYearNetEarnings = totalIncome.minus(totalExpense);
    const totalEquityWithEarnings = totalEquity.plus(currentYearNetEarnings);
    const liabilitiesAndEquity = totalLiabilities.plus(totalEquityWithEarnings);

    sendSuccess(res, {
      asOf,
      assets,
      liabilities,
      equity: [
        ...equity,
        { code: '3999', name: 'Current Period Net Earnings', balance: Number(currentYearNetEarnings.toFixed(2)) },
      ],
      totals: {
        totalAssets: Number(totalAssets.toFixed(2)),
        totalLiabilities: Number(totalLiabilities.toFixed(2)),
        totalEquity: Number(totalEquityWithEarnings.toFixed(2)),
        totalLiabilitiesAndEquity: Number(liabilitiesAndEquity.toFixed(2)),
        isBalanced: totalAssets.toDecimalPlaces(2).equals(liabilitiesAndEquity.toDecimalPlaces(2)),
      },
    });
  })
);

export default router;
