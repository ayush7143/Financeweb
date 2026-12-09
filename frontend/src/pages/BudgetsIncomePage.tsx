import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, PiggyBank, TrendingUp } from 'lucide-react';
import { budgetService, incomeService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PermissionGate } from '../components/ui/PermissionGate';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionLoader } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatCurrency, formatDate } from '../utils/format';

export const BudgetsIncomePage: React.FC = () => {
  const { activeOrganization, hasPermission } = useAuth();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [budgets, setBudgets] = useState<
    Array<{
      _id: string;
      name: string;
      category: string;
      periodType: string;
      allocatedAmount: number;
      actualAmount: number;
      variance: number;
      utilizationPercent: number;
      isOverBudget: boolean;
    }>
  >([]);
  const [incomes, setIncomes] = useState<
    Array<{
      _id: string;
      incomeNumber: string;
      date: string;
      source: string;
      category: string;
      baseCurrencyAmount: number;
      status: string;
    }>
  >([]);

  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showIncomeModal, setShowIncomeModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteBudgetTarget, setDeleteBudgetTarget] = useState<{ _id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [budgetForm, setBudgetForm] = useState({
    name: '',
    fiscalYear: String(new Date().getFullYear()),
    periodType: 'yearly',
    category: 'Software/Licenses',
    allocatedAmount: '',
    alertThresholdPercent: '80',
  });

  const [incomeForm, setIncomeForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    source: '',
    category: 'Recurring Revenue',
    originalAmount: '',
    gstAmount: '0',
    paymentMethod: 'Bank Transfer',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [bResp, iResp] = await Promise.all([
        hasPermission('budgets:read') ? budgetService.list() : Promise.resolve({ data: { data: [] } }),
        hasPermission('income:read') ? incomeService.list({ limit: 50 }) : Promise.resolve({ data: { data: [] } }),
      ]);
      setBudgets(bResp.data.data || []);
      setIncomes(iResp.data.data || []);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [hasPermission, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return (
    <AnimatedPage className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Budgets & Revenue Ledger</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitor live Budget vs Actual variance alongside recorded income streams.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PermissionGate permission="budgets:create">
              <button
                onClick={() => setShowBudgetModal(true)}
                className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" /> Set Budget
              </button>
            </PermissionGate>
            <PermissionGate permission="income:create">
              <button
                onClick={() => setShowIncomeModal(true)}
                className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" /> Record Income
              </button>
            </PermissionGate>
          </div>
        </div>

        {loadError && !loading && (
          <ErrorStateBanner title="Could not load budgets and income" message={loadError} onRetry={loadAll} />
        )}

        {loading ? (
          <SectionLoader label="Loading budget allocations..." />
        ) : budgets.length === 0 ? (
          <EmptyState
            icon={PiggyBank}
            title="No budgets configured"
            description="Allocate departmental or category budgets to track live spending thresholds and variance alerts."
            actionLabel="Set Budget"
            onAction={() => setShowBudgetModal(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {budgets.map((b) => (
              <AnimatedCard
                key={b._id}
                hoverable
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-semibold text-sm">{b.name}</h3>
                    <p className="text-xs text-slate-500">
                      {b.category} • {b.periodType}
                    </p>
                  </div>
                  <PermissionGate permission="budgets:delete">
                    <button
                      onClick={() => setDeleteBudgetTarget({ _id: b._id, name: b.name })}
                      aria-label={`Delete budget ${b.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </PermissionGate>
                </div>
                <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${b.isOverBudget ? 'bg-rose-600' : 'bg-emerald-600'}`}
                    style={{ width: `${Math.min(100, b.utilizationPercent)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs">
                  <span>Actual: {formatCurrency(b.actualAmount, currency)}</span>
                  <span className="font-semibold">
                    Limit: {formatCurrency(b.allocatedAmount, currency)}
                  </span>
                </div>
              </AnimatedCard>
            ))}
          </div>
        )}
      </section>

      <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
        <h2 className="text-sm font-semibold mb-4">Income Entries</h2>
        {!loading && incomes.length === 0 ? (
          <EmptyState
            icon={TrendingUp}
            title="No income entries yet"
            description="Record customer retainers, recurring subscriptions, or non-operating revenue inflows."
            actionLabel="Record Income"
            onAction={() => setShowIncomeModal(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-2 text-left">Income #</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Source</th>
                  <th className="py-2 text-left">Category</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {incomes.map((inc) => (
                  <tr key={inc._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 font-mono font-semibold">{inc.incomeNumber}</td>
                    <td className="py-2.5">{formatDate(inc.date)}</td>
                    <td className="py-2.5 font-medium">{inc.source}</td>
                    <td className="py-2.5">{inc.category}</td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600">
                      {formatCurrency(inc.baseCurrencyAmount, currency)}
                    </td>
                    <td className="py-2.5 text-right">
                      <StatusBadge status={inc.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AnimatedCard>

      <Modal open={showBudgetModal} onClose={() => setShowBudgetModal(false)} title="Create Budget" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            try {
              await budgetService.create({
                ...budgetForm,
                fiscalYear: Number(budgetForm.fiscalYear),
                allocatedAmount: Number(budgetForm.allocatedAmount),
                alertThresholdPercent: Number(budgetForm.alertThresholdPercent),
              });
              showToast('Budget created', 'success');
              setShowBudgetModal(false);
              loadAll();
            } catch (err) {
              showToast(extractErrorMessage(err), 'error');
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-3"
        >
          <FormField label="Budget Name" required>
            <input
              required
              placeholder="e.g. Cloud Infrastructure FY26"
              value={budgetForm.name}
              onChange={(e) => setBudgetForm({ ...budgetForm, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Category" required>
            <input
              required
              placeholder="Software/Licenses"
              value={budgetForm.category}
              onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Allocated Amount" required>
            <input
              required
              type="number"
              min="1"
              placeholder="500000"
              value={budgetForm.allocatedAmount}
              onChange={(e) => setBudgetForm({ ...budgetForm, allocatedAmount: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <SubmitButton loading={submitting} label="Save Budget" loadingLabel="Saving..." className="w-full" />
        </form>
      </Modal>

      <Modal open={showIncomeModal} onClose={() => setShowIncomeModal(false)} title="Record Income" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            try {
              await incomeService.create({
                ...incomeForm,
                originalAmount: Number(incomeForm.originalAmount),
                gstAmount: Number(incomeForm.gstAmount),
              });
              showToast('Income recorded', 'success');
              setShowIncomeModal(false);
              loadAll();
            } catch (err) {
              showToast(extractErrorMessage(err), 'error');
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-3"
        >
          <FormField label="Date" required>
            <input
              type="date"
              required
              value={incomeForm.date}
              onChange={(e) => setIncomeForm({ ...incomeForm, date: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Revenue Source" required>
            <input
              required
              placeholder="Enterprise Subscription"
              value={incomeForm.source}
              onChange={(e) => setIncomeForm({ ...incomeForm, source: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Category" required>
            <input
              required
              placeholder="Recurring Revenue"
              value={incomeForm.category}
              onChange={(e) => setIncomeForm({ ...incomeForm, category: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Amount Received" required>
            <input
              required
              type="number"
              step="0.01"
              min="1"
              placeholder="0.00"
              value={incomeForm.originalAmount}
              onChange={(e) => setIncomeForm({ ...incomeForm, originalAmount: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <SubmitButton loading={submitting} label="Save Income" loadingLabel="Saving..." className="w-full" />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteBudgetTarget)}
        title="Delete Budget"
        message={deleteBudgetTarget ? `Delete budget "${deleteBudgetTarget.name}"?` : ''}
        confirmLabel="Delete Budget"
        danger
        loading={deleting}
        onConfirm={async () => {
          if (!deleteBudgetTarget) return;
          setDeleting(true);
          try {
            await budgetService.delete(deleteBudgetTarget._id);
            showToast('Budget deleted', 'success');
            setDeleteBudgetTarget(null);
            loadAll();
          } catch (err) {
            showToast(extractErrorMessage(err), 'error');
          } finally {
            setDeleting(false);
          }
        }}
        onCancel={() => setDeleteBudgetTarget(null)}
      />
    </AnimatedPage>
  );
};
