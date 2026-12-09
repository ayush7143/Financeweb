import mongoose, { ClientSession } from 'mongoose';
import Decimal from 'decimal.js';
import { Account, AccountType, IAccount, JournalEntry, getNextSequence } from '../../models';
import { addMoney, toDecimal, toDecimal128 } from '../../utils/money';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { withTransaction } from '../../config/database';
import { recordAuditLog } from '../audit/audit.service';

export const SYSTEM_ACCOUNTS: Array<{
  code: string;
  name: string;
  type: AccountType;
  subType: string;
}> = [
  { code: '1010', name: 'Cash & Bank', type: 'Asset', subType: 'Current Asset' },
  { code: '1100', name: 'Accounts Receivable', type: 'Asset', subType: 'Current Asset' },
  { code: '1200', name: 'Input GST Credit', type: 'Asset', subType: 'Tax Asset' },
  { code: '2010', name: 'Accounts Payable', type: 'Liability', subType: 'Current Liability' },
  { code: '2100', name: 'Output GST Payable', type: 'Liability', subType: 'Tax Liability' },
  { code: '2200', name: 'TDS Payable', type: 'Liability', subType: 'Tax Liability' },
  { code: '2300', name: 'Salaries Payable', type: 'Liability', subType: 'Payroll Liability' },
  { code: '3000', name: 'Retained Earnings & Capital', type: 'Equity', subType: 'Equity' },
  { code: '4000', name: 'Operating Revenue', type: 'Income', subType: 'Revenue' },
  { code: '5000', name: 'Vendor & Operating Expenses', type: 'Expense', subType: 'Operating Expense' },
  { code: '5100', name: 'Employee Reimbursements', type: 'Expense', subType: 'Operating Expense' },
  { code: '5200', name: 'Payroll & Salary Expense', type: 'Expense', subType: 'Payroll Expense' },
];

export async function ensureChartOfAccounts(
  organizationId: string | mongoose.Types.ObjectId,
  session: ClientSession | null = null
): Promise<Map<string, IAccount>> {
  const existing = await Account.find({ organizationId }).session(session);
  if (existing.length === 0) {
    await Account.insertMany(
      SYSTEM_ACCOUNTS.map((a) => ({
        ...a,
        organizationId,
        isSystem: true,
        isActive: true,
      })),
      { session: session || undefined }
    );
  }
  const all = await Account.find({ organizationId }).session(session);
  return new Map(all.map((a) => [a.code, a]));
}

export interface JournalLineInput {
  accountCode?: string;
  accountId?: string;
  debit?: number | string;
  credit?: number | string;
  memo?: string;
}

