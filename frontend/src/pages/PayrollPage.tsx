import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle2, Banknote, Eye } from 'lucide-react';
import { payrollService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { Drawer } from '../components/ui/Drawer';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage } from '../components/motion/MotionPrimitives';
import { FormField, SubmitButton, inputCls } from '../components/ui/FormControls';
import { formatCurrency } from '../utils/format';

interface PayrollRunRow extends Record<string, unknown> {
  _id: string;
  runNumber: string;
  month: number;
  year: number;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNetPayable: number;
  status: string;
}

export const PayrollPage: React.FC = () => {
  const { activeOrganization, access, hasPermission } = useAuth();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [runs, setRuns] = useState<PayrollRunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [notes, setNotes] = useState('');
  const [detailRun, setDetailRun] = useState<{
    run: PayrollRunRow;
    records: Array<{
      _id: string;
      employeeName: string;
      department: string;
      grossSalary: number;
      totalDeductions: number;
      netPayable: number;
      paymentStatus: string;
    }>;
  } | null>(null);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await payrollService.listRuns();
      setRuns(resp.data.data || []);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await payrollService.createRun({ month, year, notes, submitForApproval: true });
      showToast('Payroll run generated and submitted for approval', 'success');
      setShowCreate(false);
      loadRuns();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (run: PayrollRunRow) => {
    try {
      await payrollService.approveRun(run._id);
      showToast(`${run.runNumber} approved`, 'success');
      loadRuns();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleDisburse = async (run: PayrollRunRow) => {
    try {
      await payrollService.disburseRun(run._id, { paymentMethod: 'bank_transfer' });
      showToast(`${run.runNumber} disbursed and posted to accounting`, 'success');
      loadRuns();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const columns: Column<PayrollRunRow>[] = access?.isOwnScopedOnly
    ? [
        { key: 'month', header: 'Period', render: (r) => `${r.month}/${r.year}` },
        { key: 'employeeName', header: 'Employee' },
        { key: 'department', header: 'Department' },
        {
          key: 'netPayable',
          header: 'Net Payable',
          align: 'right',
          render: (r) => formatCurrency(Number(r.netPayable || 0), currency),
        },
        {
          key: 'paymentStatus',
          header: 'Status',
          render: (r) => <StatusBadge status={String(r.paymentStatus || 'Pending')} />,
        },
      ]
    : [
        {
          key: 'runNumber',
          header: 'Run #',
          sortable: true,
          render: (r) => <span className="font-mono text-xs font-semibold">{r.runNumber}</span>,
        },
        {
          key: 'month',
          header: 'Period',
          render: (r) => <span className="text-xs">{`${r.month}/${r.year}`}</span>,
        },
        { key: 'employeeCount', header: 'Employees', align: 'center' },
        {
          key: 'totalGross',
          header: 'Gross',
          align: 'right',
          render: (r) => formatCurrency(r.totalGross, currency),
        },
        {
          key: 'totalDeductions',
          header: 'Deductions',
          align: 'right',
          render: (r) => formatCurrency(r.totalDeductions, currency),
        },
        {
          key: 'totalNetPayable',
          header: 'Net Payable',
          align: 'right',
          render: (r) => (
            <span className="font-semibold text-emerald-600">
              {formatCurrency(r.totalNetPayable, currency)}
            </span>
          ),
        },
        {
          key: 'status',
          header: 'Status',
          render: (r) => <StatusBadge status={r.status} />,
        },
        {
          key: 'actions',
          header: 'Actions',
          align: 'right',
          render: (r) => (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const resp = await payrollService.getRun(r._id);
                  setDetailRun(resp.data.data);
                }}
                title="View Payslips"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Eye className="w-4 h-4" />
              </button>
              {(r.status === 'Draft' || r.status === 'Pending Approval') && (
                <PermissionGate permission="payroll:approve">
                  <button
                    type="button"
                    onClick={() => handleApprove(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                </PermissionGate>
              )}
              {r.status === 'Approved' && (
                <PermissionGate permission="payroll:manage">
                  <button
                    type="button"
                    onClick={() => handleDisburse(r)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-medium"
                  >
                    <Banknote className="w-3.5 h-3.5" /> Disburse
                  </button>
                </PermissionGate>
              )}
            </div>
          ),
        },
      ];

  return (
    <AnimatedPage className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Salary & Payroll Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Dedicated payroll runs with approval workflow and consolidated ledger disbursement.
          </p>
        </div>
        <PermissionGate permission="payroll:create">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Run Monthly Payroll</span>
          </button>
        </PermissionGate>
      </div>

      <DataTable
        columns={columns}
        data={runs}
        loading={loading}
        emptyTitle="No payroll runs yet"
        emptyDescription="Generate a monthly payroll run to compute salaries, deductions, and net payables."
        emptyActionLabel={hasPermission('payroll:create') ? 'Run Payroll' : undefined}
        onEmptyAction={hasPermission('payroll:create') ? () => setShowCreate(true) : undefined}
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Generate Payroll Run" size="sm">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Month" required>
              <input
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className={inputCls}
              />
            </FormField>
            <FormField label="Year" required>
              <input
                type="number"
                min={2020}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className={inputCls}
              />
            </FormField>
          </div>
          <FormField label="Payroll Notes">
            <textarea
              rows={2}
              placeholder="Optional notes for approvers"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent focus:outline-none focus:border-emerald-500"
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-10 px-4 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <SubmitButton
              loading={submitting}
              label="Generate & Submit"
              loadingLabel="Generating..."
            />
          </div>
        </form>
      </Modal>

      <Drawer
        open={!!detailRun}
        onClose={() => setDetailRun(null)}
        title={`Payroll Breakdown — ${detailRun?.run.runNumber || ''}`}
        subtitle={`${detailRun?.records.length || 0} employee payslips`}
      >
        {detailRun && (
          <div className="space-y-3 text-xs">
            {detailRun.records.map((rec) => (
              <div
                key={rec._id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between"
              >
                <div>
                  <p className="font-semibold">{rec.employeeName}</p>
                  <p className="text-[11px] text-slate-400">
                    {rec.department} • Gross {formatCurrency(rec.grossSalary, currency)} • Ded{' '}
                    {formatCurrency(rec.totalDeductions, currency)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-emerald-600">{formatCurrency(rec.netPayable, currency)}</p>
                  <StatusBadge status={rec.paymentStatus} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </AnimatedPage>
  );
};
