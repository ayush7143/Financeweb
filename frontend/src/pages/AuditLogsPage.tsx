import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, KeyRound, Activity, ShieldCheck } from 'lucide-react';
import { auditService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Drawer } from '../components/ui/Drawer';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { ErrorStateBanner, ForbiddenPage } from '../components/ui/ErrorPages';
import { downloadBlob } from '../utils/format';

interface AuditRow extends Record<string, unknown> {
  _id: string;
  createdAt: string;
  userEmail?: string;
  userRole?: string;
  module: string;
  action: string;
  recordRef?: string;
  recordId?: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: { ip?: string; userAgent?: string; method?: string; path?: string };
}

interface LoginRow extends Record<string, unknown> {
  _id: string;
  createdAt: string;
  userName?: string;
  email: string;
  assignedRole?: string;
  event: string;
  loginMethod: string;
  result: string;
  browser?: string;
  device?: string;
  ipAddress?: string;
  failureReason?: string;
  sessionId?: string;
}

type AuditTab = 'logs' | 'login-history' | 'user-activity';

export const AuditLogsPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const canSecurity = Boolean(user?.isSuperAdmin || hasPermission(['audit.security.read', 'audit:read']));
  const canLogin = Boolean(user?.isSuperAdmin || hasPermission('audit.login.read'));
  const canActivity = Boolean(user?.isSuperAdmin || hasPermission(['audit.activity.read', 'audit.security.read']));

  const availableTabs: Array<{ id: AuditTab; label: string }> = [
    ...(canSecurity ? [{ id: 'logs' as const, label: 'Security Audit Logs' }] : []),
    ...(canLogin ? [{ id: 'login-history' as const, label: 'Login History' }] : []),
    ...(canActivity ? [{ id: 'user-activity' as const, label: 'User Activity History' }] : []),
  ];

  const paramTab = searchParams.get('tab') as AuditTab | null;
  const defaultTab: AuditTab =
    paramTab && availableTabs.some((t) => t.id === paramTab)
      ? paramTab
      : availableTabs[0]?.id || 'logs';

  const [activeTab, setActiveTab] = useState<AuditTab>(defaultTab);

  useEffect(() => {
    const t = searchParams.get('tab') as AuditTab | null;
    if (t && availableTabs.some((a) => a.id === t)) {
      setActiveTab(t);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchTab = (next: AuditTab) => {
    setActiveTab(next);
    setPage(1);
    setSearchParams({ tab: next }, { replace: true });
  };

  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loginRows, setLoginRows] = useState<LoginRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [loginMethodFilter, setLoginMethodFilter] = useState('');
  const [loginResultFilter, setLoginResultFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [detailRow, setDetailRow] = useState<AuditRow | null>(null);

  const loadData = useCallback(async () => {
    if (availableTabs.length === 0) return;
    setLoading(true);
    setLoadError(null);
    try {
      const commonParams = {
        page,
        limit: 25,
        ...(search ? { search } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      };

      if (activeTab === 'login-history') {
        const resp = await auditService.loginHistory({
          ...commonParams,
          ...(loginMethodFilter ? { loginMethod: loginMethodFilter } : {}),
          ...(loginResultFilter ? { result: loginResultFilter } : {}),
        });
        setLoginRows(resp.data.data || []);
        setTotal(resp.data.meta?.total || (resp.data.data || []).length);
      } else if (activeTab === 'user-activity') {
        const resp = await auditService.userActivity({
          ...commonParams,
          ...(moduleFilter ? { module: moduleFilter } : {}),
        });
        setLogs(resp.data.data || []);
        setTotal(resp.data.meta?.total || (resp.data.data || []).length);
      } else {
        const resp = await auditService.list({
          ...commonParams,
          ...(moduleFilter ? { module: moduleFilter } : {}),
        });
        setLogs(resp.data.data || []);
        setTotal(resp.data.meta?.total || (resp.data.data || []).length);
      }
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [
    availableTabs.length,
    activeTab,
    page,
    search,
    moduleFilter,
    loginMethodFilter,
    loginResultFilter,
    startDate,
    endDate,
    showToast,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleExport = async () => {
    try {
      const resp = await auditService.exportCsv();
      downloadBlob(resp.data as Blob, 'audit-logs.csv');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  if (availableTabs.length === 0) {
    return <ForbiddenPage />;
  }

  const auditColumns: Column<AuditRow>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      sortable: true,
      render: (l) => <span className="text-xs whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</span>,
    },
    {
      key: 'userEmail',
      header: 'Actor & Role',
      render: (l) => (
        <div>
          <p className="text-xs font-medium">{l.userEmail || 'System'}</p>
          {l.userRole && <p className="text-[10px] text-slate-400">{l.userRole}</p>}
        </div>
      ),
    },
    {
      key: 'module',
      header: 'Module',
      render: (l) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono">
          {l.module}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <span className="text-xs font-semibold">{l.action}</span>,
    },
    {
      key: 'recordRef',
      header: 'Record Ref',
      render: (l) => <span className="font-mono text-xs">{l.recordRef || l.recordId || '—'}</span>,
    },
    {
      key: 'metadata',
      header: 'IP',
      render: (l) => <span className="font-mono text-[11px] text-slate-400">{l.metadata?.ip || '—'}</span>,
    },
  ];

  const loginColumns: Column<LoginRow>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      sortable: true,
      render: (r) => <span className="text-xs whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</span>,
    },
    {
      key: 'email',
      header: 'User',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold">{r.userName || r.email}</p>
          <p className="text-[11px] text-slate-400">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'assignedRole',
      header: 'Role',
      render: (r) => <span className="text-xs">{r.assignedRole || '—'}</span>,
    },
    {
      key: 'event',
      header: 'Event & Method',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.event}</p>
          <p className="text-[10px] uppercase text-slate-400">{r.loginMethod}</p>
        </div>
      ),
    },
    {
      key: 'result',
      header: 'Result',
      render: (r) => <StatusBadge status={r.result === 'success' ? 'Approved' : 'Failed'} />,
    },
    {
      key: 'browser',
      header: 'Device & Browser',
      render: (r) => (
        <span className="text-xs text-slate-500">
          {[r.browser, r.device].filter(Boolean).join(' • ') || '—'}
        </span>
      ),
    },
    {
      key: 'ipAddress',
      header: 'IP / Reason',
      render: (r) => (
        <div>
          <p className="font-mono text-[11px] text-slate-500">{r.ipAddress || '—'}</p>
          {r.failureReason && <p className="text-[10px] text-rose-500">{r.failureReason}</p>}
        </div>
      ),
    },
  ];

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            {activeTab === 'login-history' ? (
              <KeyRound className="w-6 h-6 text-emerald-600" />
            ) : activeTab === 'user-activity' ? (
              <Activity className="w-6 h-6 text-emerald-600" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-emerald-600" />
            )}
            Security Audit, Login &amp; Activity History
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Super Admin governed immutable trail of authentication events, sensitive record views, and financial actions.
          </p>
        </div>
        <PermissionGate permission={['audit.export', 'audit:export']}>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </PermissionGate>
      </div>

      <AnimatedTabs
        layoutId="audit-page-tabs"
        activeTab={activeTab}
        onChange={switchTab}
        tabs={availableTabs}
      />

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 shadow-card">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search user, action, IP, ref..."
          className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        />

        {activeTab === 'login-history' ? (
          <>
            <select
              value={loginMethodFilter}
              onChange={(e) => {
                setLoginMethodFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="">All Login Methods</option>
              <option value="password">Password</option>
              <option value="google">Google OAuth</option>
              <option value="refresh_token">Token Refresh</option>
              <option value="system">System</option>
            </select>
            <select
              value={loginResultFilter}
              onChange={(e) => {
                setLoginResultFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="">All Results</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
            </select>
          </>
        ) : (
          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by module"
            className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 lg:col-span-2"
          >
            <option value="">All Modules</option>
            {[
              'auth',
              'expenses',
              'vendors',
              'employees',
              'payroll',
              'invoices',
              'payments',
              'roles',
              'permissions',
              'users',
              'reports',
              'settings',
              'organizations',
              'audit',
            ].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}

        <input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        />
        <input
          type="date"
          aria-label="End date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        />
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load audit records" message={loadError} onRetry={loadData} />
      )}

      {activeTab === 'login-history' ? (
        <DataTable
          columns={loginColumns}
          data={loginRows}
          loading={loading}
          pageSize={25}
          emptyTitle="No login history matched"
          emptyDescription="Adjust filters or sign in / refresh tokens to inspect authentication events."
        />
      ) : (
        <DataTable
          columns={auditColumns}
          data={logs}
          loading={loading}
          pageSize={25}
          onRowClick={(row) => setDetailRow(row)}
          emptyTitle="No audit events matched"
          emptyDescription="Select another module or date filter to inspect security and user activity."
        />
      )}

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          Server Page {page} of {totalPages} ({total} total records)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <Drawer
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title="Audit Event Details"
        subtitle={detailRow ? `${detailRow.module}.${detailRow.action}` : ''}
      >
        {detailRow && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-1.5">
              <p><strong>Timestamp:</strong> {new Date(detailRow.createdAt).toLocaleString()}</p>
              <p><strong>Actor:</strong> {detailRow.userEmail || 'System'} ({detailRow.userRole || '—'})</p>
              <p><strong>Record Ref:</strong> <span className="font-mono">{detailRow.recordRef || detailRow.recordId || '—'}</span></p>
              <p><strong>IP:</strong> <span className="font-mono">{detailRow.metadata?.ip || '—'}</span></p>
              <p><strong>Endpoint:</strong> <span className="font-mono">{detailRow.metadata?.method} {detailRow.metadata?.path}</span></p>
            </div>

            {detailRow.previousValues && (
              <div>
                <p className="font-semibold text-slate-500 mb-1">Previous Values</p>
                <pre className="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11px] overflow-x-auto">
                  {JSON.stringify(detailRow.previousValues, null, 2)}
                </pre>
              </div>
            )}

            {detailRow.newValues && (
              <div>
                <p className="font-semibold text-emerald-600 mb-1">New Values</p>
                <pre className="p-3 rounded-xl bg-slate-900 text-emerald-200 text-[11px] overflow-x-auto">
                  {JSON.stringify(detailRow.newValues, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </AnimatedPage>
  );
};