export async function postJournalEntry(params: {
  organizationId: string;
  entryDate: Date;
  description: string;
  sourceType: 'manual' | 'expense' | 'payment' | 'invoice' | 'payroll' | 'income' | 'reversal';
  sourceId?: string;
  lines: JournalLineInput[];
  createdBy: string;
  reversesJournalId?: string | null;
  session?: ClientSession | null;
}) {
  if (!params.lines || params.lines.length < 2) {
    throw new BadRequestError('A double-entry journal requires at least 2 lines');
  }

  // Idempotency check for automatic source postings
  if (params.sourceId && params.sourceType !== 'manual' && params.sourceType !== 'reversal') {
    const existing = await JournalEntry.findOne({
      organizationId: params.organizationId,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
    }).session(params.session || null);
    if (existing) {
      return existing;
    }
  }

  const coaMap = await ensureChartOfAccounts(params.organizationId, params.session || null);
  const byId = new Map(Array.from(coaMap.values()).map((a) => [a._id.toString(), a]));

  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  const normalizedLines = params.lines.map((line) => {
    const account =
      (line.accountId ? byId.get(line.accountId) : undefined) ||
      (line.accountCode ? coaMap.get(line.accountCode) : undefined);

    if (!account) {
      throw new BadRequestError(
        `Account not found (${line.accountCode || line.accountId || 'missing'})`
      );
    }

    const d = toDecimal(line.debit ?? 0);
    const c = toDecimal(line.credit ?? 0);

    if (d.isNegative() || c.isNegative()) {
      throw new BadRequestError('Debit and credit amounts cannot be negative');
    }
    if ((d.gt(0) && c.gt(0)) || (d.eq(0) && c.eq(0))) {
      throw new BadRequestError(
        'Each journal line must have either a positive debit OR a positive credit'
      );
    }

    totalDebit = totalDebit.plus(d);
    totalCredit = totalCredit.plus(c);

    return {
      accountId: account._id,
      accountCode: account.code,
      accountName: account.name,
      accountType: account.type,
      debit: toDecimal128(d),
      credit: toDecimal128(c),
      memo: line.memo,
    };
  });

  if (!totalDebit.toDecimalPlaces(2).equals(totalCredit.toDecimalPlaces(2))) {
    throw new BadRequestError(
      `Unbalanced journal entry: total debit (${totalDebit.toFixed(2)}) must equal total credit (${totalCredit.toFixed(2)})`
    );
  }

  if (totalDebit.lte(0)) {
    throw new BadRequestError('Journal total must be greater than zero');
  }

  const year = new Date(params.entryDate).getFullYear();
  const journalNumber = await getNextSequence(
    `journal:${params.organizationId}:${year}`,
    `JRN-${year}`,
    4,
    params.session || null
  );

  const [entry] = await JournalEntry.create(
    [
      {
        organizationId: params.organizationId,
        journalNumber,
        entryDate: params.entryDate,
        description: params.description,
        sourceType: params.sourceType,
        sourceId: params.sourceId,
        status: 'Posted',
        reversesJournalId: params.reversesJournalId || null,
        lines: normalizedLines,
        totalDebit: toDecimal128(totalDebit),
        totalCredit: toDecimal128(totalCredit),
        createdBy: params.createdBy,
      },
    ],
    { session: params.session || undefined }
  );

  await recordAuditLog({
    organizationId: params.organizationId,
    userId: params.createdBy,
    action: 'journal_posted',
    module: 'accounting',
    recordId: entry._id.toString(),
    recordRef: entry.journalNumber,
    newValues: {
      sourceType: params.sourceType,
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
    },
  });

  return entry;
}

export async function reverseJournalEntry(params: {
  organizationId: string;
  journalId: string;
  reason: string;
  actorId: string;
}) {
  return withTransaction(async (session) => {
    const orig = await JournalEntry.findOne({
      _id: params.journalId,
      organizationId: params.organizationId,
    }).session(session);

    if (!orig) throw new NotFoundError('Journal entry not found');
    if (orig.status === 'Reversed') {
      throw new ConflictError('Journal entry has already been reversed');
    }

    const reversalLines: JournalLineInput[] = orig.lines.map((l) => ({
      accountId: l.accountId.toString(),
      debit: toDecimal(l.credit).toFixed(2),
      credit: toDecimal(l.debit).toFixed(2),
      memo: `Reversal: ${params.reason}`,
    }));

    const reversal = await postJournalEntry({
      organizationId: params.organizationId,
      entryDate: new Date(),
      description: `Reversal of ${orig.journalNumber}: ${params.reason}`,
      sourceType: 'reversal',
      lines: reversalLines,
      createdBy: params.actorId,
      reversesJournalId: orig._id.toString(),
      session,
    });

    orig.status = 'Reversed';
    orig.reversedByJournalId = reversal._id;
    await orig.save({ session: session || undefined });

    await recordAuditLog({
      organizationId: params.organizationId,
      userId: params.actorId,
      action: 'journal_reversed',
      module: 'accounting',
      recordId: orig._id.toString(),
      recordRef: `${orig.journalNumber} -> ${reversal.journalNumber}`,
      newValues: { reason: params.reason },
    });

    return { original: orig, reversal };
  });
}

/**
 * Automatic accounting posting helpers for financial events.
 */
