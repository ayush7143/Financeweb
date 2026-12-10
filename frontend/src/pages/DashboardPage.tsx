import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Clock,
  Wallet,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
  PieChart as PieIcon,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  Activity,
  Plus,
} from 'lucide-react';
import {
  dashboardService,
  aiService,
  budgetService,
  invoiceService,
  paymentService,
  auditService,
} from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate } from '../utils/format';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DashboardSkeleton } from '../components/ui/Loaders';
import { PersonalDashboardView } from '../components/dashboard/PersonalDashboardView';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import {
  AnimatedPage,
  AnimatedCard,
  AnimatedNumber,
  HoverSlideLink,
  staggerContainer,
} from '../components/motion/MotionPrimitives';
import {
  formatCompactCurrency,
  IncomeVsExpensesTooltip,
  ProfitTrendTooltip,
  BudgetActualTooltip,
} from '../components/charts/ChartTooltip';
import {
  InteractiveDoughnutChart,
  type DoughnutSegmentDatum,
} from '../components/charts/InteractiveDoughnutChart';

const CHART_COLORS = ['#059669', '#2563eb', '#6366f1', '#f59e0b', '#ec4899', '#0ea5e9'];

const PAYMENT_STATUS_COLORS: Record<string, string> = {
  Completed: '#059669',
  Pending: '#f59e0b',
  Processing: '#0284c7',
  Initiated: '#6366f1',
  Failed: '#e11d48',
  Cancelled: '#94a3b8',
  Reversed: '#f43f5e',
};

interface DashboardSummary {
  kpis: {
    totalExpenses: number;
    monthlyExpenses: number;
    yearlyExpenses: number;
    pendingApprovalsCount: number;
    pendingApprovalsAmount: number;
    approvedExpensesCount: number;
    approvedExpensesAmount: number;
    rejectedExpensesCount: number;
    rejectedExpensesAmount: number;
    vendorPayments: number;
    employeeReimbursements: number;
    salaryExpenses: number;
    totalIncome: number;
    netProfitLoss: number;
    outstandingPayables: number;
    outstandingReceivables: number;
  };
  cashFlow: {
    inflow: number;
    outflow: number;
    netCashFlow: number;
  };
  categoryBreakdown: Array<{ category: string; amount: number }>;
  monthlyTrend: Array<{ name: string; income: number; expenses: number; netProfit: number }>;
  recentTransactions: Array<{
    id: string;
    reference: string;
    type: string;
    subType: string;
    party: string;
    category: string;
    amount: number;
    date: string;
    approvalStatus: string;
  }>;
  pendingApprovalQueue: Array<{
    _id: string;
    entityNumber: string;
    entityType: string;
    amount: number;
    status: string;
    requestedBy?: { name: string };
  }>;
}

