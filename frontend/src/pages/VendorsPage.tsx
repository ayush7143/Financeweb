import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Building2, FileSpreadsheet } from 'lucide-react';
import { vendorService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { FormField, FormSection, SubmitButton, inputCls } from '../components/ui/FormControls';
import { BulkExcelUploadPanel } from '../components/ui/BulkExcelUploadPanel';
import { formatCurrency, formatDate } from '../utils/format';

interface VendorRow extends Record<string, unknown> {
  _id: string;
  vendorCode: string;
  companyName: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  gstin?: string;
  status: string;
  totalBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  bankDetails?: {
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    restricted?: boolean;
  };
}

export const VendorsPage: React.FC = () => {
  const { activeOrganization, hasPermission } = useAuth();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(searchParams.get('action') === 'new');
  const [createMode, setCreateMode] = useState<'single' | 'bulk'>('single');
  const [deleteTarget, setDeleteTarget] = useState<VendorRow | null>(null);
  const [detailData, setDetailData] = useState<{
    vendor: VendorRow;
    expenses: Array<{ _id: string; expenseNumber: string; baseCurrencyNetPayable: number; expenseDate: string }>;
    payments: Array<{ _id: string; paymentNumber: string; baseCurrencyAmount: number; paidAt: string }>;
  } | null>(null);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setShowCreate(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [form, setForm] = useState({
    companyName: '',
    contactPerson: '',
    email: '',
    phone: '',
    gstin: '',
    pan: '',
    paymentTermsDays: '30',
    defaultCategory: 'Software/Licenses',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
  });

  const loadVendors = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await vendorService.list({ limit: 100 });
      setVendors(resp.data.data || []);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await vendorService.create({
        companyName: form.companyName,
        contactPerson: form.contactPerson,
        email: form.email,
        phone: form.phone,
        gstin: form.gstin,
        pan: form.pan,
        paymentTermsDays: Number(form.paymentTermsDays),
        defaultCategory: form.defaultCategory,
        bankDetails: form.accountNumber
          ? {
              accountHolderName: form.companyName,
              bankName: form.bankName,
              accountNumber: form.accountNumber,
              ifscCode: form.ifscCode,
            }
          : undefined,
      });
      showToast('Vendor registered', 'success');
      setShowCreate(false);
      setForm({
        companyName: '',
        contactPerson: '',
        email: '',
        phone: '',
        gstin: '',
        pan: '',
        paymentTermsDays: '30',
        defaultCategory: 'Software/Licenses',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
      });
      loadVendors();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<VendorRow>[] = [
    {
      key: 'vendorCode',
      header: 'Code',
      sortable: true,
      render: (v) => <span className="font-mono text-xs font-semibold">{v.vendorCode}</span>,
    },
    {
      key: 'companyName',
      header: 'Vendor',
      sortable: true,
      render: (v) => (
        <div className="group flex items-center gap-2">
          <Building2 className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-colors shrink-0" />
          <div>
            <p className="font-semibold text-xs hover-slide-text hover-underline-ltr group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
              {v.companyName}
            </p>
            <p className="text-[11px] text-slate-500">{v.contactPerson || v.email || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN',
      render: (v) => <span className="font-mono text-xs">{v.gstin || '—'}</span>,
    },
    {
      key: 'bankDetails',
      header: 'Bank Account',
      render: (v) =>
        v.bankDetails?.accountNumber ? (
          <span className="text-xs font-mono">
            {v.bankDetails.bankName || 'Bank'} • {v.bankDetails.accountNumber}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Not added</span>
        ),
    },
    {
      key: 'totalBilled',
      header: 'Total Billed',
      align: 'right',
      render: (v) => <span className="text-xs">{formatCurrency(v.totalBilled, currency)}</span>,
    },
    {
      key: 'outstandingBalance',
      header: 'Outstanding',
      align: 'right',
      sortable: true,
      render: (v) => (
        <span className="text-xs font-semibold text-amber-600">
          {formatCurrency(v.outstandingBalance, currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (v) => <StatusBadge status={v.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (v) => (
        <PermissionGate permission="vendors:delete">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget(v);
            }}
            className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </PermissionGate>
      ),
    },
  ];

  return (
    <AnimatedPage className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Vendor Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            GSTIN profiles, restricted bank details, and live outstanding balances.
          </p>
        </div>
        <PermissionGate permission="vendors:create">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateMode('bulk');
                setShowCreate(true);
              }}
              className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span className="hover-slide-text">Bulk Upload Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode('single');
                setShowCreate(true);
              }}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="hover-slide-text">Register Vendor</span>
            </button>
          </div>
        </PermissionGate>
      </div>

      <DataTable
        columns={columns}
        data={vendors}
        loading={loading}
        emptyTitle="No vendors registered"
        emptyDescription="Register your suppliers and contractors to track invoices and payouts."
        emptyActionLabel={hasPermission('vendors:create') ? 'Register Vendor' : undefined}
        onEmptyAction={hasPermission('vendors:create') ? () => setShowCreate(true) : undefined}
        onRowClick={async (v) => {
          const resp = await vendorService.get(v._id);
          setDetailData(resp.data.data);
        }}
      />

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title={createMode === 'bulk' ? 'Bulk Import Vendors (Excel / CSV)' : 'Register Vendor'}
        size="lg"
      >
        <div className="mb-4 flex items-center justify-between">
          <AnimatedTabs
            layoutId="vendor-create-mode"
            activeTab={createMode}
            onChange={(m) => setCreateMode(m)}
            tabs={[
              { id: 'single', label: 'Single Vendor' },
              { id: 'bulk', label: 'Bulk Excel Upload' },
            ]}
          />
        </div>

        {createMode === 'bulk' ? (
          <BulkExcelUploadPanel
            entityLabel="Vendors"
            templateFilename="vendors_import_template.xlsx"
            expectedColumns={[
              { name: 'Company Name', required: true },
              { name: 'Contact Person' },
              { name: 'Email' },
              { name: 'Phone' },
              { name: 'GSTIN' },
              { name: 'PAN' },
              { name: 'Bank Name' },
              { name: 'Account Number' },
              { name: 'IFSC Code' },
            ]}
            onDownloadTemplate={() => vendorService.downloadTemplate()}
            onUpload={(file) => vendorService.bulkUpload(file)}
            onSuccess={() => {
              loadVendors();
            }}
            onCancel={() => setShowCreate(false)}
          />
        ) : (
        <form onSubmit={handleCreate} className="space-y-4">
          <FormSection title="Company & Tax Identity">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField label="Company Name" required>
                <input
                  required
                  placeholder="Acme Cloud Pvt Ltd"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Contact Person">
                <input
                  placeholder="Vikram Mehta"
                  value={form.contactPerson}
                  onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Email">
                <input
                  type="email"
                  placeholder="billing@vendor.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Phone">
                <input
                  placeholder="+91 98..."
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="GSTIN">
                <input
                  placeholder="27AAACC1234D1Z9"
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="PAN">
                <input
                  placeholder="AAACC1234D"
                  value={form.pan}
                  onChange={(e) => setForm({ ...form, pan: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Restricted Bank Details" description="Visible only to authorized finance roles.">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <FormField label="Bank Name">
                <input
                  placeholder="HDFC Bank"
                  value={form.bankName}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Account Number">
                <input
                  placeholder="502000..."
                  value={form.accountNumber}
                  onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="IFSC Code">
                <input
                  placeholder="HDFC0000123"
                  value={form.ifscCode}
                  onChange={(e) => setForm({ ...form, ifscCode: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="btn-wave btn-wave-secondary h-10 px-4 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <SubmitButton loading={submitting} label="Save Vendor" />
          </div>
        </form>
        )}
      </Modal>

      <Drawer
        open={!!detailData}
        onClose={() => setDetailData(null)}
        title={detailData?.vendor.companyName || 'Vendor'}
        subtitle={detailData?.vendor.vendorCode}
      >
        {detailData && (
          <div className="space-y-6 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
              <p>GSTIN: <strong className="font-mono">{detailData.vendor.gstin || '—'}</strong></p>
              <p>Email: <strong>{detailData.vendor.email || '—'}</strong></p>
              <p>
                Bank:{' '}
                <strong className="font-mono">
                  {detailData.vendor.bankDetails?.accountNumber
                    ? `${detailData.vendor.bankDetails.bankName || ''} ${detailData.vendor.bankDetails.accountNumber}`
                    : 'Not added'}
                </strong>
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-2">Recent Expenses ({detailData.expenses.length})</h4>
              {detailData.expenses.map((e) => (
                <div key={e._id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{e.expenseNumber} • {formatDate(e.expenseDate)}</span>
                  <strong>{formatCurrency(e.baseCurrencyNetPayable, currency)}</strong>
                </div>
              ))}
            </div>
            <div>
              <h4 className="font-semibold mb-2">Payments ({detailData.payments.length})</h4>
              {detailData.payments.map((p) => (
                <div key={p._id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{p.paymentNumber} • {formatDate(p.paidAt)}</span>
                  <strong className="text-emerald-600">{formatCurrency(p.baseCurrencyAmount, currency)}</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.companyName || 'vendor'}?`}
        message="This removes the vendor record from the organization."
        confirmLabel="Delete Vendor"
        danger
        loading={submitting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setSubmitting(true);
          try {
            await vendorService.delete(deleteTarget._id);
            showToast('Vendor deleted', 'info');
            setDeleteTarget(null);
            loadVendors();
          } finally {
            setSubmitting(false);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </AnimatedPage>
  );
};
