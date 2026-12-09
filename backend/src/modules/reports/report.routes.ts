import { Router, Request, Response } from 'express';
import * as XLSX from 'xlsx';
import {
  Expense,
  Income,
  Payment,
  Invoice,
  PayrollRun,
  SalaryRecord,
  Budget,
  Organization,
} from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
} from '../../middleware/auth';
import { sendSuccess } from '../../utils/apiResponse';
import { BadRequestError, ForbiddenError } from '../../utils/errors';
import { addMoney, subMoney, toDecimal } from '../../utils/money';
import { generateReportPdfBuffer } from '../../services/pdf.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(authenticate, requireOrganization, requireWorkspaceType(['company', 'personal']));

const COMPANY_ONLY_REPORT_TYPES = new Set([
  'vendor-expense',
  'employee-expense',
  'salary-payroll',
  'gst-summary',
  'tax-report',
  'payment-report',
  'outstanding-payment',
]);

function assertReportAllowedForWorkspace(req: Request, reportType: string): void {
  if (req.auth!.workspaceType === 'personal' && COMPANY_ONLY_REPORT_TYPES.has(reportType)) {
    throw new ForbiddenError('This financial report is available only in a company workspace');
  }
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getDateWindow(req: Request) {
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
  const granularity = String(req.query.granularity || 'monthly') as
    | 'monthly'
    | 'quarterly'
    | 'yearly';
  return { year, startDate, endDate, granularity };
}

async function buildReportData(orgId: string, reportType: string, req: Request) {
  const { year, startDate, endDate, granularity } = getDateWindow(req);

  const [expenses, incomes, payments, invoices, payrollRuns, salaryRecords, budgets] =
    await Promise.all([
      Expense.find({
        organizationId: orgId,
        expenseDate: { $gte: startDate, $lte: endDate },
      }).sort({ expenseDate: -1 }),
      Income.find({
        organizationId: orgId,
        date: { $gte: startDate, $lte: endDate },
        status: { $ne: 'Cancelled' },
      }).sort({ date: -1 }),
      Payment.find({
        organizationId: orgId,
        paidAt: { $gte: startDate, $lte: endDate },
      }).sort({ paidAt: -1 }),
      Invoice.find({
        organizationId: orgId,
        issueDate: { $gte: startDate, $lte: endDate },
      }).sort({ issueDate: -1 }),
      PayrollRun.find({ organizationId: orgId, year }).sort({ month: 1 }),
      SalaryRecord.find({ organizationId: orgId, year }).sort({ month: 1 }),
      Budget.find({ organizationId: orgId, fiscalYear: year }),
    ]);

  const validExpenses = expenses.filter((e) => e.approvalStatus !== 'Rejected');

  switch (reportType) {
    case 'profit-loss':
    case 'monthly-financial':
    case 'yearly-financial': {
      const buckets = MONTH_NAMES.map((name, idx) => {
        const mInc = incomes.filter((i) => new Date(i.date).getMonth() === idx);
        const mExp = validExpenses.filter((e) => new Date(e.expenseDate).getMonth() === idx);
        const inc = addMoney(...mInc.map((i) => i.baseCurrencyAmount));
        const exp = addMoney(...mExp.map((e) => e.baseCurrencyNetPayable));
        const tax = addMoney(...mExp.map((e) => e.baseCurrencyTaxAmount));
        return {
          period: name,
          income: Number(inc.toFixed(2)),
          expenses: Number(exp.toFixed(2)),
          tax: Number(tax.toFixed(2)),
          netProfit: Number(subMoney(inc, exp).toFixed(2)),
        };
      });

      let rows = buckets;
      if (granularity === 'quarterly') {
        rows = [0, 1, 2, 3].map((q) => {
          const slice = buckets.slice(q * 3, q * 3 + 3);
          const inc = addMoney(...slice.map((s) => s.income));
          const exp = addMoney(...slice.map((s) => s.expenses));
          const tax = addMoney(...slice.map((s) => s.tax));
          return {
            period: `Q${q + 1} ${year}`,
            income: Number(inc.toFixed(2)),
            expenses: Number(exp.toFixed(2)),
            tax: Number(tax.toFixed(2)),
            netProfit: Number(subMoney(inc, exp).toFixed(2)),
          };
        });
      } else if (granularity === 'yearly' || reportType === 'yearly-financial') {
        const inc = addMoney(...buckets.map((b) => b.income));
        const exp = addMoney(...buckets.map((b) => b.expenses));
        const tax = addMoney(...buckets.map((b) => b.tax));
        rows = [
          {
            period: String(year),
            income: Number(inc.toFixed(2)),
            expenses: Number(exp.toFixed(2)),
            tax: Number(tax.toFixed(2)),
            netProfit: Number(subMoney(inc, exp).toFixed(2)),
          },
        ];
      }

      const totalIncome = Number(addMoney(...buckets.map((b) => b.income)).toFixed(2));
      const totalExpenses = Number(addMoney(...buckets.map((b) => b.expenses)).toFixed(2));
      return {
        title:
          reportType === 'profit-loss'
            ? 'Profit & Loss Statement'
            : reportType === 'monthly-financial'
              ? 'Monthly Financial Report'
              : 'Yearly Financial Report',
        summary: {
          totalIncome,
          totalExpenses,
          netProfit: Number(subMoney(totalIncome, totalExpenses).toFixed(2)),
        },
        columns: ['Period', 'Income', 'Expenses', 'GST/Tax', 'Net Profit'],
        rows,
      };
    }

    case 'expense-summary': {
      const byCategory = new Map<string, { count: number; base: number; tax: number; total: number }>();
      for (const e of validExpenses) {
        const prev = byCategory.get(e.category) || { count: 0, base: 0, tax: 0, total: 0 };
        byCategory.set(e.category, {
          count: prev.count + 1,
          base: Number(addMoney(prev.base, e.baseCurrencyBaseAmount).toFixed(2)),
          tax: Number(addMoney(prev.tax, e.baseCurrencyTaxAmount).toFixed(2)),
          total: Number(addMoney(prev.total, e.baseCurrencyNetPayable).toFixed(2)),
        });
      }
      const rows = Array.from(byCategory.entries()).map(([category, vals]) => ({
        category,
        ...vals,
      }));
      return {
        title: 'Expense Summary Report',
        summary: {
          count: validExpenses.length,
          totalExpenses: Number(addMoney(...validExpenses.map((e) => e.baseCurrencyNetPayable)).toFixed(2)),
        },
        columns: ['Category', 'Count', 'Base Amount', 'Tax', 'Net Total'],
        rows,
      };
    }

    case 'vendor-expense': {
      const vendorExps = validExpenses.filter((e) => e.expenseType === 'vendor');
      const rows = vendorExps.map((e) => ({
        expenseNumber: e.expenseNumber,
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        vendor: e.vendorName || 'N/A',
        invoiceNumber: e.invoiceNumber || '-',
        baseAmount: Number(toDecimal(e.baseCurrencyBaseAmount).toFixed(2)),
        tax: Number(toDecimal(e.baseCurrencyTaxAmount).toFixed(2)),
        tds: Number(toDecimal(e.baseCurrencyTdsAmount).toFixed(2)),
        netPayable: Number(toDecimal(e.baseCurrencyNetPayable).toFixed(2)),
        paymentStatus: e.paymentStatus,
      }));
      return {
        title: 'Vendor Expense Report',
        summary: {
          count: rows.length,
          totalAmount: Number(addMoney(...vendorExps.map((e) => e.baseCurrencyNetPayable)).toFixed(2)),
        },
        columns: ['Expense #', 'Date', 'Vendor', 'Invoice #', 'Base', 'GST', 'TDS', 'Net Payable', 'Status'],
        rows,
      };
    }

    case 'employee-expense': {
      const empExps = validExpenses.filter((e) => e.expenseType === 'employee');
      const rows = empExps.map((e) => ({
        expenseNumber: e.expenseNumber,
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        employee: e.employeeName || 'N/A',
        category: e.category,
        amount: Number(toDecimal(e.baseCurrencyNetPayable).toFixed(2)),
        approvalStatus: e.approvalStatus,
        paymentStatus: e.paymentStatus,
      }));
      return {
        title: 'Employee Expense Report',
        summary: {
          count: rows.length,
          totalAmount: Number(addMoney(...empExps.map((e) => e.baseCurrencyNetPayable)).toFixed(2)),
        },
        columns: ['Expense #', 'Date', 'Employee', 'Category', 'Amount', 'Approval', 'Payment Status'],
        rows,
      };
    }

    case 'salary-payroll': {
      const rows = salaryRecords.map((s) => ({
        month: `${MONTH_NAMES[s.month - 1]} ${s.year}`,
        employee: s.employeeName,
        department: s.department,
        gross: Number(toDecimal(s.grossSalary).toFixed(2)),
        deductions: Number(toDecimal(s.totalDeductions).toFixed(2)),
        bonuses: Number(toDecimal(s.bonuses).toFixed(2)),
        netPayable: Number(toDecimal(s.netPayable).toFixed(2)),
        paymentStatus: s.paymentStatus,
      }));
      return {
        title: 'Salary & Payroll Report',
        summary: {
          runsCount: payrollRuns.length,
          recordsCount: rows.length,
          totalNetPayable: Number(addMoney(...salaryRecords.map((s) => s.netPayable)).toFixed(2)),
        },
        columns: ['Month', 'Employee', 'Department', 'Gross', 'Deductions', 'Bonuses', 'Net Payable', 'Status'],
        rows,
      };
    }

    case 'gst-summary':
    case 'tax-report': {
      const rows = validExpenses.map((e) => ({
        expenseNumber: e.expenseNumber,
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        party: e.vendorName || e.employeeName || e.category,
        gstin: e.gstin || '-',
        supplyType: e.supplyType,
        baseAmount: Number(toDecimal(e.baseCurrencyBaseAmount).toFixed(2)),
        cgst: Number(toDecimal(e.cgstAmount).toFixed(2)),
        sgst: Number(toDecimal(e.sgstAmount).toFixed(2)),
        igst: Number(toDecimal(e.igstAmount).toFixed(2)),
        tds: Number(toDecimal(e.tdsAmount).toFixed(2)),
        total: Number(toDecimal(e.baseCurrencyNetPayable).toFixed(2)),
      }));
      return {
        title: reportType === 'gst-summary' ? 'GST Summary Report' : 'Comprehensive Tax & TDS Report',
        summary: {
          totalCgst: Number(addMoney(...validExpenses.map((e) => e.cgstAmount)).toFixed(2)),
          totalSgst: Number(addMoney(...validExpenses.map((e) => e.sgstAmount)).toFixed(2)),
          totalIgst: Number(addMoney(...validExpenses.map((e) => e.igstAmount)).toFixed(2)),
          totalTds: Number(addMoney(...validExpenses.map((e) => e.tdsAmount)).toFixed(2)),
        },
        columns: ['Expense #', 'Date', 'Party', 'GSTIN', 'Supply Type', 'Base', 'CGST', 'SGST', 'IGST', 'TDS', 'Net Total'],
        rows,
      };
    }

    case 'payment-report': {
      const rows = payments.map((p) => ({
        paymentNumber: p.paymentNumber,
        date: p.paidAt ? new Date(p.paidAt).toISOString().slice(0, 10) : '-',
        category: p.paymentCategory,
        direction: p.paymentDirection,
        method: p.paymentMethod,
        reference: p.paymentReference,
        amount: Number(toDecimal(p.baseCurrencyAmount).toFixed(2)),
        status: p.status,
        reconciled: p.reconciled ? 'Yes' : 'No',
      }));
      return {
        title: 'Payment & Payout Report',
        summary: {
          count: rows.length,
          completedTotal: Number(
            addMoney(
              ...payments.filter((p) => p.status === 'Completed').map((p) => p.baseCurrencyAmount)
            ).toFixed(2)
          ),
        },
        columns: ['Payment #', 'Date', 'Category', 'Direction', 'Method', 'Reference', 'Amount', 'Status', 'Reconciled'],
        rows,
      };
    }

    case 'outstanding-payments': {
      const unpaidExps = validExpenses
        .filter((e) => e.approvalStatus === 'Approved' && e.paymentStatus !== 'Fully Paid' && e.paymentStatus !== 'Cancelled')
        .map((e) => ({
          ref: e.expenseNumber,
          source: 'Expense',
          party: e.vendorName || e.employeeName || e.category,
          dueDate: e.dueDate ? new Date(e.dueDate).toISOString().slice(0, 10) : '-',
          total: Number(toDecimal(e.baseCurrencyNetPayable).toFixed(2)),
          paid: Number(toDecimal(e.paidAmount).toFixed(2)),
          balance: Number(subMoney(e.baseCurrencyNetPayable, e.paidAmount).toFixed(2)),
          status: e.paymentStatus,
        }));
      const unpaidInvs = invoices
        .filter((i) => ['Issued', 'Partially Paid', 'Overdue'].includes(i.status))
        .map((i) => ({
          ref: i.invoiceNumber,
          source: `${i.invoiceType} Invoice`,
          party: i.partyName,
          dueDate: new Date(i.dueDate).toISOString().slice(0, 10),
          total: Number(toDecimal(i.totalAmount).toFixed(2)),
          paid: Number(toDecimal(i.paidAmount).toFixed(2)),
          balance: Number(toDecimal(i.balanceDue).toFixed(2)),
          status: i.status,
        }));
      const rows = [...unpaidExps, ...unpaidInvs];
      return {
        title: 'Outstanding Payment Report',
        summary: {
          itemsCount: rows.length,
          totalOutstanding: Number(addMoney(...rows.map((r) => r.balance)).toFixed(2)),
        },
        columns: ['Ref #', 'Source', 'Party', 'Due Date', 'Total', 'Paid', 'Balance Due', 'Status'],
        rows,
      };
    }

    case 'budget-vs-actual': {
      const rows = budgets.map((b) => {
        const matching = validExpenses.filter((e) => e.category.toLowerCase() === b.category.toLowerCase());
        const actual = addMoney(...matching.map((m) => m.baseCurrencyNetPayable));
        const allocated = toDecimal(b.allocatedAmount);
        return {
          name: b.name,
          category: b.category,
          periodType: b.periodType,
          allocated: Number(allocated.toFixed(2)),
          actual: Number(actual.toFixed(2)),
          variance: Number(allocated.minus(actual).toFixed(2)),
          utilization: allocated.gt(0) ? `${actual.div(allocated).times(100).toFixed(1)}%` : '0%',
        };
      });
      return {
        title: 'Budget vs Actual Report',
        summary: {
          budgetCount: rows.length,
          totalAllocated: Number(addMoney(...rows.map((r) => r.allocated)).toFixed(2)),
          totalActual: Number(addMoney(...rows.map((r) => r.actual)).toFixed(2)),
        },
        columns: ['Budget Name', 'Category', 'Period', 'Allocated', 'Actual', 'Variance', 'Utilization'],
        rows,
      };
    }

    case 'cash-flow': {
      const rows = MONTH_NAMES.map((name, idx) => {
        const mInflows = incomes.filter((i) => new Date(i.date).getMonth() === idx);
        const mOutPayments = payments.filter(
          (p) => p.paymentDirection === 'outbound' && p.status === 'Completed' && p.paidAt && new Date(p.paidAt).getMonth() === idx
        );
        const inflow = addMoney(...mInflows.map((i) => i.baseCurrencyAmount));
        const outflow = addMoney(...mOutPayments.map((p) => p.baseCurrencyAmount));
        return {
          month: name,
          inflow: Number(inflow.toFixed(2)),
          outflow: Number(outflow.toFixed(2)),
          netCashFlow: Number(subMoney(inflow, outflow).toFixed(2)),
        };
      });
      return {
        title: 'Cash Flow Report',
        summary: {
          totalInflow: Number(addMoney(...rows.map((r) => r.inflow)).toFixed(2)),
          totalOutflow: Number(addMoney(...rows.map((r) => r.outflow)).toFixed(2)),
          netCashFlow: Number(addMoney(...rows.map((r) => r.netCashFlow)).toFixed(2)),
        },
        columns: ['Month', 'Cash Inflow', 'Cash Outflow', 'Net Cash Flow'],
        rows,
      };
    }

    default:
      throw new BadRequestError(`Unsupported report type: ${reportType}`);
  }
}

router.get(
  '/:reportType',
  requirePermission('reports:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const reportType = String(req.params.reportType);
    assertReportAllowedForWorkspace(req, reportType);
    const report = await buildReportData(req.auth!.organizationId!, reportType, req);
    sendSuccess(res, report);
  })
);

router.get(
  '/:reportType/export',
  requirePermission('reports:export'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const reportType = String(req.params.reportType);
    assertReportAllowedForWorkspace(req, reportType);
    const format = String(req.query.format || 'csv').toLowerCase();
    const report = await buildReportData(orgId, reportType, req);
    const org = await Organization.findById(orgId);

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'report_exported',
      module: 'reports',
      recordRef: `${req.params.reportType}.${format}`,
      req,
    });

    const rowArrays = report.rows.map((r) => Object.values(r as Record<string, string | number>));

    if (format === 'pdf') {
      const pdf = await generateReportPdfBuffer(
        report.title,
        org?.name || 'FinCore Enterprise',
        report.columns,
        rowArrays
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=${req.params.reportType}.pdf`
      );
      res.send(pdf);
      return;
    }

    if (format === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(report.rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Report');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=${req.params.reportType}.xlsx`
      );
      res.send(buf);
      return;
    }

    // Default CSV with proper escaping
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const csvLines = [
      report.columns.map(escapeCsv).join(','),
      ...rowArrays.map((row) => row.map(escapeCsv).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=${req.params.reportType}.csv`);
    res.send(csvLines.join('\n'));
  })
);

export default router;
