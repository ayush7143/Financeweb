import { Router, Request, Response } from 'express';
import {
  Expense,
  Income,
  Payment,
  Invoice,
  ApprovalRequest,
  SalaryRecord,
} from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
} from '../../middleware/auth';
import { sendSuccess } from '../../utils/apiResponse';
import { addMoney, subMoney, toDecimal } from '../../utils/money';

const router = Router();
router.use(authenticate, requireOrganization, requireWorkspaceType(['company', 'personal']));

router.get(
  '/summary',
  requirePermission('dashboard:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const now = new Date();
    const year = Number(req.query.year) || now.getFullYear();
    const month = req.query.month ? Number(req.query.month) : null;

    const startDate = req.query.startDate
      ? new Date(String(req.query.startDate))
      : month
        ? new Date(year, month - 1, 1)
        : new Date(year, 0, 1);

    const endDate = req.query.endDate
      ? new Date(String(req.query.endDate))
      : month
        ? new Date(year, month, 0, 23, 59, 59, 999)
        : new Date(year, 11, 31, 23, 59, 59, 999);

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

    const expenseScope: Record<string, unknown> = { organizationId: orgId };
    if (req.auth!.access.isOwnScopedOnly) {
      expenseScope.createdBy = req.auth!.userId;
    }

    const isPersonal = req.auth!.workspaceType === 'personal';

    const [
      periodExpenses,
      monthExpenses,
      yearExpenses,
      periodIncomes,
      periodPayments,
      unpaidInvoices,
      pendingApprovals,
      recentExpenses,
      recentIncomes,
      yearSalaries,
    ] = await Promise.all([
      Expense.find({ ...expenseScope, expenseDate: { $gte: startDate, $lte: endDate } }),
      Expense.find({ ...expenseScope, expenseDate: { $gte: monthStart, $lte: monthEnd } }),
      Expense.find({ ...expenseScope, expenseDate: { $gte: yearStart, $lte: yearEnd } }),
      req.auth!.access.isOwnScopedOnly
        ? Promise.resolve([])
        : Income.find({ organizationId: orgId, date: { $gte: startDate, $lte: endDate }, status: 'Received' }),
      req.auth!.access.isOwnScopedOnly || isPersonal
        ? Promise.resolve([])
        : Payment.find({ organizationId: orgId, paidAt: { $gte: startDate, $lte: endDate }, status: 'Completed' }),
      req.auth!.access.isOwnScopedOnly || isPersonal
        ? Promise.resolve([])
        : Invoice.find({
            organizationId: orgId,
            status: { $in: ['Issued', 'Partially Paid', 'Overdue'] },
          }),
      isPersonal
        ? Promise.resolve([])
        : ApprovalRequest.find({
            organizationId: orgId,
            status: { $in: ['Pending', 'Escalated'] },
            ...(req.auth!.access.isOwnScopedOnly ? { requestedBy: req.auth!.userId } : {}),
          })
            .populate('requestedBy', 'name email')
            .sort({ createdAt: -1 })
            .limit(8),
      Expense.find(expenseScope).sort({ expenseDate: -1, createdAt: -1 }).limit(8),
      req.auth!.access.isOwnScopedOnly
        ? Promise.resolve([])
        : Income.find({ organizationId: orgId }).sort({ date: -1, createdAt: -1 }).limit(5),
      req.auth!.access.isOwnScopedOnly || isPersonal
        ? Promise.resolve([])
        : SalaryRecord.find({ organizationId: orgId, year }),
    ]);

    const nonRejected = periodExpenses.filter((e) => e.approvalStatus !== 'Rejected');
    const totalExpenses = addMoney(...nonRejected.map((e) => e.baseCurrencyNetPayable));
    const monthlyExpenses = addMoney(
      ...monthExpenses.filter((e) => e.approvalStatus !== 'Rejected').map((e) => e.baseCurrencyNetPayable)
    );
    const yearlyExpenses = addMoney(
      ...yearExpenses.filter((e) => e.approvalStatus !== 'Rejected').map((e) => e.baseCurrencyNetPayable)
    );

    const pendingExpenses = periodExpenses.filter(
      (e) => e.approvalStatus === 'Pending' || e.approvalStatus === 'Under Review'
    );
    const approvedExpenses = periodExpenses.filter((e) => e.approvalStatus === 'Approved');
    const rejectedExpenses = periodExpenses.filter((e) => e.approvalStatus === 'Rejected');

    const vendorExpensesTotal = addMoney(
      ...nonRejected.filter((e) => e.expenseType === 'vendor').map((e) => e.baseCurrencyNetPayable)
    );
    const employeeReimbursementsTotal = addMoney(
      ...nonRejected.filter((e) => e.expenseType === 'employee').map((e) => e.baseCurrencyNetPayable)
    );
    const salaryExpensesTotal = addMoney(
      ...nonRejected.filter((e) => e.expenseType === 'salary').map((e) => e.baseCurrencyNetPayable)
    );

    const totalIncome = addMoney(...periodIncomes.map((i) => i.baseCurrencyAmount));
    const netProfitLoss = subMoney(totalIncome, totalExpenses);

    const outstandingExpenses = addMoney(
      ...approvedExpenses
        .filter((e) => e.paymentStatus !== 'Fully Paid' && e.paymentStatus !== 'Cancelled')
        .map((e) => {
          const diff = subMoney(e.baseCurrencyNetPayable, e.paidAmount);
          return diff.isNegative() ? 0 : diff;
        })
    );
    const outstandingVendorInvoices = addMoney(
      ...unpaidInvoices.filter((i) => i.invoiceType === 'vendor').map((i) => i.balanceDue)
    );
    const receivables = addMoney(
      ...unpaidInvoices.filter((i) => i.invoiceType === 'customer').map((i) => i.balanceDue)
    );

    const cashInflow = addMoney(
      ...periodIncomes.map((i) => i.baseCurrencyAmount),
      ...periodPayments
        .filter((p) => p.paymentDirection === 'inbound')
        .map((p) => p.baseCurrencyAmount)
    );
    const cashOutflow = isPersonal
      ? totalExpenses
      : addMoney(
          ...periodPayments
            .filter((p) => p.paymentDirection === 'outbound')
            .map((p) => p.baseCurrencyAmount)
        );

    // Category breakdown
    const categoryMap = new Map<string, number>();
    for (const e of nonRejected) {
      const curr = categoryMap.get(e.category) || 0;
      categoryMap.set(
        e.category,
        Number(addMoney(curr, e.baseCurrencyNetPayable).toFixed(2))
      );
    }
    const categoryBreakdown = Array.from(categoryMap.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);

    // 12-month trend for selected year
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const allYearIncomes = req.auth!.access.isOwnScopedOnly
      ? []
      : await Income.find({
          organizationId: orgId,
          date: { $gte: yearStart, $lte: yearEnd },
          status: 'Received',
        });

    const monthlyTrend = monthNames.map((name, idx) => {
      const mExp = yearExpenses.filter(
        (e) => e.approvalStatus !== 'Rejected' && new Date(e.expenseDate).getMonth() === idx
      );
      const mInc = allYearIncomes.filter((i) => new Date(i.date).getMonth() === idx);
      const expSum = addMoney(...mExp.map((e) => e.baseCurrencyNetPayable));
      const incSum = addMoney(...mInc.map((i) => i.baseCurrencyAmount));
      return {
        month: idx + 1,
        name,
        income: Number(incSum.toFixed(2)),
        expenses: Number(expSum.toFixed(2)),
        netProfit: Number(subMoney(incSum, expSum).toFixed(2)),
      };
    });

    const recentTransactions = [
      ...recentExpenses.map((e) => ({
        id: e._id,
        reference: e.expenseNumber,
        type: 'expense' as const,
        subType: e.expenseType,
        party: isPersonal
          ? e.description || e.category
          : e.vendorName || e.employeeName || e.category,
        category: e.category,
        amount: Number(toDecimal(e.baseCurrencyNetPayable).toFixed(2)),
        date: e.expenseDate,
        approvalStatus: e.approvalStatus,
        paymentStatus: e.paymentStatus,
      })),
      ...recentIncomes.map((i) => ({
        id: i._id,
        reference: i.incomeNumber,
        type: 'income' as const,
        subType: 'income',
        party: i.customerName || i.source,
        category: i.category,
        amount: Number(toDecimal(i.baseCurrencyAmount).toFixed(2)),
        date: i.date,
        approvalStatus: i.status,
        paymentStatus: i.status,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);

    sendSuccess(res, {
      kpis: {
        totalExpenses: Number(totalExpenses.toFixed(2)),
        monthlyExpenses: Number(monthlyExpenses.toFixed(2)),
        yearlyExpenses: Number(yearlyExpenses.toFixed(2)),
        pendingApprovalsCount: pendingExpenses.length,
        pendingApprovalsAmount: Number(
          addMoney(...pendingExpenses.map((e) => e.baseCurrencyNetPayable)).toFixed(2)
        ),
        approvedExpensesCount: approvedExpenses.length,
        approvedExpensesAmount: Number(
          addMoney(...approvedExpenses.map((e) => e.baseCurrencyNetPayable)).toFixed(2)
        ),
        rejectedExpensesCount: rejectedExpenses.length,
        rejectedExpensesAmount: Number(
          addMoney(...rejectedExpenses.map((e) => e.baseCurrencyNetPayable)).toFixed(2)
        ),
        vendorPayments: Number(vendorExpensesTotal.toFixed(2)),
        employeeReimbursements: Number(employeeReimbursementsTotal.toFixed(2)),
        salaryExpenses: Number(salaryExpensesTotal.toFixed(2)),
        totalIncome: Number(totalIncome.toFixed(2)),
        netProfitLoss: Number(netProfitLoss.toFixed(2)),
        outstandingPayables: Number(addMoney(outstandingExpenses, outstandingVendorInvoices).toFixed(2)),
        outstandingReceivables: Number(receivables.toFixed(2)),
        payrollHeadcountPaid: yearSalaries.filter((s) => s.paymentStatus === 'Paid').length,
      },
      cashFlow: {
        inflow: Number(cashInflow.toFixed(2)),
        outflow: Number(cashOutflow.toFixed(2)),
        netCashFlow: Number(subMoney(cashInflow, cashOutflow).toFixed(2)),
      },
      categoryBreakdown,
      monthlyTrend,
      recentTransactions,
      pendingApprovalQueue: pendingApprovals,
      workspaceType: req.auth!.workspaceType,
      filters: { year, month, startDate, endDate },
    });
  })
);

export default router;
