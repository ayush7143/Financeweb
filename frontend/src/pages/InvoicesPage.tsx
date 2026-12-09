import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, FileDown, Trash2 } from 'lucide-react';
import { invoiceService, vendorService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage } from '../components/motion/MotionPrimitives';
import { FormSection, FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { downloadBlob, formatCurrency, formatDate } from '../utils/format';

interface InvoiceRow extends Record<string, unknown> {
  _id: string;
  invoiceNumber: string;
  invoiceType: 'vendor' | 'customer';
  partyName: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  totalAmount: number;
  balanceDue: number;
  status: string;
}

export const InvoicesPage: React.FC = () => {
  const { showToast } = useToast();
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [vendors, setVendors] = useState<Array<{ _id: string; companyName: string; gstin?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InvoiceRow | null>(null);
  const [deleting, setDeleting] = useState(false);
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
    invoiceType: 'customer' as 'customer' | 'vendor',
    vendorId: '',
    partyName: '',
    partyEmail: '',
    partyGstin: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    supplyType: 'intra_state',
    tdsRatePercent: '0',
    lineDescription: 'Consulting & Platform Services',
    quantity: '1',
    unitPrice: '50000',
    gstRate: '18',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [invResp, venResp] = await Promise.all([
        invoiceService.list({ limit: 100 }),
        vendorService.list({ limit: 100 }).catch(() => ({ data: { data: [] } })),
      ]);
      setInvoices(invResp.data.data || []);
      setVendors(venResp.data.data || []);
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
    if (!form.partyName.trim()) {
      setFormError('Party name is required.');
      return;
    }
    setSubmitting(true);
    try {
      await invoiceService.create({
        invoiceType: form.invoiceType,
        vendorId: form.vendorId || null,
        partyName: form.partyName,
        partyEmail: form.partyEmail || undefined,
        partyGstin: form.partyGstin || undefined,
        issueDate: form.issueDate,
        dueDate: form.dueDate,
        supplyType: form.supplyType,
        tdsRatePercent: Number(form.tdsRatePercent),
        lineItems: [
          {
            description: form.lineDescription,
            quantity: Number(form.quantity),
            unitPrice: Number(form.unitPrice),
            gstRate: Number(form.gstRate),
          },
        ],
      });
      showToast('Invoice created', 'success');
      setShowCreate(false);
      loadData();
    } catch (err) {
      const msg = extractErrorMessage(err);
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await invoiceService.delete(deleteTarget._id);
      showToast(`Invoice ${deleteTarget.invoiceNumber} deleted`, 'success');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPdf = async (inv: InvoiceRow) => {
    try {
      const resp = await invoiceService.downloadPdf(inv._id);
      downloadBlob(resp.data as Blob, `${inv.invoiceNumber}.pdf`);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const columns: Column<InvoiceRow>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      sortable: true,
      render: (i) => <span className="font-mono text-xs font-semibold">{i.invoiceNumber}</span>,
    },
    {
      key: 'invoiceType',
      header: 'Type',
      render: (i) => <span className="capitalize text-xs">{i.invoiceType}</span>,
    },
    { key: 'partyName', header: 'Party', sortable: true },
    {
      key: 'dueDate',
      header: 'Due Date',
      render: (i) => <span className="text-xs">{formatDate(i.dueDate)}</span>,
    },
    {
      key: 'totalAmount',
      header: 'Total',
      align: 'right',
      render: (i) => <span className="text-xs font-semibold">{formatCurrency(i.totalAmount, i.currency)}</span>,
    },
    {
      key: 'balanceDue',
      header: 'Balance Due',
      align: 'right',
      render: (i) => <span className="text-xs">{formatCurrency(i.balanceDue, i.currency)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (i) => <StatusBadge status={i.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (i) => (
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => handleDownloadPdf(i)}
            title="Download PDF"
            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"
          >
            <FileDown className="w-4 h-4" />
          </button>
          <PermissionGate permission="invoices:delete">
            <button
              onClick={() => setDeleteTarget(i)}
              aria-label={`Delete ${i.invoiceNumber}`}
              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Invoice Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            GST-compliant customer & vendor invoices with downloadable PDFs.
          </p>
        </div>
        <PermissionGate permission="invoices:create">
          <button
            onClick={() => {
              setFormError('');
              setShowCreate(true);
            }}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Create Invoice</span>
          </button>
        </PermissionGate>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load invoices" message={loadError} onRetry={loadData} />
      )}

      <DataTable
        columns={columns}
        data={invoices}
        loading={loading}
        emptyTitle="No invoices issued yet"
        emptyDescription="Create GST-compliant customer receivable or vendor payable invoices with instant PDF export."
        emptyActionLabel="Create Invoice"
        onEmptyAction={() => setShowCreate(true)}
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Invoice" size="md">
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              {formError}
            </div>
          )}

          <FormSection title="Counterparty & Dates">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Invoice Type" required>
                <select
                  value={form.invoiceType}
                  onChange={(e) =>
                    setForm({ ...form, invoiceType: e.target.value as 'customer' | 'vendor' })
                  }
                  className={selectCls}
                >
                  <option value="customer">Customer Invoice (Receivable)</option>
                  <option value="vendor">Vendor Invoice (Payable)</option>
                </select>
              </FormField>
              {form.invoiceType === 'vendor' ? (
                <FormField label="Vendor" required>
                  <select
                    value={form.vendorId}
                    onChange={(e) => {
                      const v = vendors.find((x) => x._id === e.target.value);
                      setForm({
                        ...form,
                        vendorId: e.target.value,
                        partyName: v?.companyName || form.partyName,
                        partyGstin: v?.gstin || form.partyGstin,
                      });
                    }}
                    className={selectCls}
                  >
                    <option value="">Select vendor</option>
                    {vendors.map((v) => (
                      <option key={v._id} value={v._id}>
                        {v.companyName}
                      </option>
                    ))}
                  </select>
                </FormField>
              ) : (
                <FormField label="Customer Name" required>
                  <input
                    required
                    placeholder="Acme Corp Pvt Ltd"
                    value={form.partyName}
                    onChange={(e) => setForm({ ...form, partyName: e.target.value })}
                    className={inputCls}
                  />
                </FormField>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Issue Date" required>
                <input
                  type="date"
                  value={form.issueDate}
                  onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Due Date" required>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Line Item & GST">
            <FormField label="Line Item Description" required>
              <input
                required
                placeholder="Consulting & Platform Services"
                value={form.lineDescription}
                onChange={(e) => setForm({ ...form, lineDescription: e.target.value })}
                className={inputCls}
              />
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Quantity" required>
                <input
                  type="number"
                  min="1"
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Unit Price" required>
                <input
                  type="number"
                  min="0"
                  value={form.unitPrice}
                  onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="GST Rate">
                <select
                  value={form.gstRate}
                  onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                  className={selectCls}
                >
                  {['0', '5', '12', '18', '28'].map((g) => (
                    <option key={g} value={g}>
                      {g}% GST
                    </option>
                  ))}
                </select>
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
            <SubmitButton loading={submitting} label="Issue Invoice" loadingLabel="Issuing..." />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Invoice"
        message={
          deleteTarget
            ? `Are you sure you want to delete invoice ${deleteTarget.invoiceNumber} for ${deleteTarget.partyName}?`
            : ''
        }
        confirmLabel="Delete Invoice"
        danger
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </AnimatedPage>
  );
};