export async function postExpenseApprovalJournal(params: {
  organizationId: string;
  expenseId: string;
  expenseNumber: string;
  expenseType: 'vendor' | 'employee' | 'salary' | 'personal';
  expenseDate: Date;
  baseAmount: string | number;
  taxAmount: string | number;
  tdsAmount: string | number;
  netPayable: string | number;
  actorId: string;
  session?: ClientSession | null;
}) {
  if (params.expenseType === 'personal') {
    return null;
  }
  const expenseCode =
    params.expenseType === 'salary'
      ? '5200'
      : params.expenseType === 'employee'
        ? '5100'
        : '5000';
  const liabilityCode = params.expenseType === 'salary' ? '2300' : '2010';

  const base = toDecimal(params.baseAmount);
  const tax = toDecimal(params.taxAmount);
  const tds = toDecimal(params.tdsAmount);
  const net = toDecimal(params.netPayable);

  // Ensure exact balance: base + tax === tds + net
  const gross = addMoney(base, tax);
  const creditSum = addMoney(tds, net);
  if (!gross.toDecimalPlaces(2).equals(creditSum.toDecimalPlaces(2))) {
    return null;
  }

  const lines: JournalLineInput[] = [
    { accountCode: expenseCode, debit: base.toFixed(2), memo: params.expenseNumber },
  ];
  if (tax.gt(0)) {
    lines.push({ accountCode: '1200', debit: tax.toFixed(2), memo: `Input GST ${params.expenseNumber}` });
  }
  lines.push({ accountCode: liabilityCode, credit: net.toFixed(2), memo: `Payable ${params.expenseNumber}` });
  if (tds.gt(0)) {
    lines.push({ accountCode: '2200', credit: tds.toFixed(2), memo: `TDS ${params.expenseNumber}` });
  }

  return postJournalEntry({
    organizationId: params.organizationId,
    entryDate: params.expenseDate,
    description: `Approved Expense ${params.expenseNumber}`,
    sourceType: 'expense',
    sourceId: params.expenseId,
    lines,
    createdBy: params.actorId,
    session: params.session,
  });
}

export async function postPaymentJournal(params: {
  organizationId: string;
  paymentId: string;
  paymentNumber: string;
  paymentDirection: 'outbound' | 'inbound';
  paymentCategory: string;
  amount: string | number;
  paidAt: Date;
  actorId: string;
  session?: ClientSession | null;
}) {
  const amt = toDecimal(params.amount).toFixed(2);
  const lines: JournalLineInput[] =
    params.paymentDirection === 'outbound'
      ? [
          {
            accountCode: params.paymentCategory === 'salary_payout' ? '2300' : '2010',
            debit: amt,
            memo: params.paymentNumber,
          },
          { accountCode: '1010', credit: amt, memo: params.paymentNumber },
        ]
      : [
          { accountCode: '1010', debit: amt, memo: params.paymentNumber },
          { accountCode: '1100', credit: amt, memo: params.paymentNumber },
        ];

  return postJournalEntry({
    organizationId: params.organizationId,
    entryDate: params.paidAt,
    description: `Payment ${params.paymentNumber} (${params.paymentCategory})`,
    sourceType: 'payment',
    sourceId: params.paymentId,
    lines,
    createdBy: params.actorId,
    session: params.session,
  });
}

export async function postIncomeJournal(params: {
  organizationId: string;
  incomeId: string;
  incomeNumber: string;
  date: Date;
  baseAmount: string | number;
  gstAmount: string | number;
  totalAmount: string | number;
  actorId: string;
  session?: ClientSession | null;
}) {
  const total = toDecimal(params.totalAmount);
  const gst = toDecimal(params.gstAmount);
  const base = total.minus(gst);
  if (base.lte(0)) return null;

  const lines: JournalLineInput[] = [
    { accountCode: '1010', debit: total.toFixed(2), memo: params.incomeNumber },
    { accountCode: '4000', credit: base.toFixed(2), memo: params.incomeNumber },
  ];
  if (gst.gt(0)) {
    lines.push({ accountCode: '2100', credit: gst.toFixed(2), memo: `Output GST ${params.incomeNumber}` });
  }

  return postJournalEntry({
    organizationId: params.organizationId,
    entryDate: params.date,
    description: `Income Receipt ${params.incomeNumber}`,
    sourceType: 'income',
    sourceId: params.incomeId,
    lines,
    createdBy: params.actorId,
    session: params.session,
  });
}