export const DashboardPage: React.FC = () => {
  const {
    user,
    activeOrganizationId,
    activeOrganization,
    activeWorkspaceType,
    subscription,
    hasPermission,
  } = useAuth();
  const isPersonalWorkspace =
    (activeWorkspaceType || activeOrganization?.workspaceType) === 'personal';
  const reduced = useReducedMotion();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [budgets, setBudgets] = useState<
    Array<{
      _id: string;
      name: string;
      category: string;
      allocatedAmount: number;
      actualAmount: number;
      utilizationPercent: number;
      isOverBudget: boolean;
      isNearThreshold: boolean;
    }>
  >([]);
  const [upcomingInvoices, setUpcomingInvoices] = useState<
    Array<{ _id: string; invoiceNumber: string; partyName: string; dueDate: string; balanceDue: number; status: string }>
  >([]);
  const [paymentDist, setPaymentDist] = useState<
    Array<{ name: string; value: number; amount: number; color: string }>
  >([]);
  const [activities, setActivities] = useState<
    Array<{ _id: string; action: string; module: string; recordRef?: string; createdAt: string }>
  >([]);
  const [forecast, setForecast] = useState<Array<{ month: string; predictedAmount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        year,
        ...(month ? { month } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      };

      const [sumRes, budRes, invRes, payRes, audRes, fcastRes] = await Promise.all([
        dashboardService.summary(params),
        hasPermission('budgets:read')
          ? budgetService.list({ fiscalYear: year }).catch(() => ({ data: { data: [] } }))
          : Promise.resolve({ data: { data: [] } }),
        !isPersonalWorkspace && hasPermission('invoices:read')
          ? invoiceService.list({ limit: 50 }).catch(() => ({ data: { data: [] } }))
          : Promise.resolve({ data: { data: [] } }),
        !isPersonalWorkspace && hasPermission('payments:read')
          ? paymentService.list({ limit: 100 }).catch(() => ({ data: { data: [] } }))
          : Promise.resolve({ data: { data: [] } }),
        !isPersonalWorkspace && hasPermission('audit:read')
          ? auditService.list({ limit: 6 }).catch(() => ({ data: { data: [] } }))
          : Promise.resolve({ data: { data: [] } }),
        hasPermission('reports:read')
          ? aiService.forecast(3).catch(() => ({ data: { data: { forecast: [] } } }))
          : Promise.resolve({ data: { data: { forecast: [] } } }),
      ]);

      setData(sumRes.data.data as DashboardSummary);
      setBudgets(budRes.data.data || []);
      const invs = (invRes.data.data || []) as Array<{
        _id: string;
        invoiceNumber: string;
        partyName: string;
        dueDate: string;
        balanceDue: number;
        status: string;
      }>;
      setUpcomingInvoices(
        invs.filter((i) => ['Issued', 'Partially Paid', 'Overdue'].includes(i.status)).slice(0, 5)
      );

      const pays = (payRes.data.data || []) as Array<{ status: string; baseCurrencyAmount?: number }>;
      const statusBuckets = new Map<string, { value: number; amount: number }>();
      pays.forEach((p) => {
        const curr = statusBuckets.get(p.status) || { value: 0, amount: 0 };
        statusBuckets.set(p.status, {
          value: curr.value + 1,
          amount: curr.amount + Number(p.baseCurrencyAmount || 0),
        });
      });
      setPaymentDist(
        Array.from(statusBuckets.entries()).map(([name, agg], idx) => ({
          name,
          value: agg.value,
          amount: Number(agg.amount.toFixed(2)),
          color: PAYMENT_STATUS_COLORS[name] || CHART_COLORS[idx % CHART_COLORS.length],
        }))
      );

      setActivities(audRes.data.data || []);
      setForecast(fcastRes.data.data?.forecast || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load dashboard'));
    } finally {
      setLoading(false);
    }
  }, [year, month, startDate, endDate, activeOrganizationId, isPersonalWorkspace, hasPermission]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    try {
      const resp = await aiService.ask(aiQuestion.trim());
      setAiAnswer(resp.data.data.answer);
    } catch (err) {
      setAiAnswer(extractErrorMessage(err));
    } finally {
      setAiLoading(false);
    }
  };

  const budgetUtilization = useMemo(() => {
    if (!budgets.length) return 0;
    const allocated = budgets.reduce((s, b) => s + (b.allocatedAmount || 0), 0);
    const actual = budgets.reduce((s, b) => s + (b.actualAmount || 0), 0);
    return allocated > 0 ? Number(((actual / allocated) * 100).toFixed(1)) : 0;
  }, [budgets]);

  const budgetAlerts = useMemo(
    () => budgets.filter((b) => b.isOverBudget || b.isNearThreshold),
    [budgets]
  );

  const totalCategorySpend = useMemo(
    () => (data?.categoryBreakdown || []).reduce((sum, c) => sum + (c.amount || 0), 0),
    [data?.categoryBreakdown]
  );

  const totalPaymentCount = useMemo(
    () => paymentDist.reduce((sum, p) => sum + p.value, 0),
    [paymentDist]
  );

  const totalPaymentAmount = useMemo(
    () => paymentDist.reduce((sum, p) => sum + p.amount, 0),
    [paymentDist]
  );

  const hasOverrunBudgets = useMemo(
    () => budgets.some((b) => b.isOverBudget || b.actualAmount > b.allocatedAmount),
    [budgets]
  );

  const categorySegments = useMemo<DoughnutSegmentDatum[]>(() => {
    const breakdown = data?.categoryBreakdown || [];
    return breakdown.map((cat, idx) => {
      const pct = totalCategorySpend > 0 ? ((cat.amount / totalCategorySpend) * 100).toFixed(1) : '0.0';
      return {
        name: cat.category,
        value: cat.amount,
        amount: cat.amount,
        color: CHART_COLORS[idx % CHART_COLORS.length],
        tooltipSubtitle: 'Expense category share',
        tooltipRows: [
          { label: 'Category Spend', value: formatCurrency(cat.amount, currency), emphasize: true },
          { label: 'Share of Total', value: `${pct}%` },
        ],
        tooltipFooter: {
          label: 'Total Expenses',
          value: formatCurrency(totalCategorySpend, currency),
        },
        legendRightText: `${pct}% • ${formatCurrency(cat.amount, currency)}`,
      };
    });
  }, [data?.categoryBreakdown, totalCategorySpend, currency]);

  const paymentSegments = useMemo<DoughnutSegmentDatum[]>(() => {
    return paymentDist.map((st) => {
      const pct = totalPaymentCount > 0 ? ((st.value / totalPaymentCount) * 100).toFixed(1) : '0.0';
      return {
        name: st.name,
        value: st.value,
        amount: st.amount,
        color: st.color,
        tooltipSubtitle: 'Payment status breakdown',
        tooltipRows: [
          { label: 'Transactions', value: `${st.value}` },
          { label: 'Share of Txns', value: `${pct}%` },
          { label: 'Status Amount', value: formatCurrency(st.amount, currency), emphasize: true },
        ],
        tooltipFooter: {
          label: `Total (${totalPaymentCount} txns)`,
          value: formatCurrency(totalPaymentAmount, currency),
        },
        legendRightText: `${st.value} (${pct}%) • ${formatCurrency(st.amount, currency)}`,
      };
    });
  }, [paymentDist, totalPaymentCount, totalPaymentAmount, currency]);

  if (loading && !data) return <DashboardSkeleton />;

  if (isPersonalWorkspace) {
    return (
      <PersonalDashboardView
        userName={user?.name}
        workspaceName={activeOrganization?.name || 'Personal Finance'}
        currency={currency}
        greeting={greeting}
        year={year}
        month={month}
        startDate={startDate}
        endDate={endDate}
        onYearChange={setYear}
        onMonthChange={setMonth}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onRefresh={loadSummary}
        loading={loading}
        error={error}
        data={data}
        budgets={budgets}
        budgetUtilization={budgetUtilization}
        categorySegments={categorySegments}
        totalCategorySpend={totalCategorySpend}
        forecast={forecast}
        subscription={subscription}
        canCreateExpense={hasPermission('expenses:create')}
        canCreateIncome={hasPermission('income:create')}
        aiQuestion={aiQuestion}
        aiAnswer={aiAnswer}
        aiLoading={aiLoading}
        onAiQuestionChange={setAiQuestion}
        onAskAi={handleAskAi}
      />
    );
  }

  const kpis = data?.kpis;
  const profitMargin =
    kpis && kpis.totalIncome > 0
      ? `${(((kpis.netProfitLoss || 0) / kpis.totalIncome) * 100).toFixed(1)}% margin`
      : 'No revenue recorded';

  return (
    <AnimatedPage className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {new Intl.DateTimeFormat('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }).format(new Date())}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            {greeting}, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live financial overview for <strong>{activeOrganization?.name || 'Workspace'}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Fiscal Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            {[0, 1, 2, 3].map((offset) => {
              const y = new Date().getFullYear() - offset;
              return (
                <option key={y} value={y}>
                  FY {y}
                </option>
              );
            })}
          </select>

          <select
            aria-label="Month Filter"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            <option value="">All Months</option>
            {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
              (m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              )
            )}
          </select>

          <input
            type="date"
            aria-label="Start Date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <input
            type="date"
            aria-label="End Date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />

          {hasPermission('expenses:create') && (
            <Link
              to="/expenses?action=new"
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hover-slide-text">Expense</span>
            </Link>
          )}

          <button
            type="button"
            onClick={loadSummary}
            aria-label="Refresh dashboard"
            className="btn-wave btn-wave-secondary h-9 w-9 flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
          </button>
        </div>
      </div>

      {error && <ErrorStateBanner message={error} onRetry={loadSummary} />}

      {/* 8 Financial Overview Cards */}
      {kpis && (
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <KpiCard
            title="Total Income"
            numericValue={kpis.totalIncome}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle="Received & confirmed revenue"
            icon={TrendingUp}
            tone="emerald"
          />
          <KpiCard
            title="Total Expenses"
            numericValue={kpis.totalExpenses}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`This month: ${formatCurrency(kpis.monthlyExpenses, currency)}`}
            icon={TrendingDown}
            tone="rose"
          />
          <KpiCard
            title="Net Profit & Loss"
            numericValue={kpis.netProfitLoss}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={profitMargin}
            icon={Wallet}
            tone={kpis.netProfitLoss >= 0 ? 'emerald' : 'rose'}
          />
          <KpiCard
            title="Net Cash Flow"
            numericValue={data?.cashFlow.netCashFlow || 0}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`In ${formatCurrency(data?.cashFlow.inflow, currency)} • Out ${formatCurrency(data?.cashFlow.outflow, currency)}`}
            icon={ArrowUpRight}
            tone={(data?.cashFlow.netCashFlow || 0) >= 0 ? 'emerald' : 'amber'}
          />
          <KpiCard
            title="Accounts Payable"
            numericValue={kpis.outstandingPayables}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`Vendor spend: ${formatCurrency(kpis.vendorPayments, currency)}`}
            icon={Building2}
            tone="amber"
          />
          <KpiCard
            title="Accounts Receivable"
            numericValue={kpis.outstandingReceivables}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle="Open customer invoice dues"
            icon={ArrowDownLeft}
            tone="indigo"
          />
          <KpiCard
            title="Pending Approvals"
            numericValue={kpis.pendingApprovalsAmount}
            formatter={(v) => formatCurrency(v, currency)}
            subtitle={`${kpis.pendingApprovalsCount} request(s) awaiting review`}
            icon={Clock}
            tone="amber"
          />
          <KpiCard
            title="Budget Utilization"
            numericValue={budgetUtilization}
            formatter={(v) => `${v.toFixed(1)}%`}
            subtitle={`${budgets.length} active budget(s) • ${budgetAlerts.length} alert(s)`}
            icon={PieIcon}
            tone={budgetUtilization > 90 ? 'rose' : 'indigo'}
          />
        </motion.div>
      )}

      {/* Charts Row 1: Income vs Expenses & Expense Category Breakdown */}
      <div
        className={`grid grid-cols-1 xl:grid-cols-3 gap-6 transition-opacity duration-200 ${
          loading ? 'opacity-65' : 'opacity-100'
        }`}
      >
        <AnimatedCard hoverable className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Income vs Expenses ({year})
              </h2>
              <p className="text-[11px] text-slate-500">Monthly accrual inflow &amp; spend comparison</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Expenses
              </span>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlyTrend || []} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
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
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 6 }}
                  allowEscapeViewBox={{ x: false, y: false }}
                  content={<IncomeVsExpensesTooltip currency={currency} />}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar
                  dataKey="income"
                  name="Income"
                  fill="#059669"
                  radius={[5, 5, 0, 0]}
                  activeBar={{ fill: '#047857' }}
                  isAnimationActive={!reduced}
                  animationDuration={450}
                />
                <Bar
                  dataKey="expenses"
                  name="Expenses"
                  fill="#f43f5e"
                  radius={[5, 5, 0, 0]}
                  activeBar={{ fill: '#e11d48' }}
                  isAnimationActive={!reduced}
                  animationDuration={450}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AnimatedCard>

        <AnimatedCard hoverable className="p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Expense Category Breakdown
            </h2>
            <p className="text-[11px] text-slate-500">Proportional share across expense categories</p>
          </div>
          {categorySegments.length ? (
            <InteractiveDoughnutChart
              ariaLabel="Expense Category Breakdown Doughnut Chart"
              segments={categorySegments}
              centerLabel="Total Expenses"
              centerValue={formatCompactCurrency(totalCategorySpend, currency)}
              innerRadius={56}
              outerRadius={82}
              chartHeightClass="h-52"
            />
          ) : (
            <div className="h-72 flex items-center justify-center">
              <EmptyState
                icon={PieIcon}
                title="No categorized expenses"
                description="Expenses recorded in the selected date window will appear here."
              />
            </div>
          )}
        </AnimatedCard>
      </div>

      {/* Charts Row 2: Monthly Financial Performance, Budget vs Actual, Payment Distribution */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-3 gap-6 transition-opacity duration-200 ${
          loading ? 'opacity-65' : 'opacity-100'
        }`}
      >
        <AnimatedCard hoverable className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-0.5">
            Monthly Net Profit Trend
          </h2>
          <p className="text-[11px] text-slate-500 mb-3">Net operating margin progression</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.monthlyTrend || []}>
                <defs>
                  <linearGradient id="netProfitGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={50}
                  tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  content={<ProfitTrendTooltip currency={currency} />}
                />
                <Area
                  type="monotone"
                  dataKey="netProfit"
                  name="Net Profit"
                  stroke="#059669"
                  strokeWidth={2.25}
                  fill="url(#netProfitGradient)"
                  dot={{ r: 2, fill: '#059669' }}
                  activeDot={{ r: 5, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                  isAnimationActive={!reduced}
                  animationDuration={500}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </AnimatedCard>

        <AnimatedCard hoverable className="p-5">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-0.5">
                Budget vs Actual
              </h2>
              <p className="text-[11px] text-slate-500">Allocated limits vs actual spend</p>
            </div>
            {hasOverrunBudgets && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                <AlertTriangle className="w-3 h-3" /> Overrun
              </span>
            )}
          </div>
          {budgets.length ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgets.slice(0, 5)} barGap={3}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    width={50}
                    tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)', radius: 4 }}
                    allowEscapeViewBox={{ x: false, y: false }}
                    content={<BudgetActualTooltip currency={currency} />}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                  <Bar
                    dataKey="allocatedAmount"
                    name="Budget"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduced}
                    animationDuration={450}
                  />
                  <Bar
                    dataKey="actualAmount"
                    name="Actual"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduced}
                    animationDuration={450}
                  >
                    {budgets.slice(0, 5).map((entry, idx) => (
                      <Cell
                        key={entry._id || idx}
                        fill={
                          entry.isOverBudget || entry.actualAmount > entry.allocatedAmount
                            ? '#e11d48'
                            : '#059669'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex items-center justify-center">
              <EmptyState
                icon={PieIcon}
                title={`No budgets for FY ${year}`}
                description="Create category budgets to track utilization and overruns."
              />
            </div>
          )}
        </AnimatedCard>

        <AnimatedCard hoverable className="p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-0.5">
              Payment Status Distribution
            </h2>
            <p className="text-[11px] text-slate-500">Counts &amp; amounts across statuses</p>
          </div>
          {paymentSegments.length ? (
            <InteractiveDoughnutChart
              ariaLabel="Payment Status Distribution Doughnut Chart"
              segments={paymentSegments}
              centerLabel="Total"
              centerValue={`${totalPaymentCount} txns`}
              innerRadius={44}
              outerRadius={68}
              chartHeightClass="h-44"
            />
          ) : (
            <div className="h-60 flex items-center justify-center">
              <EmptyState
                icon={PieIcon}
                title="No payments recorded"
                description="Payment payouts and settlements will display here."
              />
            </div>
          )}
        </AnimatedCard>
      </div>

      {/* Widgets Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <AnimatedCard hoverable className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent Transactions</h2>
            <HoverSlideLink to="/expenses" className="text-xs font-medium text-emerald-600 hover:text-emerald-700">
              View all
            </HoverSlideLink>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-2 text-left">Ref</th>
                  <th className="py-2 text-left">Party / Category</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.recentTransactions || []).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 font-mono font-medium">{tx.reference}</td>
                    <td className="py-2.5">
                      <p className="font-medium">{tx.party}</p>
                      <p className="text-slate-400">{tx.category}</p>
                    </td>
                    <td className="py-2.5 text-slate-500">{formatDate(tx.date)}</td>
                    <td
                      className={`py-2.5 text-right font-semibold ${
                        tx.type === 'income' ? 'text-emerald-600' : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatCurrency(tx.amount, currency)}
                    </td>
                    <td className="py-2.5 text-right">
                      <StatusBadge status={tx.approvalStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AnimatedCard>

        {/* Right Stack: Pending Approvals, Upcoming Payments, Budget Alerts, Activity, AI */}
        <div className="space-y-5">
          <AnimatedCard hoverable className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold">Pending Approvals</h2>
              <HoverSlideLink to="/approvals" className="text-xs text-emerald-600 hover:text-emerald-700 font-medium">
                Queue
              </HoverSlideLink>
            </div>
            <div className="space-y-2">
              {(data?.pendingApprovalQueue || []).length === 0 ? (
                <p className="text-xs text-slate-400">No pending approval items.</p>
              ) : (
                data!.pendingApprovalQueue.slice(0, 4).map((item) => (
                  <div
                    key={item._id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-semibold">{item.entityNumber}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.entityType.toUpperCase()} • {item.requestedBy?.name || 'User'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold">{formatCurrency(item.amount, currency)}</p>
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </AnimatedCard>

          <AnimatedCard hoverable className="p-5">
            <h2 className="text-sm font-semibold mb-3">Upcoming Invoice Dues</h2>
            <div className="space-y-2 text-xs">
              {upcomingInvoices.length === 0 ? (
                <p className="text-slate-400">All invoices settled.</p>
              ) : (
                upcomingInvoices.map((inv) => (
                  <div key={inv._id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <div>
                      <p className="font-semibold">{inv.invoiceNumber}</p>
                      <p className="text-[11px] text-slate-400">
                        {inv.partyName} • Due {formatDate(inv.dueDate)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{formatCurrency(inv.balanceDue, currency)}</p>
                      <StatusBadge status={inv.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </AnimatedCard>

          {budgetAlerts.length > 0 && (
            <AnimatedCard className="p-5 border-amber-200 dark:border-amber-800">
              <div className="flex items-center gap-2 mb-2 text-amber-600">
                <AlertTriangle className="w-4 h-4" />
                <h2 className="text-sm font-semibold">Budget Alerts</h2>
              </div>
              <div className="space-y-2 text-xs">
                {budgetAlerts.map((b) => (
                  <div key={b._id} className="flex justify-between">
                    <span>{b.name}</span>
                    <strong className={b.isOverBudget ? 'text-rose-600' : 'text-amber-600'}>
                      {b.utilizationPercent}%
                    </strong>
                  </div>
                ))}
              </div>
            </AnimatedCard>
          )}

          {forecast.length > 0 && (
            <AnimatedCard hoverable className="p-5">
              <h2 className="text-sm font-semibold mb-2">3-Month Expense Forecast</h2>
              <div className="space-y-1.5 text-xs">
                {forecast.map((f) => (
                  <div key={f.month} className="flex justify-between">
                    <span className="font-mono text-slate-500">{f.month}</span>
                    <strong>{formatCurrency(f.predictedAmount, currency)}</strong>
                  </div>
                ))}
              </div>
            </AnimatedCard>
          )}

          {activities.length > 0 && (
            <AnimatedCard className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-semibold">Recent Activities</h2>
              </div>
              <div className="space-y-2 text-xs">
                {activities.slice(0, 4).map((a) => (
                  <div key={a._id} className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span className="truncate max-w-[190px]">
                      {a.action} {a.recordRef ? `(${a.recordRef})` : ''}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatDate(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            </AnimatedCard>
          )}

          <AnimatedCard hoverable className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-semibold">AI Financial Analyst</h2>
            </div>
            <form onSubmit={handleAskAi} className="flex gap-2">
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask about burn rate, P&L..."
                className="flex-1 h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="btn-wave btn-wave-primary h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {aiLoading ? '...' : 'Ask'}
              </button>
            </form>
            {aiAnswer && (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800 p-3 rounded-xl">
                {aiAnswer}
              </p>
            )}
          </AnimatedCard>
        </div>
      </div>
    </AnimatedPage>
  );
};

const KpiCard: React.FC<{
  title: string;
  numericValue: number;
  formatter: (n: number) => string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'emerald' | 'rose' | 'amber' | 'indigo';
}> = ({ title, numericValue, formatter, subtitle, icon: Icon, tone }) => {
  const toneCls =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
      : tone === 'rose'
        ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
        : tone === 'amber'
          ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
          : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400';

  return (
    <AnimatedCard hoverable className="p-5 flex items-start justify-between">
      <div className="min-w-0 pr-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
        <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-slate-900 dark:text-white">
          <AnimatedNumber value={numericValue} formatter={formatter} />
        </p>
        <p className="text-[11px] text-slate-400 mt-1 truncate">{subtitle}</p>
      </div>
      <div className={`p-2.5 rounded-xl shrink-0 ${toneCls}`}>
        <Icon className="w-5 h-5" />
      </div>
    </AnimatedCard>
  );
};
