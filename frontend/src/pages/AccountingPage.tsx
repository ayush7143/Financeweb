import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, RotateCcw, Play, Trash2, BookOpen, CalendarClock } from 'lucide-react';
import { accountingService, automationService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedCard, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { FormSection, FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionLoader } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatCurrency, formatDate } from '../utils/format';

type TabKey = 'journals' | 'ledger' | 'trial-balance' | 'balance-sheet' | 'accounts' | 'automation';

export const AccountingPage: React.FC = () => {
  const { activeOrganization, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const validTabs: TabKey[] = ['journals', 'ledger', 'trial-balance', 'balance-sheet', 'accounts', 'automation'];
  const paramTab = searchParams.get('tab') as TabKey | null;
  const [tab, setTab] = useState<TabKey>(
    paramTab && validTabs.includes(paramTab) ? paramTab : 'journals'
  );

  useEffect(() => {
    const t = searchParams.get('tab') as TabKey | null;
    if (t && validTabs.includes(t)) {
      setTab(t);
    }
    if (searchParams.get('action') === 'new' && hasPermission('accounting:create')) {
      setShowJournalModal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps
  const [accounts, setAccounts] = useState<Array<{ _id: string; code: string; name: string; type: string; isSystem: boolean }>>([]);
  const [journals, setJournals] = useState<
    Array<{
      _id: string;
      journalNumber: string;
      entryDate: string;
      description: string;
      sourceType: string;
      status: string;
      totalDebit: number;
      totalCredit: number;
      lines: Array<{ accountCode: string; accountName: string; debit: number; credit: number }>;
    }>
  >([]);
  const [ledger, setLedger] = useState<
    Array<{
      journalNumber: string;
      entryDate: string;
      accountCode: string;
      accountName: string;
      description: string;
      debit: number;
      credit: number;
      status: string;
    }>
  >([]);
  const [trialBalance, setTrialBalance] = useState<{
    accounts: Array<{ accountCode: string; accountName: string; accountType: string; totalDebit: number; totalCredit: number; netBalance: number }>;
    totals: { totalDebit: number; totalCredit: number; isBalanced: boolean };
  } | null>(null);
  const [balanceSheet, setBalanceSheet] = useState<{
    assets: Array<{ code: string; name: string; balance: number }>;
    liabilities: Array<{ code: string; name: string; balance: number }>;
    equity: Array<{ code: string; name: string; balance: number }>;
    totals: { totalAssets: number; totalLiabilities: number; totalEquity: number; totalLiabilitiesAndEquity: number; isBalanced: boolean };
  } | null>(null);
  const [recurring, setRecurring] = useState<
    Array<{ _id: string; name: string; templateType: string; frequency: string; nextRunDate: string; isActive: boolean }>
  >([]);

  const [showJournalModal, setShowJournalModal] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [journalError, setJournalError] = useState('');
  const [deleteRecTarget, setDeleteRecTarget] = useState<{ _id: string; name: string } | null>(null);
  const [deletingRec, setDeletingRec] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);

  const [journalForm, setJournalForm] = useState({
    entryDate: new Date().toISOString().slice(0, 10),
    description: '',
    lines: [
      { accountCode: '5000', debit: '1000', credit: '0', memo: '' },
      { accountCode: '1010', debit: '0', credit: '1000', memo: '' },
    ],
  });

  const [recForm, setRecForm] = useState({
    name: '',
    templateType: 'expense' as 'expense' | 'invoice',
    frequency: 'monthly' as 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly',
    nextRunDate: new Date().toISOString().slice(0, 10),
    amount: '10000',
    category: 'Software/Licenses',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [accR, jrnR, ledR, tbR, bsR, recR] = await Promise.all([
        accountingService.accounts(),
        accountingService.journals({ limit: 50 }),
        accountingService.ledger(),
        accountingService.trialBalance(),
        accountingService.balanceSheet(),
        hasPermission('automation:read') ? automationService.listRecurring() : Promise.resolve({ data: { data: [] } }),
      ]);
      setAccounts(accR.data.data || []);
      setJournals(jrnR.data.data || []);
      setLedger(ledR.data.data || []);
      setTrialBalance(tbR.data.data || null);
      setBalanceSheet(bsR.data.data || null);
      setRecurring(recR.data.data || []);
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

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setJournalError('');
    if (Math.abs(debitSum - creditSum) >= 0.01 || debitSum <= 0) {
      setJournalError('Total debits must equal total credits and be greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      await accountingService.postJournal({
        entryDate: journalForm.entryDate,
        description: journalForm.description,
        lines: journalForm.lines.map((l) => ({
          accountCode: l.accountCode,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          memo: l.memo,
        })),
      });
      showToast('Double-entry journal posted', 'success');
      setShowJournalModal(false);
      loadAll();
    } catch (err) {
      const msg = extractErrorMessage(err);
      setJournalError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setSubmitting(true);
    try {
      await accountingService.reverseJournal(reverseTarget, reverseReason);
      showToast('Reversal journal entry posted', 'success');
      setReverseTarget(null);
      setReverseReason('');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const debitSum = journalForm.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const creditSum = journalForm.lines.reduce((s, l) => s + Number(l.credit || 0), 0);

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Double-Entry Accounting & Automation</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable general ledger, trial balance, balance sheet, reversals, and recurring schedules.
          </p>
        </div>
        <div className="flex gap-2">
          <PermissionGate permission="accounting:create">
            <button
              onClick={() => {
                setJournalError('');
                setShowJournalModal(true);
              }}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
            >
              <Plus className="w-4 h-4" />
              <span className="hover-slide-text">Post Journal Entry</span>
            </button>
          </PermissionGate>
        </div>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load accounting data" message={loadError} onRetry={loadAll} />
      )}

      <AnimatedTabs
        layoutId="accounting-tabs"
        activeTab={tab}
        onChange={(next) => {
          setTab(next);
          setSearchParams({ tab: next }, { replace: true });
        }}
        tabs={[
          { id: 'journals', label: 'Journal Entries' },
          { id: 'ledger', label: 'General Ledger' },
          { id: 'trial-balance', label: 'Trial Balance' },
          { id: 'balance-sheet', label: 'Balance Sheet' },
          { id: 'accounts', label: 'Chart of Accounts' },
          { id: 'automation', label: 'Recurring & Automation' },
        ]}
      />

      {loading && <SectionLoader label="Loading ledger and trial balance..." />}

      {/* Journals */}
      {!loading && tab === 'journals' && (
        <div className="space-y-3">
          {journals.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No journal entries yet"
              description="Approved expenses, payments, and manual double-entry journals will appear here."
              actionLabel="Post Journal Entry"
              onAction={() => setShowJournalModal(true)}
            />
          ) : (
            journals.map((j) => (
              <AnimatedCard
                key={j._id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">{j.journalNumber}</span>
                    <StatusBadge status={j.status} />
                    <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {j.sourceType}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-slate-500">{formatDate(j.entryDate)}</span>
                    {j.status === 'Posted' && (
                      <PermissionGate permission="accounting:manage">
                        <button
                          onClick={() => setReverseTarget(j._id)}
                          className="inline-flex items-center gap-1 text-rose-600 hover:underline font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reverse
                        </button>
                      </PermissionGate>
                    )}
                  </div>
                </div>
                <p className="text-xs font-medium">{j.description}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <tr>
                        <th className="py-1 text-left">Account</th>
                        <th className="py-1 text-right">Debit</th>
                        <th className="py-1 text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {j.lines.map((l, idx) => (
                        <tr key={idx}>
                          <td className="py-1">
                            <span className="font-mono text-slate-400 mr-2">{l.accountCode}</span>
                            {l.accountName}
                          </td>
                          <td className="py-1 text-right">{l.debit > 0 ? formatCurrency(l.debit, currency) : '—'}</td>
                          <td className="py-1 text-right">{l.credit > 0 ? formatCurrency(l.credit, currency) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </AnimatedCard>
            ))
          )}
        </div>
      )}

      {/* General Ledger */}
      {!loading && tab === 'ledger' && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-x-auto shadow-card">
          {ledger.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="General ledger is empty"
              description="Post a journal entry or approve financial transactions to populate the general ledger."
            />
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50/90 dark:bg-slate-800/70 text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-left">Journal #</th>
                  <th className="px-4 py-3 text-left">Account</th>
                  <th className="px-4 py-3 text-left">Description</th>
                  <th className="px-4 py-3 text-right">Debit</th>
                  <th className="px-4 py-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ledger.map((l, i) => (
                  <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(l.entryDate)}</td>
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap">{l.journalNumber}</td>
                    <td className="px-4 py-2.5">
                      {l.accountCode} — {l.accountName}
                    </td>
                    <td className="px-4 py-2.5">{l.description}</td>
                    <td className="px-4 py-2.5 text-right">{l.debit > 0 ? formatCurrency(l.debit, currency) : '—'}</td>
                    <td className="px-4 py-2.5 text-right">{l.credit > 0 ? formatCurrency(l.credit, currency) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </AnimatedCard>
      )}

      {/* Trial Balance */}
      {!loading && tab === 'trial-balance' && trialBalance && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 overflow-x-auto shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Trial Balance</h2>
            <StatusBadge status={trialBalance.totals.isBalanced ? 'Approved' : 'Failed'} />
          </div>
          <table className="w-full text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
              <tr>
                <th className="py-2 text-left">Code</th>
                <th className="py-2 text-left">Account</th>
                <th className="py-2 text-left">Type</th>
                <th className="py-2 text-right">Total Debit</th>
                <th className="py-2 text-right">Total Credit</th>
                <th className="py-2 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {trialBalance.accounts.map((a) => (
                <tr key={a.accountCode}>
                  <td className="py-2 font-mono">{a.accountCode}</td>
                  <td className="py-2 font-medium">{a.accountName}</td>
                  <td className="py-2">{a.accountType}</td>
                  <td className="py-2 text-right">{formatCurrency(a.totalDebit, currency)}</td>
                  <td className="py-2 text-right">{formatCurrency(a.totalCredit, currency)}</td>
                  <td className="py-2 text-right font-semibold">{formatCurrency(a.netBalance, currency)}</td>
                </tr>
              ))}
              <tr className="font-bold border-t-2 border-slate-300 dark:border-slate-700">
                <td colSpan={3} className="py-3">Totals</td>
                <td className="py-3 text-right">{formatCurrency(trialBalance.totals.totalDebit, currency)}</td>
                <td className="py-3 text-right">{formatCurrency(trialBalance.totals.totalCredit, currency)}</td>
                <td className="py-3 text-right">
                  {trialBalance.totals.isBalanced ? 'Balanced' : 'Out of Balance'}
                </td>
              </tr>
            </tbody>
          </table>
        </AnimatedCard>
      )}

      {/* Balance Sheet */}
      {!loading && tab === 'balance-sheet' && balanceSheet && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card">
            <h2 className="text-base font-bold">Assets</h2>
            {balanceSheet.assets.map((a) => (
              <div key={a.code} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{a.code} — {a.name}</span>
                <strong>{formatCurrency(a.balance, currency)}</strong>
              </div>
            ))}
            <div className="flex justify-between text-sm font-bold pt-2">
              <span>Total Assets</span>
              <span className="text-emerald-600">{formatCurrency(balanceSheet.totals.totalAssets, currency)}</span>
            </div>
          </AnimatedCard>

          <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card">
            <h2 className="text-base font-bold">Liabilities & Equity</h2>
            {balanceSheet.liabilities.map((l) => (
              <div key={l.code} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{l.code} — {l.name}</span>
                <strong>{formatCurrency(l.balance, currency)}</strong>
              </div>
            ))}
            {balanceSheet.equity.map((e) => (
              <div key={e.code} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{e.code} — {e.name}</span>
                <strong>{formatCurrency(e.balance, currency)}</strong>
              </div>
            ))}
            <div className="flex justify-between text-sm font-bold pt-2">
              <span>Total Liabilities & Equity</span>
              <span className="text-emerald-600">
                {formatCurrency(balanceSheet.totals.totalLiabilitiesAndEquity, currency)}
              </span>
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* Chart of Accounts */}
      {!loading && tab === 'accounts' && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 overflow-x-auto shadow-card">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 text-left">Code</th>
                <th className="py-2 text-left">Name</th>
                <th className="py-2 text-left">Type</th>
                <th className="py-2 text-right">Origin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {accounts.map((a) => (
                <tr key={a._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2 font-mono font-semibold">{a.code}</td>
                  <td className="py-2">{a.name}</td>
                  <td className="py-2">{a.type}</td>
                  <td className="py-2 text-right">{a.isSystem ? 'System' : 'Custom'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AnimatedCard>
      )}

      {/* Recurring & Automation */}
      {!loading && tab === 'automation' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <PermissionGate permission="automation:manage">
              <button
                disabled={runningAuto}
                onClick={async () => {
                  setRunningAuto(true);
                  try {
                    const resp = await automationService.runDue();
                    const s = resp.data.data;
                    showToast(
                      `Automation run: ${s.recurringCreated} recurring, ${s.invoicesMarkedOverdue} overdue, ${s.approvalsEscalated} escalated`,
                      'success'
                    );
                    loadAll();
                  } catch (err) {
                    showToast(extractErrorMessage(err), 'error');
                  } finally {
                    setRunningAuto(false);
                  }
                }}
                className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" /> {runningAuto ? 'Running...' : 'Run Due Automations Now'}
              </button>
            </PermissionGate>
            <PermissionGate permission="automation:create">
              <button
                onClick={() => setShowRecurringModal(true)}
                className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" /> Add Recurring Schedule
              </button>
            </PermissionGate>
          </div>
          <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-2 shadow-card">
            {recurring.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No recurring schedules"
                description="Automate monthly rent expenses, software subscriptions, or recurring customer invoices."
                actionLabel="Add Recurring Schedule"
                onAction={() => setShowRecurringModal(true)}
              />
            ) : (
              recurring.map((r) => (
                <div key={r._id} className="flex items-center justify-between py-2.5 border-b last:border-b-0 border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-slate-500 uppercase">
                      {r.templateType} • {r.frequency} • Next: {formatDate(r.nextRunDate)}
                    </p>
                  </div>
                  <button
                    onClick={() => setDeleteRecTarget({ _id: r._id, name: r.name })}
                    aria-label={`Delete schedule ${r.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </AnimatedCard>
        </div>
      )}

      {/* Post Manual Journal Modal */}
      <Modal open={showJournalModal} onClose={() => setShowJournalModal(false)} title="Post Balanced Journal Entry" size="lg">
        <form onSubmit={handlePostJournal} className="space-y-4">
          {journalError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              {journalError}
            </div>
          )}

          <FormSection title="Header Details">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Entry Date" required>
                <input
                  type="date"
                  required
                  value={journalForm.entryDate}
                  onChange={(e) => setJournalForm({ ...journalForm, entryDate: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Description" required>
                <input
                  required
                  placeholder="Adjustment or accrual memo"
                  value={journalForm.description}
                  onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Journal Lines" description="Total debits must equal total credits">
            <div className="space-y-2">
              {journalForm.lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={line.accountCode}
                    onChange={(e) => {
                      const copy = [...journalForm.lines];
                      copy[idx].accountCode = e.target.value;
                      setJournalForm({ ...journalForm, lines: copy });
                    }}
                    className={selectCls}
                  >
                    {accounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Debit"
                    value={line.debit}
                    onChange={(e) => {
                      const copy = [...journalForm.lines];
                      copy[idx].debit = e.target.value;
                      setJournalForm({ ...journalForm, lines: copy });
                    }}
                    className={inputCls}
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Credit"
                    value={line.credit}
                    onChange={(e) => {
                      const copy = [...journalForm.lines];
                      copy[idx].credit = e.target.value;
                      setJournalForm({ ...journalForm, lines: copy });
                    }}
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  setJournalForm({
                    ...journalForm,
                    lines: [...journalForm.lines, { accountCode: '5000', debit: '0', credit: '0', memo: '' }],
                  })
                }
                className="text-emerald-600 hover:underline font-medium"
              >
                + Add Line
              </button>
              <div className="flex items-center gap-4">
                <span>Total Debit: {formatCurrency(debitSum, currency)}</span>
                <span>Total Credit: {formatCurrency(creditSum, currency)}</span>
                <span className={Math.abs(debitSum - creditSum) < 0.01 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                  {Math.abs(debitSum - creditSum) < 0.01 ? 'Balanced' : 'Unbalanced'}
                </span>
              </div>
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowJournalModal(false)}
              className="px-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <SubmitButton loading={submitting} label="Post Journal" loadingLabel="Posting..." />
          </div>
        </form>
      </Modal>

      {/* Reverse Modal */}
      <Modal open={!!reverseTarget} onClose={() => setReverseTarget(null)} title="Reverse Journal Entry" size="sm">
        <form onSubmit={handleReverse} className="space-y-4">
          <FormField label="Reason for reversal" required>
            <input
              required
              placeholder="Explain why this entry is being reversed"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              className={inputCls}
            />
          </FormField>
          <SubmitButton loading={submitting} label="Post Reversal Entry" loadingLabel="Reversing..." variant="danger" className="w-full" />
        </form>
      </Modal>

      {/* Recurring Modal */}
      <Modal open={showRecurringModal} onClose={() => setShowRecurringModal(false)} title="Create Recurring Schedule" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            try {
              await automationService.createRecurring({
                name: recForm.name,
                templateType: recForm.templateType,
                frequency: recForm.frequency,
                nextRunDate: recForm.nextRunDate,
                payload: {
                  amount: Number(recForm.amount),
                  category: recForm.category,
                  description: recForm.name,
                },
              });
              showToast('Recurring schedule created', 'success');
              setShowRecurringModal(false);
              loadAll();
            } catch (err) {
              showToast(extractErrorMessage(err), 'error');
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-3"
        >
          <FormField label="Schedule Name" required>
            <input
              required
              placeholder="e.g., Office Rent"
              value={recForm.name}
              onChange={(e) => setRecForm({ ...recForm, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Template Type">
            <select
              value={recForm.templateType}
              onChange={(e) => setRecForm({ ...recForm, templateType: e.target.value as 'expense' | 'invoice' })}
              className={selectCls}
            >
              <option value="expense">Recurring Expense</option>
              <option value="invoice">Recurring Invoice</option>
            </select>
          </FormField>
          <FormField label="Frequency">
            <select
              value={recForm.frequency}
              onChange={(e) =>
                setRecForm({ ...recForm, frequency: e.target.value as typeof recForm.frequency })
              }
              className={selectCls}
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </FormField>
          <FormField label="Amount" required>
            <input
              type="number"
              required
              placeholder="Amount"
              value={recForm.amount}
              onChange={(e) => setRecForm({ ...recForm, amount: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <SubmitButton loading={submitting} label="Save Schedule" loadingLabel="Saving..." className="w-full" />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteRecTarget)}
        title="Delete Recurring Schedule"
        message={deleteRecTarget ? `Remove recurring schedule "${deleteRecTarget.name}"?` : ''}
        confirmLabel="Delete Schedule"
        danger
        loading={deletingRec}
        onConfirm={async () => {
          if (!deleteRecTarget) return;
          setDeletingRec(true);
          try {
            await automationService.deleteRecurring(deleteRecTarget._id);
            showToast('Recurring schedule removed', 'success');
            setDeleteRecTarget(null);
            loadAll();
          } catch (err) {
            showToast(extractErrorMessage(err), 'error');
          } finally {
            setDeletingRec(false);
          }
        }}
        onCancel={() => setDeleteRecTarget(null)}
      />
    </AnimatedPage>
  );
};
