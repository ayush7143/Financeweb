import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, CheckCircle, RotateCcw } from 'lucide-react';
import { paymentService, expenseService, invoiceService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage } from '../components/motion/MotionPrimitives';
import { FormSection, FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatCurrency, formatDate } from '../utils/format';

interface PaymentRow extends Record<string, unknown> {
  _id: string;
  paymentNumber: string;
  paymentCategory: string;
  paymentDirection: string;
  paymentMethod: string;
  paymentReference: string;
  baseCurrencyAmount: number;
  status: string;
  reconciled: boolean;
  paidAt: string;
}

export const PaymentsPage: React.FC = () => {
  const { activeOrganization } = useAuth();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [approvedExpenses, setApprovedExpenses] = useState<
    Array<{ _id: string; expenseNumber: string; baseCurrencyNetPayable: number; paidAmount: number }>
  >([]);
  const [invoices, setInvoices] = useState<
    Array<{ _id: string; invoiceNumber: string; balanceDue: number; invoiceType: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(searchParams.get('action') === 'new');

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setShowCreate(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [form, setForm] = useState({
    paymentDirection: 'outbound' as 'outbound' | 'inbound',
    paymentCategory: 'vendor_payment',
    expenseId: '',
    invoiceId: '',
    amount: '',
    paymentMethod: 'neft_rtgs',
    paymentReference: '',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [payResp, expResp, invResp] = await Promise.all([
        paymentService.list({ limit: 100 }),
        expenseService.list({ approvalStatus: 'Approved', limit: 100 }).catch(() => ({ data: { data: [] } })),
        invoiceService.list({ limit: 100 }).catch(() => ({ data: { data: [] } })),
      ]);
      setPayments(payResp.data.data || []);
      setApprovedExpenses(expResp.data.data || []);
      setInvoices(invResp.data.data || []);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!Number(form.amount) || Number(form.amount) <= 0) {
      setFormError('Payment amount must be greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      const idempotencyKey = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await paymentService.create(
        {
          ...form,
          amount: Number(form.amount),
          expenseId: form.expenseId || null,
          invoiceId: form.invoiceId || null,
        },
        idempotencyKey
      );
      showToast('Payment recorded', 'success');
      setShowCreate(false);
      setForm((f) => ({ ...f, amount: '', paymentReference: '', notes: '', expenseId: '', invoiceId: '' }));
      loadData();
    } catch (err) {
      const msg = extractErrorMessage(err);
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<PaymentRow>[] = [
    {
      key: 'paymentNumber',
      header: 'Txn #',
      sortable: true,
      render: (p) => <span className="font-mono text-xs font-semibold">{p.paymentNumber}</span>,
    },
    {
      key: 'paymentCategory',
      header: 'Category',
      render: (p) => (
        <span className="text-xs capitalize">{p.paymentCategory.replace('_', ' ')}</span>
      ),
    },
    {
      key: 'paymentReference',
      header: 'Reference & Method',
      render: (p) => (
        <div>
          <p className="font-mono text-xs">{p.paymentReference}</p>
          <p className="text-[10px] text-slate-400 uppercase">{p.paymentMethod}</p>
        </div>
      ),
    },
    {
      key: 'paidAt',
      header: 'Date',
      render: (p) => <span className="text-xs">{formatDate(p.paidAt)}</span>,
    },
    {
      key: 'baseCurrencyAmount',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span className="text-xs font-semibold">
          {formatCurrency(p.baseCurrencyAmount, currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'reconciled',
      header: 'Reconciled',
      render: (p) => (
        <PermissionGate
          permission="payments:update"
          fallback={<span className="text-xs">{p.reconciled ? 'Yes' : 'No'}</span>}
        >
          <button
            onClick={async () => {
              await paymentService.reconcile(p._id, !p.reconciled);
              loadData();
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
              p.reconciled
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <CheckCircle className="w-3 h-3" />
            {p.reconciled ? 'Reconciled' : 'Pending'}
          </button>
        </PermissionGate>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (p) =>
        p.status === 'Failed' ? (
          <PermissionGate permission="payments:update">
            <button
              type="button"
              onClick={async () => {
                await paymentService.retry(p._id);
                showToast('Payment retried', 'success');
                loadData();
              }}
              className="group inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-700 hover-underline-ltr font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hover-slide-text">Retry</span>
            </button>
          </PermissionGate>
        ) : null,
    },
  ];

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payments & Payouts</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Idempotent payouts, duplicate detection, reconciliation, and failed payment retries.
          </p>
        </div>
        <PermissionGate permission="payments:create">
          <button
            onClick={() => {
              setFormError('');
              setShowCreate(true);
            }}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" /> Record Payment
          </button>
        </PermissionGate>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load payments" message={loadError} onRetry={loadData} />
      )}

      <DataTable
        columns={columns}
        data={payments}
        loading={loading}
        emptyTitle="No payments recorded"
        emptyDescription="Record outbound vendor payouts, employee reimbursements, or inbound customer receipts."
        emptyActionLabel="Record Payment"
        onEmptyAction={() => setShowCreate(true)}
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Record Payment / Payout" size="md">
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              {formError}
            </div>
          )}

          <FormSection title="Classification" description="Select payout direction and ledger category">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Direction" required>
                <select
                  value={form.paymentDirection}
                  onChange={(e) =>
                    setForm({ ...form, paymentDirection: e.target.value as 'outbound' | 'inbound' })
                  }
                  className={selectCls}
                >
                  <option value="outbound">Outbound Payout</option>
                  <option value="inbound">Inbound Receipt</option>
                </select>
              </FormField>
              <FormField label="Category" required>
                <select
                  value={form.paymentCategory}
                  onChange={(e) => setForm({ ...form, paymentCategory: e.target.value })}
                  className={selectCls}
                >
                  <option value="vendor_payment">Vendor Payment</option>
                  <option value="employee_reimbursement">Employee Reimbursement</option>
                  <option value="salary_payout">Salary Payout</option>
                  <option value="customer_receipt">Customer Receipt</option>
                </select>
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Document Linking" description="Optionally settle an approved expense or open invoice">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Link Approved Expense">
                <select
                  value={form.expenseId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const exp = approvedExpenses.find((x) => x._id === id);
                    setForm({
                      ...form,
                      expenseId: id,
                      amount: exp ? String(exp.baseCurrencyNetPayable - (exp.paidAmount || 0)) : form.amount,
                    });
                  }}
                  className={selectCls}
                >
                  <option value="">None</option>
                  {approvedExpenses.map((e) => (
                    <option key={e._id} value={e._id}>
                      {e.expenseNumber} ({formatCurrency(e.baseCurrencyNetPayable - (e.paidAmount || 0), currency)})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Link Invoice">
                <select
                  value={form.invoiceId}
                  onChange={(e) => setForm({ ...form, invoiceId: e.target.value })}
                  className={selectCls}
                >
                  <option value="">None</option>
                  {invoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      {inv.invoiceNumber} ({formatCurrency(inv.balanceDue, currency)})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Settlement Details">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Amount" required>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Method" required>
                <select
                  value={form.paymentMethod}
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                  className={selectCls}
                >
                  <option value="neft_rtgs">NEFT / RTGS</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                </select>
              </FormField>
              <FormField label="UTR / Reference" required>
                <input
                  required
                  value={form.paymentReference}
                  onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
                  placeholder="UTR-123456"
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <SubmitButton loading={submitting} label="Submit Payment" loadingLabel="Submitting..." />
          </div>
        </form>
      </Modal>
    </AnimatedPage>
  );
};
