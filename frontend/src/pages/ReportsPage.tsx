import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Download, Printer, FileBarChart2, RotateCcw, RefreshCw } from 'lucide-react';
import { reportService, taxService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedCard, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { EmptyState } from '../components/ui/EmptyState';
import { TableSkeleton } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import {
  BudgetActualTooltip,
  formatCompactCurrency,
  IncomeVsExpensesTooltip,
  RechartsPayloadEntry,
} from '../components/charts/ChartTooltip';
import { downloadBlob, formatCurrency } from '../utils/format';

const REPORT_TYPES = [
  { id: 'profit-loss', label: '1. Profit & Loss Statement' },
  { id: 'expense-summary', label: '2. Expense Summary Report' },
  { id: 'vendor-expense', label: '3. Vendor Expense Report' },
  { id: 'employee-expense', label: '4. Employee Expense Report' },
  { id: 'salary-payroll', label: '5. Salary & Payroll Report' },
  { id: 'gst-summary', label: '6. GST Summary Report' },
  { id: 'tax-report', label: '7. Tax & TDS Report' },
  { id: 'payment-report', label: '8. Payment Report' },
  { id: 'outstanding-payments', label: '9. Outstanding Payment Report' },
  { id: 'monthly-financial', label: '10. Monthly Financial Report' },
  { id: 'yearly-financial', label: '11. Yearly Financial Report' },
  { id: 'budget-vs-actual', label: '12. Budget vs Actual Report' },
  { id: 'cash-flow', label: '13. Cash Flow Report' },
];

const QUICK_REPORT_TABS = [
  { id: 'profit-loss', label: 'Profit & Loss' },
  { id: 'expense-summary', label: 'Expense Summary' },
  { id: 'gst-summary', label: 'GST Summary' },
  { id: 'salary-payroll', label: 'Payroll' },
  { id: 'budget-vs-actual', label: 'Budget vs Actual' },
  { id: 'cash-flow', label: 'Cash Flow' },
];

const CURRENCY_KEYS = new Set([
  'income',
  'expenses',
  'tax',
  'netProfit',
  'base',
  'baseAmount',
  'total',
  'tds',
  'cgst',
  'sgst',
  'igst',
  'netPayable',
  'amount',
  'gross',
  'deductions',
  'bonuses',
  'paid',
  'balance',
  'allocated',
  'actual',
  'variance',
  'inflow',
  'outflow',
  'netCashFlow',
]);

export const ReportsPage: React.FC = () => {
  const { activeOrganizationId, activeOrganization } = useAuth();
  const { showToast } = useToast();
  const showToastRef = React.useRef(showToast);
  showToastRef.current = showToast;
  const reduced = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const paramReport = searchParams.get('report');
  const [reportType, setReportType] = useState(
    paramReport && REPORT_TYPES.some((r) => r.id === paramReport) ? paramReport : 'profit-loss'
  );

  useEffect(() => {
    const r = searchParams.get('report');
    if (r && REPORT_TYPES.some((rt) => rt.id === r)) {
      setReportType(r);
    }
  }, [searchParams]);

  const [year, setYear] = useState(new Date().getFullYear());
  const [granularity, setGranularity] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState<{
    title: string;
    summary: Record<string, number>;
    columns: string[];
    rows: Array<Record<string, string | number>>;
  } | null>(null);
  const [gstSummary, setGstSummary] = useState<{
    inputTaxCredit: { cgst: number; sgst: number; igst: number; total: number };
    outputTax: { total: number };
    netGstPayable: number;
    tdsDeductedTotal: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const selectReport = (nextType: string) => {
    setReportType(nextType);
    setSearchParams({ report: nextType }, { replace: true });
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = {
        year,
        granularity,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      };
      const [rResp, tResp] = await Promise.all([
        reportService.get(reportType, params),
        taxService.summary(params).catch(() => ({ data: { data: null } })),
      ]);
      setReport(rResp.data.data);
      setGstSummary(tResp.data.data);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToastRef.current(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [reportType, year, granularity, startDate, endDate, activeOrganizationId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    if (exporting) return;
    setExporting(format);
    try {
      const resp = await reportService.exportFile(reportType, format, {
        year,
        granularity,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      });
      downloadBlob(resp.data as Blob, `${reportType}-${year}.${format}`);
      showToast(`Exported ${format.toUpperCase()}`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setExporting(null);
    }
  };

  const chartConfig = useMemo(() => {
    const rows = report?.rows || [];
    if (!rows.length) return null;

    if (
      reportType === 'profit-loss' ||
      reportType === 'monthly-financial' ||
      reportType === 'yearly-financial'
    ) {
      return {
        type: 'income-expense' as const,
        xKey: 'period',
        title: 'Income vs Expenses Overview',
        data: rows,
      };
    }

    if (reportType === 'budget-vs-actual') {
      return {
        type: 'budget' as const,
        xKey: 'category',
        title: 'Budget Allocation vs Actual Spend',
        data: rows.slice(0, 10).map((r) => ({
          ...r,
          allocatedAmount: Number(r.allocated ?? 0),
          actualAmount: Number(r.actual ?? 0),
        })),
      };
    }

    if (reportType === 'expense-summary') {
      return {
        type: 'category' as const,
        xKey: 'category',
        title: 'Category Spend Breakdown',
        data: rows.slice(0, 10),
      };
    }

    if (reportType === 'cash-flow') {
      return {
        type: 'cashflow' as const,
        xKey: 'month',
        title: 'Monthly Cash Inflow vs Outflow',
        data: rows,
      };
    }

    return null;
  }, [report, reportType]);

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financial Reports &amp; Tax Analytics</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time accounting reports reconciled directly from ledger collections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PermissionGate permission="reports:export">
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => handleExport('xlsx')}
              className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hover-slide-text">{exporting === 'xlsx' ? 'Exporting...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => handleExport('csv')}
              className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hover-slide-text">{exporting === 'csv' ? 'Exporting...' : 'CSV'}</span>
            </button>
            <button
              type="button"
              disabled={Boolean(exporting)}
              onClick={() => handleExport('pdf')}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hover-slide-text">{exporting === 'pdf' ? 'Exporting...' : 'PDF'}</span>
            </button>
          </PermissionGate>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hover-slide-text">Print</span>
          </button>
          <button
            type="button"
            aria-label="Refresh report"
            onClick={loadReport}
            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not generate report" message={loadError} onRetry={loadReport} />
      )}

      {/* Quick Report Tabs */}
      <div className="no-print overflow-x-auto pb-1">
        <AnimatedTabs
          layoutId="report-quick-tabs"
          activeTab={reportType}
          onChange={selectReport}
          tabs={QUICK_REPORT_TABS}
        />
      </div>

      {/* Report Selector & Filters */}
      <AnimatedCard className="p-4 grid grid-cols-1 md:grid-cols-6 gap-3 no-print">
        <select
          aria-label="Report Type"
          value={reportType}
          onChange={(e) => selectReport(e.target.value)}
          className="md:col-span-2 h-9 px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        >
          {REPORT_TYPES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Report Granularity"
          value={granularity}
          onChange={(e) => setGranularity(e.target.value as 'monthly' | 'quarterly' | 'yearly')}
          className="h-9 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        >
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
          <option value="yearly">Yearly</option>
        </select>

        <input
          aria-label="Fiscal Year"
          type="number"
          min={2000}
          max={2100}
          value={year}
          onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
          className="h-9 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        />

        <div className="md:col-span-2 flex items-center gap-1.5">
          <input
            aria-label="Report Start Date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="flex-1 h-9 px-2 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <input
            aria-label="Report End Date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="flex-1 h-9 px-2 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          {(startDate || endDate) && (
            <button
              type="button"
              title="Reset date range"
              aria-label="Reset date range"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </AnimatedCard>

      {/* GST & Tax Summary Strip */}
      {gstSummary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <AnimatedCard hoverable className="rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Input CGST + SGST</p>
            <p className="text-sm font-bold mt-1 tabular-nums">
              {formatCurrency(
                gstSummary.inputTaxCredit.cgst + gstSummary.inputTaxCredit.sgst,
                currency
              )}
            </p>
          </AnimatedCard>
          <AnimatedCard hoverable className="rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Input IGST</p>
            <p className="text-sm font-bold mt-1 tabular-nums">
              {formatCurrency(gstSummary.inputTaxCredit.igst, currency)}
            </p>
          </AnimatedCard>
          <AnimatedCard hoverable className="rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Output GST (Sales)</p>
            <p className="text-sm font-bold mt-1 tabular-nums">
              {formatCurrency(gstSummary.outputTax.total, currency)}
            </p>
          </AnimatedCard>
          <AnimatedCard hoverable className="rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Net GST Payable</p>
            <p className="text-sm font-bold mt-1 text-amber-600 tabular-nums">
              {formatCurrency(gstSummary.netGstPayable, currency)}
            </p>
          </AnimatedCard>
          <AnimatedCard hoverable className="rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Total TDS Deducted</p>
            <p className="text-sm font-bold mt-1 tabular-nums">
              {formatCurrency(gstSummary.tdsDeductedTotal, currency)}
            </p>
          </AnimatedCard>
        </div>
      )}

      {/* Visual Chart Overview for Quantitative Reports */}
      {chartConfig && !loading && (
        <AnimatedCard hoverable className="p-5 no-print">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {chartConfig.title}
            </h3>
            <span className="text-[11px] text-slate-400">FY {year} • {granularity}</span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartConfig.data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey={chartConfig.xKey}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={56}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                {chartConfig.type === 'income-expense' && (
                  <>
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                      allowEscapeViewBox={{ x: false, y: false }}
                      content={<IncomeVsExpensesTooltip currency={currency} />}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="income"
                      name="Income"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                    <Bar
                      dataKey="expenses"
                      name="Expenses"
                      fill="#f43f5e"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                  </>
                )}
                {chartConfig.type === 'budget' && (
                  <>
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                      allowEscapeViewBox={{ x: false, y: false }}
                      content={<BudgetActualTooltip currency={currency} />}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="allocated"
                      name="Budget"
                      fill="#2563eb"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                    <Bar
                      dataKey="actual"
                      name="Actual"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                  </>
                )}
                {chartConfig.type === 'category' && (
                  <>
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                      allowEscapeViewBox={{ x: false, y: false }}
                      content={({ active, payload, label }: { active?: boolean; payload?: RechartsPayloadEntry[]; label?: string }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload || {};
                        return (
                          <div className="min-w-[190px] rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-xl px-3.5 py-2.5 text-xs">
                            <p className="font-semibold text-slate-900 dark:text-white mb-1.5">
                              {label}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              Count: <strong>{String(row.count ?? 0)}</strong>
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              Tax: <strong>{formatCurrency(Number(row.tax ?? 0), currency)}</strong>
                            </p>
                            <p className="text-emerald-600 font-semibold mt-1">
                              Total: {formatCurrency(Number(row.total ?? 0), currency)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="total"
                      name="Net Total"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                  </>
                )}
                {chartConfig.type === 'cashflow' && (
                  <>
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                      allowEscapeViewBox={{ x: false, y: false }}
                      content={({ active, payload, label }: { active?: boolean; payload?: RechartsPayloadEntry[]; label?: string }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0]?.payload || {};
                        const inflow = Number(row.inflow ?? 0);
                        const outflow = Number(row.outflow ?? 0);
                        const net = Number(row.netCashFlow ?? inflow - outflow);
                        return (
                          <div className="min-w-[200px] rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-xl px-3.5 py-2.5 text-xs space-y-1">
                            <p className="font-semibold text-slate-900 dark:text-white pb-1 border-b border-slate-100 dark:border-slate-800">
                              {label} Cash Flow
                            </p>
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-500">Inflow</span>
                              <strong className="text-emerald-600">{formatCurrency(inflow, currency)}</strong>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-slate-500">Outflow</span>
                              <strong className="text-rose-600">{formatCurrency(outflow, currency)}</strong>
                            </div>
                            <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <span className="text-slate-600 font-medium">Net Cash Flow</span>
                              <strong className={net >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                {formatCurrency(net, currency)}
                              </strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="inflow"
                      name="Cash Inflow"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                    <Bar
                      dataKey="outflow"
                      name="Cash Outflow"
                      fill="#f43f5e"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={!reduced}
                    />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AnimatedCard>
      )}

      {/* Report Table */}
      <AnimatedCard
        hoverable
        className={`p-6 transition-opacity duration-200 ${
          loading && report ? 'opacity-65' : 'opacity-100'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h2 className="text-lg font-bold">{report?.title || 'Financial Report'}</h2>
          {report?.summary && (
            <div className="flex flex-wrap gap-4 text-xs">
              {Object.entries(report.summary).map(([k, v]) => (
                <div key={k}>
                  <span className="text-slate-400 capitalize mr-1">
                    {k.replace(/([A-Z])/g, ' $1')}:
                  </span>
                  <strong className="tabular-nums">
                    {typeof v === 'number' && !k.toLowerCase().includes('count')
                      ? formatCurrency(v, currency)
                      : v}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {loading && !report ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <tbody>
                <TableSkeleton rows={6} columns={5} />
              </tbody>
            </table>
          </div>
        ) : !report?.rows.length ? (
          <EmptyState
            icon={FileBarChart2}
            title="No records for this period"
            description="Adjust the reporting year, granularity, or custom date filter to view ledger activity."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 border-b border-slate-100 dark:border-slate-700">
                <tr>
                  {(report?.columns || []).map((col) => (
                    <th key={col} className="px-4 py-3 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.rows.map((row, i) => (
                  <tr
                    key={i}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {Object.entries(row).map(([cellKey, val]) => (
                      <td key={cellKey} className="px-4 py-3 tabular-nums">
                        {typeof val === 'number'
                          ? CURRENCY_KEYS.has(cellKey)
                            ? formatCurrency(val, currency)
                            : val.toLocaleString('en-IN')
                          : String(val ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AnimatedCard>
    </AnimatedPage>
  );
};
