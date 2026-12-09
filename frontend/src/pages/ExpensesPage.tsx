import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, Check, X, Trash2, Paperclip } from 'lucide-react';
import {
  expenseService,
  vendorService,
  employeeService,
  taxService,
  excelService,
} from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { AnimatedPage, AnimatedTabs } from '../components/motion/MotionPrimitives';
import {
  FormField,
  FormSection,
  SubmitButton,
  inputCls,
  selectCls,
  useUnsavedChangesWarning,
} from '../components/ui/FormControls';
import { formatCurrency, formatDate } from '../utils/format';

interface ExpenseRow extends Record<string, unknown> {
  _id: string;
  expenseNumber: string;
  expenseType: 'vendor' | 'employee' | 'salary';
  category: string;
  expenseDate: string;
  description: string;
  vendorName?: string;
  employeeName?: string;
  currency: string;
  baseCurrencyNetPayable: number;
  totalTaxAmount: number;
  tdsAmount: number;
  approvalStatus: string;
  paymentStatus: string;
}

export const ExpensesPage: React.FC = () => {
  const { activeOrganization, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const orgCurrency = activeOrganization?.defaultCurrency || 'INR';

  const [items, setItems] = useState<ExpenseRow[]>([]);
  const [vendors, setVendors] = useState<Array<{ _id: string; companyName: string }>>([]);
  const [employees, setEmployees] = useState<Array<{ _id: string; fullName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [typeFilter, setTypeFilter] = useState<string>(searchParams.get('type') || '');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || '');
  const [showCreate, setShowCreate] = useState(searchParams.get('action') === 'new');
  const [formStep, setFormStep] = useState<1 | 2>(1);
  const [showUpload, setShowUpload] = useState(false);
  const [attachTarget, setAttachTarget] = useState<ExpenseRow | null>(null);
  const [attachFiles, setAttachFiles] = useState<FileList | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ExpenseRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRow | null>(null);

  const [form, setForm] = useState({
    expenseType: 'vendor' as 'vendor' | 'employee',
    category: 'Software/Licenses',
    expenseDate: new Date().toISOString().slice(0, 10),
    dueDate: '',
    description: '',
    vendorId: '',
    employeeId: '',
    invoiceNumber: '',
    supplyType: 'intra_state' as 'intra_state' | 'inter_state' | 'exempt' | 'zero_rated',
    isTaxInclusive: false,
    isTaxable: true,
    currency: 'INR',
    amount: '',
    gstRatePercent: '18',
    tdsRatePercent: '0',
    submitForApproval: true,
  });

  useUnsavedChangesWarning(showCreate && (Boolean(form.description) || Boolean(form.amount)));

  useEffect(() => {
    const t = searchParams.get('type');
    setTypeFilter(t || '');
    const st = searchParams.get('status');
    setStatusFilter(st || '');
    if (searchParams.get('action') === 'new') {
      setShowCreate(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [taxPreview, setTaxPreview] = useState<{
    baseAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    tdsAmount: string;
    netPayableAmount: string;
  } | null>(null);

  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelType, setExcelType] = useState('vendor');

  const loadData = useCallback(async () => {
    const urlSearch = searchParams.get('search') || '';
    setLoading(true);
    setLoadError('');
    try {
      const [expResp, venResp, empResp] = await Promise.all([
        expenseService.list({
          limit: 100,
          ...(typeFilter ? { expenseType: typeFilter } : {}),
          ...(statusFilter ? { approvalStatus: statusFilter } : {}),
          ...(urlSearch ? { search: urlSearch } : {}),
        }),
        vendorService.list({ limit: 100 }).catch(() => ({ data: { data: [] } })),
        employeeService.list({ limit: 100 }).catch(() => ({ data: { data: [] } })),
      ]);
      setItems(expResp.data.data || []);
      setVendors(venResp.data.data || []);
      setEmployees(empResp.data.data || []);
    } catch (err) {
      setLoadError(extractErrorMessage(err, 'Failed to load expenses'));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, searchParams]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const amt = Number(form.amount);
    if (!amt || amt <= 0) {
      setTaxPreview(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const resp = await taxService.calculate({
          amount: amt,
          gstRatePercent: form.isTaxable ? Number(form.gstRatePercent) : 0,
          tdsRatePercent: Number(form.tdsRatePercent),
          supplyType: form.isTaxable ? form.supplyType : 'exempt',
          isTaxInclusive: form.isTaxInclusive,
        });
        setTaxPreview(resp.data.data);
      } catch {
        setTaxPreview(null);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [
    form.amount,
    form.gstRatePercent,
    form.tdsRatePercent,
    form.supplyType,
    form.isTaxInclusive,
    form.isTaxable,
  ]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await expenseService.create({
        ...form,
        amount: Number(form.amount),
        gstRatePercent: Number(form.gstRatePercent),
        tdsRatePercent: Number(form.tdsRatePercent),
        vendorId: form.expenseType === 'vendor' && form.vendorId ? form.vendorId : null,
        employeeId: form.expenseType === 'employee' && form.employeeId ? form.employeeId : null,
        dueDate: form.dueDate || undefined,
      });
      showToast('Expense recorded successfully', 'success');
      setShowCreate(false);
      setFormStep(1);
      setForm((f) => ({ ...f, description: '', amount: '', invoiceNumber: '' }));
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (row: ExpenseRow) => {
    try {
      await expenseService.approve(row._id);
      showToast(`${row.expenseNumber} approved`, 'success');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || submitting) return;
    setSubmitting(true);
    try {
      await expenseService.reject(rejectTarget._id, rejectReason);
      showToast(`${rejectTarget.expenseNumber} rejected`, 'info');
      setRejectTarget(null);
      setRejectReason('');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || submitting) return;
    setSubmitting(true);
    try {
      await expenseService.delete(deleteTarget._id);
      showToast('Expense deleted', 'info');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExcelImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excelFile || submitting) return;
    setSubmitting(true);
    const fd = new FormData();
    fd.append('file', excelFile);
    fd.append('dataType', excelType);
    try {
      const resp = await excelService.upload(fd);
      showToast(`Imported ${resp.data.data.importedCount} records`, 'success');
      setShowUpload(false);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<ExpenseRow>[] = [
    {
      key: 'expenseNumber',
      header: 'Expense ID',
      sortable: true,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.expenseNumber}</span>,
    },
    {
      key: 'expenseType',
      header: 'Type',
      sortable: true,
      render: (r) => <span className="capitalize text-xs font-medium">{r.expenseType}</span>,
    },
    {
      key: 'description',
      header: 'Party & Description',
      render: (r) => (
        <div>
          <p className="font-medium text-xs">{r.vendorName || r.employeeName || r.category}</p>
          <p className="text-[11px] text-slate-500 truncate max-w-xs">{r.description}</p>
        </div>
      ),
    },
    {
      key: 'expenseDate',
      header: 'Date',
      sortable: true,
      render: (r) => <span className="text-xs">{formatDate(r.expenseDate)}</span>,
    },
    {
      key: 'baseCurrencyNetPayable',
      header: 'Net Payable',
      align: 'right',
      sortable: true,
      render: (r) => (
        <div className="text-right">
          <p className="font-semibold text-xs">
            {formatCurrency(r.baseCurrencyNetPayable, orgCurrency)}
          </p>
          <p className="text-[10px] text-slate-400">
            Tax: {formatCurrency(r.totalTaxAmount, r.currency)}
          </p>
        </div>
      ),
    },
    {
      key: 'approvalStatus',
      header: 'Approval',
      render: (r) => <StatusBadge status={r.approvalStatus} />,
    },
    {
      key: 'paymentStatus',
      header: 'Payment',
      render: (r) => <StatusBadge status={r.paymentStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          {(r.approvalStatus === 'Pending' || r.approvalStatus === 'Under Review') && (
            <>
              <PermissionGate permission="expenses:approve">
                <button
                  type="button"
                  onClick={() => handleApprove(r)}
                  title="Approve"
                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors"
                >
                  <Check className="w-4 h-4" />
                </button>
              </PermissionGate>
              <PermissionGate permission="expenses:reject">
                <button
                  type="button"
                  onClick={() => setRejectTarget(r)}
                  title="Reject"
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </PermissionGate>
            </>
          )}
          <PermissionGate permission="expenses:update">
            <button
              type="button"
              onClick={() => setAttachTarget(r)}
              title="Upload Receipt"
              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 transition-colors"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          </PermissionGate>
          <PermissionGate permission="expenses:delete">
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              title="Delete"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <AnimatedPage className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Unified Expense Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track Vendor expenses, Employee reimbursements, and consolidated Salary disbursements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PermissionGate permission="expenses:create">
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span className="hover-slide-text">Bulk Import (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormStep(1);
                setShowCreate(true);
              }}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="hover-slide-text">New Expense</span>
            </button>
          </PermissionGate>
        </div>
      </div>

      {loadError && <ErrorStateBanner message={loadError} onRetry={loadData} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnimatedTabs
          layoutId="expense-type-tabs"
          activeTab={typeFilter}
          onChange={setTypeFilter}
          tabs={[
            { id: '', label: 'All Types' },
            { id: 'vendor', label: 'Vendor' },
            { id: 'employee', label: 'Employee' },
            { id: 'salary', label: 'Salary' },
          ]}
        />

        <select
          aria-label="Filter by approval status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        >
          <option value="">All Approval Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Under Review">Under Review</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        data={items}
        loading={loading}
        emptyTitle="No expenses recorded"
        emptyDescription="Create a new vendor expense or employee reimbursement to get started."
        emptyActionLabel={hasPermission('expenses:create') ? 'Create Expense' : undefined}
        onEmptyAction={hasPermission('expenses:create') ? () => setShowCreate(true) : undefined}
      />

      {/* 2-Step Create Expense Modal */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Record New Expense"
        subtitle="Exact GST (CGST/SGST/IGST) & TDS calculations run server-side."
        size="lg"
      >
        <div className="flex items-center gap-2 mb-5">
          {[1, 2].map((s) => (
            <div key={s} className="flex-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  formStep >= s ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-800'
                }`}
              />
              <p className="text-[11px] font-medium text-slate-500 mt-1">
                Step {s}: {s === 1 ? 'Party & Details' : 'Amount, Tax & Submission'}
              </p>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          {formStep === 1 ? (
            <FormSection title="Classification & Party">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <FormField label="Expense Type" required>
                  <select
                    value={form.expenseType}
                    onChange={(e) =>
                      setForm({ ...form, expenseType: e.target.value as 'vendor' | 'employee' })
                    }
                    className={selectCls}
                  >
                    <option value="vendor">Vendor Expense</option>
                    <option value="employee">Employee Reimbursement</option>
                  </select>
                </FormField>
                <FormField label="Category" required>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className={selectCls}
                  >
                    {[
                      'Software/Licenses',
                      'Office Supplies',
                      'Travel',
                      'Marketing',
                      'Utilities',
                      'Rent',
                      'Equipment',
                      'Professional Services',
                      'Insurance',
                      'Maintenance',
                      'Other',
                    ].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Expense Date" required>
                  <input
                    type="date"
                    required
                    value={form.expenseDate}
                    onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                    className={inputCls}
                  />
                </FormField>
              </div>

              {form.expenseType === 'vendor' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField label="Vendor">
                    <select
                      value={form.vendorId}
                      onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
                      className={selectCls}
                    >
                      <option value="">Select vendor (optional)</option>
                      {vendors.map((v) => (
                        <option key={v._id} value={v._id}>
                          {v.companyName}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Vendor Invoice #">
                    <input
                      type="text"
                      value={form.invoiceNumber}
                      onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
                      placeholder="INV-2026-01"
                      className={inputCls}
                    />
                  </FormField>
                </div>
              ) : (
                <FormField label="Employee">
                  <select
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className={selectCls}
                  >
                    <option value="">Self (logged-in user)</option>
                    {employees.map((emp) => (
                      <option key={emp._id} value={emp._id}>
                        {emp.fullName}
                      </option>
                    ))}
                  </select>
                </FormField>
              )}

              <FormField label="Description" required>
                <input
                  type="text"
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="e.g., AWS Production Hosting or Client Travel"
                  className={inputCls}
                />
              </FormField>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!form.description.trim()}
                  onClick={() => setFormStep(2)}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Next: Amount & Tax
                </button>
              </div>
            </FormSection>
          ) : (
            <FormSection title="Currency, Tax & Approval">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <FormField label="Currency">
                  <select
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className={selectCls}
                  >
                    {['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Amount" required>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className={inputCls}
                  />
                </FormField>
                <FormField label="Supply Type">
                  <select
                    value={form.supplyType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        supplyType: e.target.value as
                          | 'intra_state'
                          | 'inter_state'
                          | 'exempt'
                          | 'zero_rated',
                      })
                    }
                    className={selectCls}
                  >
                    <option value="intra_state">Intra-State (CGST+SGST)</option>
                    <option value="inter_state">Inter-State (IGST)</option>
                    <option value="exempt">Exempt</option>
                    <option value="zero_rated">Zero Rated</option>
                  </select>
                </FormField>
                <FormField label="GST %">
                  <select
                    value={form.gstRatePercent}
                    onChange={(e) => setForm({ ...form, gstRatePercent: e.target.value })}
                    className={selectCls}
                  >
                    {['0', '5', '12', '18', '28'].map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="TDS %">
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="30"
                    value={form.tdsRatePercent}
                    onChange={(e) => setForm({ ...form, tdsRatePercent: e.target.value })}
                    className={inputCls}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs pt-1">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.isTaxInclusive}
                    onChange={(e) => setForm({ ...form, isTaxInclusive: e.target.checked })}
                  />
                  Amount is Tax-Inclusive
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.submitForApproval}
                    onChange={(e) => setForm({ ...form, submitForApproval: e.target.checked })}
                  />
                  Submit immediately for Approval Workflow
                </label>
              </div>

              {taxPreview && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 grid grid-cols-3 md:grid-cols-6 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block">Base</span>
                    <strong>{taxPreview.baseAmount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">CGST</span>
                    <strong>{taxPreview.cgstAmount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">SGST</span>
                    <strong>{taxPreview.sgstAmount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">IGST</span>
                    <strong>{taxPreview.igstAmount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">TDS</span>
                    <strong>-{taxPreview.tdsAmount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Net Payable</span>
                    <strong className="text-emerald-600">{taxPreview.netPayableAmount}</strong>
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setFormStep(1)}
                  className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Back
                </button>
                <SubmitButton
                  loading={submitting}
                  label="Save Expense"
                  loadingLabel="Submitting..."
                />
              </div>
            </FormSection>
          )}
        </form>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.expenseNumber || ''}`}
        size="sm"
      >
        <form onSubmit={handleReject} className="space-y-4">
          <FormField label="Rejection Reason" required>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter rejection reason..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-emerald-500"
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <SubmitButton
              loading={submitting}
              variant="danger"
              label="Confirm Rejection"
              loadingLabel="Rejecting..."
            />
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.expenseNumber || 'expense'}?`}
        message="This action permanently removes the expense record if it has not been paid."
        confirmLabel="Delete Expense"
        danger
        loading={submitting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Receipt Attachment Modal */}
      <Modal
        open={!!attachTarget}
        onClose={() => setAttachTarget(null)}
        title={`Attach Receipt — ${attachTarget?.expenseNumber || ''}`}
        size="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!attachTarget || !attachFiles?.length || submitting) return;
            setSubmitting(true);
            const fd = new FormData();
            Array.from(attachFiles).forEach((f) => fd.append('files', f));
            try {
              await expenseService.uploadAttachments(attachTarget._id, fd);
              showToast('Receipt uploaded', 'success');
              setAttachTarget(null);
              setAttachFiles(null);
              loadData();
            } catch (err) {
              showToast(extractErrorMessage(err), 'error');
            } finally {
              setSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          <input
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            required
            onChange={(e) => setAttachFiles(e.target.files)}
            className="text-xs w-full"
          />
          <SubmitButton
            loading={submitting}
            label="Upload Attachment(s)"
            loadingLabel="Uploading..."
            className="w-full"
          />
        </form>
      </Modal>

      {/* Excel Import Modal */}
      <Modal open={showUpload} onClose={() => setShowUpload(false)} title="Bulk Excel Import" size="sm">
        <form onSubmit={handleExcelImport} className="space-y-4">
          <FormField label="Dataset Type">
            <select
              value={excelType}
              onChange={(e) => setExcelType(e.target.value)}
              className={selectCls}
            >
              <option value="vendor">Vendor Expenses</option>
              <option value="employee">Employee Expenses</option>
              <option value="income">Income Entries</option>
            </select>
          </FormField>
          <input
            type="file"
            accept=".xlsx,.csv"
            required
            onChange={(e) => setExcelFile(e.target.files?.[0] || null)}
            className="text-xs w-full"
          />
          <SubmitButton
            loading={submitting}
            label="Upload & Import"
            loadingLabel="Importing..."
            className="w-full"
          />
        </form>
      </Modal>
    </AnimatedPage>
  );
};
