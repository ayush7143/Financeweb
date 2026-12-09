import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Pencil, FileSpreadsheet } from 'lucide-react';
import { employeeService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { FormField, FormSection, SubmitButton, inputCls } from '../components/ui/FormControls';
import { BulkExcelUploadPanel } from '../components/ui/BulkExcelUploadPanel';
import { formatCurrency } from '../utils/format';

interface EmployeeRow extends Record<string, unknown> {
  _id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation?: string;
  status: string;
  salaryStructure?: {
    basicSalary: number;
    hra: number;
    allowances: number;
    pfDeduction: number;
    taxDeduction: number;
    otherDeductions: number;
    currency: string;
  };
}

export const EmployeesPage: React.FC = () => {
  const { activeOrganization, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showModal, setShowModal] = useState(searchParams.get('action') === 'new');
  const [createMode, setCreateMode] = useState<'single' | 'bulk'>('single');
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeRow | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    department: 'Engineering',
    designation: '',
    basicSalary: '60000',
    hra: '24000',
    allowances: '10000',
    pfDeduction: '3600',
    taxDeduction: '8000',
    otherDeductions: '0',
  });

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await employeeService.list({ limit: 100 });
      setEmployees(resp.data.data || []);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  useEffect(() => {
    if (searchParams.get('action') === 'new' && hasPermission('employees:create')) {
      setShowModal(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, hasPermission]);

  const openCreate = () => {
    setEditId(null);
    setCreateMode('single');
    setForm({
      fullName: '',
      email: '',
      department: 'Engineering',
      designation: '',
      basicSalary: '60000',
      hra: '24000',
      allowances: '10000',
      pfDeduction: '3600',
      taxDeduction: '8000',
      otherDeductions: '0',
    });
    setShowModal(true);
  };

  const openEdit = (e: EmployeeRow) => {
    setEditId(e._id);
    setForm({
      fullName: e.fullName,
      email: e.email,
      department: e.department,
      designation: e.designation || '',
      basicSalary: String(e.salaryStructure?.basicSalary ?? 0),
      hra: String(e.salaryStructure?.hra ?? 0),
      allowances: String(e.salaryStructure?.allowances ?? 0),
      pfDeduction: String(e.salaryStructure?.pfDeduction ?? 0),
      taxDeduction: String(e.salaryStructure?.taxDeduction ?? 0),
      otherDeductions: String(e.salaryStructure?.otherDeductions ?? 0),
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const payload = {
        fullName: form.fullName,
        email: form.email,
        department: form.department,
        designation: form.designation,
        salaryStructure: {
          basicSalary: Number(form.basicSalary),
          hra: Number(form.hra),
          allowances: Number(form.allowances),
          pfDeduction: Number(form.pfDeduction),
          taxDeduction: Number(form.taxDeduction),
          otherDeductions: Number(form.otherDeductions),
          currency,
        },
      };
      if (editId) {
        await employeeService.update(editId, payload);
        showToast('Employee updated', 'success');
      } else {
        await employeeService.create(payload);
        showToast('Employee added', 'success');
      }
      setShowModal(false);
      loadEmployees();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const calcNet = (s?: EmployeeRow['salaryStructure']) => {
    if (!s) return 0;
    return (
      (s.basicSalary || 0) +
      (s.hra || 0) +
      (s.allowances || 0) -
      (s.pfDeduction || 0) -
      (s.taxDeduction || 0) -
      (s.otherDeductions || 0)
    );
  };

  const columns: Column<EmployeeRow>[] = [
    {
      key: 'employeeCode',
      header: 'Code',
      sortable: true,
      render: (e) => <span className="font-mono text-xs font-semibold">{e.employeeCode}</span>,
    },
    {
      key: 'fullName',
      header: 'Employee',
      sortable: true,
      render: (e) => (
        <div>
          <p className="font-semibold text-xs">{e.fullName}</p>
          <p className="text-[11px] text-slate-500">{e.email}</p>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      render: (e) => (
        <div>
          <p className="text-xs font-medium">{e.department}</p>
          <p className="text-[11px] text-slate-400">{e.designation || '—'}</p>
        </div>
      ),
    },
    {
      key: 'salaryStructure',
      header: 'Monthly Net Salary',
      align: 'right',
      render: (e) => (
        <span className="text-xs font-semibold text-emerald-600">
          {formatCurrency(calcNet(e.salaryStructure), currency)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) => <StatusBadge status={e.status} />,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <PermissionGate permission="employees:update">
            <button
              type="button"
              onClick={() => openEdit(e)}
              title="Edit Employee"
              className="p-1.5 text-slate-400 hover:text-indigo-600"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </PermissionGate>
          <PermissionGate permission="employees:delete">
            <button
              type="button"
              onClick={() => setDeleteTarget(e)}
              title="Delete Employee"
              className="p-1.5 text-slate-400 hover:text-rose-600"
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Employee Directory</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage employee profiles and monthly compensation structures.
          </p>
        </div>
        <PermissionGate permission="employees:create">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setCreateMode('bulk');
                setShowModal(true);
              }}
              className="btn-wave btn-wave-secondary group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span className="hover-slide-text">Bulk Upload Excel</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="hover-slide-text">Add Employee</span>
            </button>
          </div>
        </PermissionGate>
      </div>

      <DataTable
        columns={columns}
        data={employees}
        loading={loading}
        emptyTitle="No employees found"
        emptyDescription="Add employees with salary structures to enable monthly payroll runs."
        emptyActionLabel={hasPermission('employees:create') ? 'Add Employee' : undefined}
        onEmptyAction={hasPermission('employees:create') ? openCreate : undefined}
      />

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={
          editId
            ? 'Edit Employee'
            : createMode === 'bulk'
              ? 'Bulk Import Employees (Excel / CSV)'
              : 'Add Employee'
        }
        size="lg"
      >
        {!editId && (
          <div className="mb-4 flex items-center justify-between">
            <AnimatedTabs
              layoutId="employee-create-mode"
              activeTab={createMode}
              onChange={(m) => setCreateMode(m)}
              tabs={[
                { id: 'single', label: 'Single Employee' },
                { id: 'bulk', label: 'Bulk Excel Upload' },
              ]}
            />
          </div>
        )}

        {!editId && createMode === 'bulk' ? (
          <BulkExcelUploadPanel
            entityLabel="Employees"
            templateFilename="employees_import_template.xlsx"
            expectedColumns={[
              { name: 'Full Name', required: true },
              { name: 'Email', required: true },
              { name: 'Department', required: true },
              { name: 'Designation' },
              { name: 'Basic Salary' },
              { name: 'HRA' },
              { name: 'Allowances' },
              { name: 'PF Deduction' },
              { name: 'Tax Deduction' },
            ]}
            onDownloadTemplate={() => employeeService.downloadTemplate()}
            onUpload={(file) => employeeService.bulkUpload(file)}
            onSuccess={() => {
              loadEmployees();
            }}
            onCancel={() => setShowModal(false)}
          />
        ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <FormSection title="Employee Profile">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField label="Full Name" required>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Work Email" required>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Department" required>
                <input
                  required
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Designation">
                <input
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Monthly Salary Structure">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <FormField label="Basic">
                <input
                  type="number"
                  value={form.basicSalary}
                  onChange={(e) => setForm({ ...form, basicSalary: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="HRA">
                <input
                  type="number"
                  value={form.hra}
                  onChange={(e) => setForm({ ...form, hra: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Allowances">
                <input
                  type="number"
                  value={form.allowances}
                  onChange={(e) => setForm({ ...form, allowances: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="PF Deduction">
                <input
                  type="number"
                  value={form.pfDeduction}
                  onChange={(e) => setForm({ ...form, pfDeduction: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Tax (TDS)">
                <input
                  type="number"
                  value={form.taxDeduction}
                  onChange={(e) => setForm({ ...form, taxDeduction: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Other Deductions">
                <input
                  type="number"
                  value={form.otherDeductions}
                  onChange={(e) => setForm({ ...form, otherDeductions: e.target.value })}
                  className={inputCls}
                />
              </FormField>
            </div>
          </FormSection>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="btn-wave btn-wave-secondary h-10 px-4 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <SubmitButton loading={submitting} label={editId ? 'Update Employee' : 'Save Employee'} />
          </div>
        </form>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Remove ${deleteTarget?.fullName || 'employee'}?`}
        message="This permanently removes the employee from the organization directory."
        confirmLabel="Delete Employee"
        danger
        loading={submitting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setSubmitting(true);
          try {
            await employeeService.delete(deleteTarget._id);
            showToast('Employee deleted', 'info');
            setDeleteTarget(null);
            loadEmployees();
          } finally {
            setSubmitting(false);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </AnimatedPage>
  );
};
