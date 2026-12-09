import React from 'react';
import { formatCurrency } from '../../utils/format';

export interface RechartsPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

export interface CustomTooltipBaseProps {
  active?: boolean;
  payload?: RechartsPayloadEntry[];
  label?: string | number;
  currency?: string;
}

export function formatCompactCurrency(value: number, currency = 'INR'): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;

  if (currency === 'INR') {
    if (abs >= 10_000_000) return `${sign}${symbol}${(abs / 10_000_000).toFixed(1)}Cr`;
    if (abs >= 100_000) return `${sign}${symbol}${(abs / 100_000).toFixed(1)}L`;
    if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(0)}K`;
    return `${sign}${symbol}${abs.toFixed(0)}`;
  }

  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(0)}K`;
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

const ChartTooltipShell: React.FC<{
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <div
    role="status"
    className="min-w-[205px] max-w-[270px] rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200/90 dark:border-slate-700/80 shadow-xl px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 transition-opacity duration-150"
  >
    <div className="pb-1.5 mb-2 border-b border-slate-100 dark:border-slate-800">
      <p className="font-semibold text-slate-900 dark:text-white truncate">{title}</p>
      {subtitle && <p className="text-[10px] text-slate-400 truncate mt-0.5">{subtitle}</p>}
    </div>
    <div className="space-y-1.5 tabular-nums">{children}</div>
  </div>
);

const MetricRow: React.FC<{
  dotColor?: string;
  label: string;
  value: string;
  valueClassName?: string;
}> = ({ dotColor, label, value, valueClassName = 'font-semibold text-slate-900 dark:text-white' }) => (
  <div className="flex items-center justify-between gap-4">
    <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 truncate">
      {dotColor && (
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
          aria-hidden="true"
        />
      )}
      <span className="truncate">{label}</span>
    </span>
    <span className={valueClassName}>{value}</span>
  </div>
);

export const IncomeVsExpensesTooltip: React.FC<CustomTooltipBaseProps> = ({
  active,
  payload,
  label,
  currency = 'INR',
}) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload || {};
  const income = Number(row.income ?? payload.find((p) => p.dataKey === 'income')?.value ?? 0);
  const expenses = Number(row.expenses ?? payload.find((p) => p.dataKey === 'expenses')?.value ?? 0);
  const net = income - expenses;

  return (
    <ChartTooltipShell title={String(label || 'Month')} subtitle="Monthly accrual breakdown">
      <MetricRow dotColor="#059669" label="Income" value={formatCurrency(income, currency)} />
      <MetricRow dotColor="#f43f5e" label="Expenses" value={formatCurrency(expenses, currency)} />
      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <MetricRow
          label="Net Difference"
          value={`${net >= 0 ? '+' : ''}${formatCurrency(net, currency)}`}
          valueClassName={`font-bold ${
            net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        />
      </div>
    </ChartTooltipShell>
  );
};

export const CategoryBreakdownTooltip: React.FC<
  CustomTooltipBaseProps & { totalExpenses: number }
> = ({ active, payload, currency = 'INR', totalExpenses }) => {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  const category = String(item.name || item.payload?.category || 'Category');
  const amount = Number(item.value ?? 0);
  const pct = totalExpenses > 0 ? ((amount / totalExpenses) * 100).toFixed(1) : '0.0';
  const color = item.color || (item.payload?.fill as string) || '#059669';

  return (
    <ChartTooltipShell title={category} subtitle="Expense category share">
      <MetricRow dotColor={color} label="Category Spend" value={formatCurrency(amount, currency)} />
      <MetricRow label="Share of Total" value={`${pct}%`} />
      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <MetricRow label="Total Expenses" value={formatCurrency(totalExpenses, currency)} />
      </div>
    </ChartTooltipShell>
  );
};

export const ProfitTrendTooltip: React.FC<CustomTooltipBaseProps> = ({
  active,
  payload,
  label,
  currency = 'INR',
}) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload || {};
  const income = Number(row.income ?? 0);
  const expenses = Number(row.expenses ?? 0);
  const netProfit = Number(row.netProfit ?? income - expenses);

  return (
    <ChartTooltipShell title={String(label || 'Month')} subtitle="Operating performance">
      <MetricRow dotColor="#059669" label="Income" value={formatCurrency(income, currency)} />
      <MetricRow dotColor="#f43f5e" label="Expenses" value={formatCurrency(expenses, currency)} />
      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <MetricRow
          dotColor="#0284c7"
          label="Net Profit"
          value={`${netProfit >= 0 ? '+' : ''}${formatCurrency(netProfit, currency)}`}
          valueClassName={`font-bold ${
            netProfit >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          }`}
        />
      </div>
    </ChartTooltipShell>
  );
};

export const BudgetActualTooltip: React.FC<CustomTooltipBaseProps> = ({
  active,
  payload,
  label,
  currency = 'INR',
}) => {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload || {};
  const allocated = Number(row.allocatedAmount ?? row.allocated ?? 0);
  const actual = Number(row.actualAmount ?? row.actual ?? 0);
  const remaining = allocated - actual;
  const utilization = allocated > 0 ? ((actual / allocated) * 100).toFixed(1) : '0.0';
  const isOver = actual > allocated;

  return (
    <ChartTooltipShell
      title={String(row.name || label || 'Budget')}
      subtitle={row.category ? `Category: ${String(row.category)}` : 'Budget utilization'}
    >
      <MetricRow dotColor="#2563eb" label="Allocated" value={formatCurrency(allocated, currency)} />
      <MetricRow
        dotColor={isOver ? '#e11d48' : '#059669'}
        label="Actual Spend"
        value={formatCurrency(actual, currency)}
      />
      <MetricRow
        label={isOver ? 'Overrun' : 'Remaining'}
        value={
          isOver
            ? `Over by ${formatCurrency(Math.abs(remaining), currency)}`
            : formatCurrency(remaining, currency)
        }
        valueClassName={`font-semibold ${
          isOver ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
        }`}
      />
      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <MetricRow
          label="Utilization"
          value={`${utilization}%`}
          valueClassName={`font-bold ${
            isOver ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
          }`}
        />
      </div>
    </ChartTooltipShell>
  );
};

export const PaymentStatusTooltip: React.FC<
  CustomTooltipBaseProps & { totalCount: number; totalAmount: number }
> = ({ active, payload, currency = 'INR', totalCount, totalAmount }) => {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  const row = entry.payload || {};
  const status = String(entry.name || row.name || 'Status');
  const count = Number(row.value ?? entry.value ?? 0);
  const amount = Number(row.amount ?? 0);
  const pct = totalCount > 0 ? ((count / totalCount) * 100).toFixed(1) : '0.0';
  const color = String(row.color || entry.color || '#059669');

  return (
    <ChartTooltipShell title={status} subtitle="Payment status breakdown">
      <MetricRow dotColor={color} label="Transactions" value={`${count} (${pct}%)`} />
      <MetricRow label="Status Amount" value={formatCurrency(amount, currency)} />
      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
        <MetricRow label={`Total (${totalCount})`} value={formatCurrency(totalAmount, currency)} />
      </div>
    </ChartTooltipShell>
  );
};
