import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { organizationService, subscriptionService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  OrganizationDetailsResponse,
  PaginationMeta,
  PlatformDirectoryItem,
  PlatformOverviewResponse,
  SubscriptionPlanSummary,
} from '../types';
import { Drawer } from '../components/ui/Drawer';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedCard, AnimatedPage } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { DashboardSkeleton, SectionLoader, TableSkeleton } from '../components/ui/Loaders';
import { formatDate } from '../utils/format';

export const OrganizationsPage: React.FC = () => {
  const { user, activeOrganization, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const isPlatformAdmin = Boolean(user?.isSuperAdmin);

  // Platform Overview State
  const [overview, setOverview] = useState<PlatformOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(isPlatformAdmin);

  // Directory Query & Data State
  const [items, setItems] = useState<PlatformDirectoryItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanSummary[]>([]);

  // Filters & Sorting
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState<'all' | 'company' | 'personal'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [planFilter, setPlanFilter] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'createdAt' | 'name' | 'status' | 'expiresAt'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Non-Platform Admin Own Organization Details
  const [ownDetails, setOwnDetails] = useState<OrganizationDetailsResponse | null>(null);

  // Platform Detail Drawer State
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<OrganizationDetailsResponse | null>(null);

  // Create Organization Modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    contactPerson: '',
    gstin: '',
    businessType: '',
    defaultCurrency: 'INR',
    plan: 'enterprise',
    maxUsers: '',
  });

  // Safeguarded Activate / Suspend Modal
  const [statusTarget, setStatusTarget] = useState<{
    _id: string;
    name: string;
    workspaceType: 'company' | 'personal';
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusConfirmName, setStatusConfirmName] = useState('');
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Subscription Management Modal
  const [subTarget, setSubTarget] = useState<{
    _id: string;
    name: string;
    workspaceType: 'company' | 'personal';
    currentPlan: string;
    currentStatus: string;
  } | null>(null);
  const [subForm, setSubForm] = useState({
    plan: '',
    status: 'active',
    renewDays: '',
    maxUsersOverride: '',
    maxEmployeesOverride: '',
    clearOverrides: false,
    notes: '',
  });
  const [subSubmitting, setSubSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadPlatformData = useCallback(async () => {
    if (!isPlatformAdmin) {
      if (!activeOrganization?._id) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const resp = await organizationService.details(activeOrganization._id);
        setOwnDetails(resp.data.data as OrganizationDetailsResponse);
      } catch (err) {
        setLoadError(extractErrorMessage(err, 'Failed to load organization details'));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const [dirResp, overviewResp, plansResp] = await Promise.all([
        organizationService.platformDirectory({
          page,
          limit: 10,
          search: debouncedSearch || undefined,
          workspaceType: workspaceFilter,
          status: statusFilter,
          plan: planFilter || undefined,
          subscriptionStatus: subStatusFilter,
          sortBy,
          sortOrder,
        }),
        organizationService.platformOverview(),
        subscriptionService.listPlans({ includeInactive: true }),
      ]);

      setItems((dirResp.data.data || []) as PlatformDirectoryItem[]);
      if (dirResp.data.meta) {
        setPagination(dirResp.data.meta as PaginationMeta);
      }
      setOverview((overviewResp.data.data || null) as PlatformOverviewResponse | null);
      setPlans((plansResp.data.data || []) as SubscriptionPlanSummary[]);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load platform organizations');
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
      setOverviewLoading(false);
    }
  }, [
    isPlatformAdmin,
    activeOrganization?._id,
    page,
    debouncedSearch,
    workspaceFilter,
    statusFilter,
    planFilter,
    subStatusFilter,
    sortBy,
    sortOrder,
    showToast,
  ]);

  useEffect(() => {
    loadPlatformData();
  }, [loadPlatformData]);

  const businessPlans = useMemo(
    () => plans.filter((p) => p.workspaceType === 'business' && p.isActive),
    [plans]
  );

  const openDetailsDrawer = async (orgId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetails(null);
    try {
      const resp = await organizationService.details(orgId);
      setSelectedDetails(resp.data.data as OrganizationDetailsResponse);
    } catch (err) {
      setDetailError(extractErrorMessage(err, 'Failed to load workspace details'));
    } finally {
      setDetailLoading(false);
    }
  };

  const openStatusDialog = (item: PlatformDirectoryItem) => {
    setStatusTarget({
      _id: item._id,
      name: item.name,
      workspaceType: item.workspaceType,
      nextStatus: item.status === 'active' ? 'suspended' : 'active',
    });
    setStatusReason('');
    setStatusConfirmName('');
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget || statusSubmitting) return;
    if (statusConfirmName.trim().toLowerCase() !== statusTarget.name.trim().toLowerCase()) {
      showToast('Please enter the exact target workspace name to confirm', 'error');
      return;
    }
    if (statusReason.trim().length < 5) {
      showToast('Administrative reason must be at least 5 characters', 'error');
      return;
    }

    setStatusSubmitting(true);
    try {
      await organizationService.updateStatus(statusTarget._id, {
        status: statusTarget.nextStatus,
        reason: statusReason.trim(),
        confirmName: statusConfirmName.trim(),
      });
      showToast(
        `${statusTarget.name} ${statusTarget.nextStatus === 'suspended' ? 'suspended' : 'activated'}`,
        'success'
      );
      setStatusTarget(null);
      await loadPlatformData();
      if (detailOpen && selectedDetails?.workspace._id === statusTarget._id) {
        await openDetailsDrawer(statusTarget._id);
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const openSubscriptionModal = (item: {
    _id: string;
    name: string;
    workspaceType: 'company' | 'personal';
    planCode: string;
    rawStatus: string;
    overrides?: { maxUsers?: number | null; maxEmployees?: number | null };
    notes?: string | null;
  }) => {
    setSubTarget({
      _id: item._id,
      name: item.name,
      workspaceType: item.workspaceType,
      currentPlan: item.planCode,
      currentStatus: item.rawStatus,
    });
    setSubForm({
      plan: item.planCode,
      status: item.rawStatus,
      renewDays: '',
      maxUsersOverride:
        item.overrides?.maxUsers !== undefined && item.overrides?.maxUsers !== null
          ? String(item.overrides.maxUsers)
          : '',
      maxEmployeesOverride:
        item.overrides?.maxEmployees !== undefined && item.overrides?.maxEmployees !== null
          ? String(item.overrides.maxEmployees)
          : '',
      clearOverrides: false,
      notes: item.notes || '',
    });
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTarget || subSubmitting) return;
    setSubSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        plan: subForm.plan || undefined,
        status: subForm.status || undefined,
        clearCustomLimits: subForm.clearOverrides || undefined,
        notes: subForm.notes.trim() || undefined,
      };
      if (subForm.renewDays.trim()) {
        payload.renewDays = Number(subForm.renewDays);
      }
      if (!subForm.clearOverrides && (subForm.maxUsersOverride.trim() || subForm.maxEmployeesOverride.trim())) {
        payload.customLimits = {
          ...(subForm.maxUsersOverride.trim()
            ? { maxUsers: Number(subForm.maxUsersOverride) }
            : {}),
          ...(subForm.maxEmployeesOverride.trim()
            ? { maxEmployees: Number(subForm.maxEmployeesOverride) }
            : {}),
        };
      }

      await subscriptionService.updateWorkspaceSubscription(subTarget._id, payload);
      showToast(`Subscription updated for ${subTarget.name}`, 'success');
      setSubTarget(null);
      await loadPlatformData();
      if (detailOpen && selectedDetails?.workspace._id === subTarget._id) {
        await openDetailsDrawer(subTarget._id);
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubSubmitting(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        name: createForm.name.trim(),
        email: createForm.email.trim() || undefined,
        contactPerson: createForm.contactPerson.trim() || undefined,
        gstin: createForm.gstin.trim() || undefined,
        businessType: createForm.businessType.trim() || undefined,
        defaultCurrency: createForm.defaultCurrency,
        plan: createForm.plan,
      };
      if (createForm.maxUsers.trim()) {
        payload.maxUsers = Number(createForm.maxUsers);
      }
      await organizationService.create(payload);
      showToast('Company organization created', 'success');
      setShowCreate(false);
      setCreateForm({
        name: '',
        email: '',
        contactPerson: '',
        gstin: '',
        businessType: '',
        defaultCurrency: 'INR',
        plan: businessPlans[0]?.code || 'enterprise',
        maxUsers: '',
      });
      await loadPlatformData();
      await refreshProfile();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setCreating(false);
    }
  };

  // Non-Platform Super Admin view: scoped strictly to active company profile (no platform controls)
  if (!isPlatformAdmin) {
    return (
      <AnimatedPage className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Organization Profile</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Active workspace metadata, subscription limits, and member directory.
          </p>
        </div>

        {loadError && !loading && (
          <ErrorStateBanner
            title="Could not load organization profile"
            message={loadError}
            onRetry={loadPlatformData}
          />
        )}

        {loading ? (
          <SectionLoader label="Loading workspace profile..." />
        ) : !ownDetails ? (
          <EmptyState
            icon={Building2}
            title="No active organization"
            description="Switch to a valid organization workspace to view details."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <AnimatedCard className="lg:col-span-2 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{ownDetails.workspace.name}</h2>
                  <p className="text-xs font-mono text-slate-400">{ownDetails.workspace.slug}</p>
                </div>
                <StatusBadge status={ownDetails.workspace.status} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-slate-400">Currency</p>
                  <p className="font-semibold">{ownDetails.workspace.defaultCurrency}</p>
                </div>
                <div>
                  <p className="text-slate-400">GSTIN</p>
                  <p className="font-semibold">{ownDetails.workspace.gstin || 'Not configured'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Business Type</p>
                  <p className="font-semibold">{ownDetails.workspace.businessType || 'Standard'}</p>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  Authorized Members ({ownDetails.members.length})
                </p>
                <div className="space-y-1.5">
                  {ownDetails.members.slice(0, 8).map((m) => (
                    <div
                      key={m.membershipId}
                      className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50"
                    >
                      <span className="font-medium truncate">
                        {m.name} <span className="text-slate-400">({m.email})</span>
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {m.roles.map((r) => r.name).join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </AnimatedCard>

            <AnimatedCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  Subscription Plan
                </h3>
                <StatusBadge status={ownDetails.subscription.renewalStatus} />
              </div>
              <p className="text-base font-bold">{ownDetails.subscription.planName}</p>
              <p className="text-xs font-mono text-slate-400">
                License: {ownDetails.subscription.licenseKey}
              </p>
              <div className="text-xs space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="flex justify-between">
                  <span className="text-slate-500">Seats Used</span>
                  <span className="font-semibold">
                    {ownDetails.usage.activeUsers} / {ownDetails.subscription.effectiveLimits.maxUsers}
                  </span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Employees</span>
                  <span className="font-semibold">
                    {ownDetails.usage.employees} /{' '}
                    {ownDetails.subscription.effectiveLimits.maxEmployees || 'Unlimited'}
                  </span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Expires</span>
                  <span className="font-semibold">
                    {ownDetails.subscription.expiresAt
                      ? formatDate(ownDetails.subscription.expiresAt)
                      : 'No expiry'}
                  </span>
                </p>
              </div>
            </AnimatedCard>
          </div>
        )}
      </AnimatedPage>
    );
  }

  const totals = overview?.totals;
  const maxGrowth = Math.max(1, ...(overview?.growthTrend || []).map((g) => g.total));

  return (
    <AnimatedPage className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Platform Organizations Console</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
              <ShieldCheck className="w-3 h-3" />
              Platform Super Admin
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor all company and personal workspaces, subscriptions, limits, and account status controls.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadPlatformData}
            aria-label="Refresh directory"
            className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Create Organization</span>
          </button>
        </div>
      </div>

      {/* Platform Overview Cards */}
      {overviewLoading && !overview ? (
        <DashboardSkeleton />
      ) : totals ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <AnimatedCard hoverable className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Total Workspaces</span>
                <Building2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                {totals.totalWorkspaces}
              </p>
              <p className="text-[11px] text-slate-500">
                {totals.companyWorkspaces} Company • {totals.personalWorkspaces} Personal
              </p>
            </AnimatedCard>

            <AnimatedCard hoverable className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Workspace Status</span>
                <Activity className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {totals.activeWorkspaces}{' '}
                <span className="text-xs font-semibold text-slate-400">active</span>
              </p>
              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                {totals.suspendedWorkspaces} suspended • {totals.activeMemberships} memberships
              </p>
            </AnimatedCard>

            <AnimatedCard hoverable className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Active &amp; Trial Plans</span>
                <CreditCard className="w-4 h-4 text-sky-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                {totals.activeSubscriptions + totals.trialSubscriptions}
              </p>
              <p className="text-[11px] text-slate-500">
                {totals.activeSubscriptions} Active • {totals.trialSubscriptions} Trial
              </p>
            </AnimatedCard>

            <AnimatedCard hoverable className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Renewal &amp; Expiry Alerts</span>
                <CalendarClock className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                {totals.expiredSubscriptions + totals.expiringSoonSubscriptions}
              </p>
              <p className="text-[11px] text-slate-500">
                {totals.expiredSubscriptions} Expired • {totals.expiringSoonSubscriptions} Expiring (&le;14d)
              </p>
            </AnimatedCard>
          </div>

          {/* Plan Distribution & Workspace Growth */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <AnimatedCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Subscription Plan Distribution</h2>
                <span className="text-[11px] text-slate-400">Configured DB tiers</span>
              </div>
              {overview.planDistribution.length === 0 ? (
                <p className="text-xs text-slate-400">No active workspace subscriptions yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.planDistribution.map((item) => {
                    const pct =
                      totals.totalWorkspaces > 0
                        ? Math.round((item.count / totals.totalWorkspaces) * 100)
                        : 0;
                    return (
                      <div key={`${item.workspaceType}:${item.planCode}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2">
                            {item.planName}
                            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                              {item.workspaceType}
                            </span>
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.workspaceType === 'individual' ? 'bg-emerald-500' : 'bg-indigo-500'
                            }`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </AnimatedCard>

            <AnimatedCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  6-Month Workspace Onboarding Growth
                </h2>
                <span className="text-[11px] text-slate-400">Company vs Personal</span>
              </div>
              <div className="grid grid-cols-6 gap-2 items-end h-32 pt-4">
                {overview.growthTrend.map((b) => {
                  const pct = Math.round((b.total / maxGrowth) * 100);
                  return (
                    <div key={b.month} className="flex flex-col items-center gap-1 h-full justify-end">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {b.total}
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t-lg bg-gradient-to-t from-emerald-600 to-teal-400 transition-all"
                          style={{ height: `${Math.max(b.total > 0 ? 14 : 6, pct)}%` }}
                          title={`${b.label}: ${b.company} Company, ${b.personal} Personal`}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400">{b.label}</span>
                    </div>
                  );
                })}
              </div>
            </AnimatedCard>
          </div>
        </>
      ) : null}

      {/* Organization Directory Filters */}
      <AnimatedCard className="overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, slug, email, or admin..."
              aria-label="Search organizations"
              className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-emerald-500"
            />
          </div>

          <select
            aria-label="Filter by workspace type"
            value={workspaceFilter}
            onChange={(e) => {
              setWorkspaceFilter(e.target.value as 'all' | 'company' | 'personal');
              setPage(1);
            }}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Types</option>
            <option value="company">Company Only</option>
            <option value="personal">Personal Only</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended');
              setPage(1);
            }}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>

          <select
            aria-label="Filter by subscription plan"
            value={planFilter}
            onChange={(e) => {
              setPlanFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <option value="">All Plans</option>
            {plans.map((p) => (
              <option key={p._id} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by subscription health"
            value={subStatusFilter}
            onChange={(e) => {
              setSubStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <option value="all">All Subscription States</option>
            <option value="active">Active Plan</option>
            <option value="trial">Trial</option>
            <option value="expiring_soon">Expiring Soon (&le;14d)</option>
            <option value="expired">Expired</option>
            <option value="suspended">Suspended Sub</option>
          </select>

          <select
            aria-label="Sort directory"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, ord] = e.target.value.split(':');
              setSortBy(field as 'createdAt' | 'name' | 'status' | 'expiresAt');
              setSortOrder(ord as 'asc' | 'desc');
              setPage(1);
            }}
            className="h-9 px-3 text-xs font-medium rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <option value="createdAt:desc">Newest First</option>
            <option value="name:asc">Name (A-Z)</option>
            <option value="expiresAt:asc">Earliest Expiry</option>
            <option value="status:asc">Status</option>
          </select>
        </div>

        {loadError && !loading && (
          <div className="p-4">
            <ErrorStateBanner
              title="Directory load error"
              message={loadError}
              onRetry={loadPlatformData}
            />
          </div>
        )}

        {loading ? (
          <div className="p-4">
            <table className="w-full">
              <tbody>
                <TableSkeleton rows={5} />
              </tbody>
            </table>
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Building2}
              title="No matching workspaces found"
              description="Try clearing search filters or creating a new company organization."
            />
          </div>
        ) : (
          <>
            {/* Desktop Directory Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50/90 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Workspace</th>
                    <th className="px-4 py-3 font-semibold">Owner / Admin</th>
                    <th className="px-4 py-3 font-semibold text-center">Members</th>
                    <th className="px-4 py-3 font-semibold">Plan &amp; Expiry</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((item) => (
                    <tr
                      key={item._id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              item.workspaceType === 'personal'
                                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                            }`}
                          >
                            {item.workspaceType === 'personal' ? (
                              <UserIcon className="w-4 h-4" />
                            ) : (
                              <Building2 className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[11px] font-mono text-slate-400 truncate max-w-[130px]">
                                {item.slug}
                              </span>
                              <StatusBadge status={item.workspaceType} />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                          {item.primaryContact.name}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate max-w-[160px]">
                          {item.primaryContact.email || 'No email'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {item.memberCount}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {item.subscription.planName}
                          </span>
                          <StatusBadge status={item.subscription.renewalStatus} />
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {item.subscription.expiresAt
                            ? `Exp: ${formatDate(item.subscription.expiresAt)}`
                            : 'No expiry'}{' '}
                          • Max {item.subscription.effectiveLimits.maxUsers} seats
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailsDrawer(item._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openSubscriptionModal({
                                _id: item._id,
                                name: item.name,
                                workspaceType: item.workspaceType,
                                planCode: item.subscription.planCode,
                                rawStatus: item.subscription.rawStatus,
                                overrides: item.subscription.overrides,
                                notes: item.subscription.notes,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                          >
                            Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => openStatusDialog(item)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              item.status === 'active'
                                ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            }`}
                          >
                            {item.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <div key={item._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{item.name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{item.slug}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <StatusBadge status={item.workspaceType} />
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                    <span>Owner: {item.primaryContact.name}</span>
                    <span>Members: {item.memberCount}</span>
                    <span>Plan: {item.subscription.planName}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openDetailsDrawer(item._id)}
                      className="flex-1 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => openStatusDialog(item)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                        item.status === 'active'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                      }`}
                    >
                      {item.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Server-side Pagination Bar */}
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
                {pagination.total} workspaces)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </AnimatedCard>

      {/* Organization / Workspace Details Drawer */}
      <Drawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedDetails?.workspace.name || 'Workspace Details'}
        subtitle={
          selectedDetails
            ? `${selectedDetails.workspace.workspaceType?.toUpperCase()} • ${selectedDetails.workspace.slug}`
            : undefined
        }
      >
        {detailLoading ? (
          <SectionLoader label="Loading organization profile..." />
        ) : detailError ? (
          <ErrorStateBanner title="Failed to load details" message={detailError} />
        ) : selectedDetails ? (
          <div className="space-y-5 text-xs">
            {selectedDetails.privacyNotice && (
              <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-emerald-800 dark:text-emerald-200">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{selectedDetails.privacyNotice}</p>
              </div>
            )}

            {/* Status & Quick Admin Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedDetails.workspace.workspaceType || 'company'} />
                <StatusBadge status={selectedDetails.workspace.status} />
                <StatusBadge status={selectedDetails.subscription.renewalStatus} />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openSubscriptionModal({
                      _id: selectedDetails.workspace._id,
                      name: selectedDetails.workspace.name,
                      workspaceType: selectedDetails.workspace.workspaceType || 'company',
                      planCode: selectedDetails.subscription.planCode,
                      rawStatus: selectedDetails.subscription.rawStatus,
                      overrides: selectedDetails.subscription.overrides,
                      notes: selectedDetails.subscription.notes,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
                >
                  Manage Plan
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setStatusTarget({
                      _id: selectedDetails.workspace._id,
                      name: selectedDetails.workspace.name,
                      workspaceType: selectedDetails.workspace.workspaceType || 'company',
                      nextStatus:
                        selectedDetails.workspace.status === 'active' ? 'suspended' : 'active',
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    selectedDetails.workspace.status === 'active'
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {selectedDetails.workspace.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>

            {/* Metadata Profile */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Workspace Metadata
              </h4>
              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <div>
                  <p className="text-slate-400">Currency</p>
                  <p className="font-semibold">{selectedDetails.workspace.defaultCurrency}</p>
                </div>
                <div>
                  <p className="text-slate-400">Created</p>
                  <p className="font-semibold">
                    {selectedDetails.workspace.createdAt
                      ? formatDate(selectedDetails.workspace.createdAt)
                      : 'N/A'}
                  </p>
                </div>
                {selectedDetails.workspace.workspaceType === 'company' ? (
                  <>
                    <div>
                      <p className="text-slate-400">Contact Person</p>
                      <p className="font-semibold">
                        {selectedDetails.workspace.contactPerson || 'Not specified'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">GSTIN</p>
                      <p className="font-semibold">
                        {selectedDetails.workspace.gstin || 'Not configured'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Business Type</p>
                      <p className="font-semibold">
                        {selectedDetails.workspace.businessType || 'Standard'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Email</p>
                      <p className="font-semibold truncate">
                        {selectedDetails.workspace.email || 'Not set'}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="text-slate-400">Personal Owner</p>
                      <p className="font-semibold">{selectedDetails.owner?.name || 'Owner'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Owner Email</p>
                      <p className="font-semibold truncate">
                        {selectedDetails.owner?.email || selectedDetails.workspace.email || 'N/A'}
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Subscription, Effective Limits & Numeric Usage */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Subscription, Limits &amp; Usage
              </h4>
              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-sm">{selectedDetails.subscription.planName}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {selectedDetails.subscription.licenseKey}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">
                      {selectedDetails.subscription.expiresAt
                        ? `Expires ${formatDate(selectedDetails.subscription.expiresAt)}`
                        : 'No Expiry'}
                    </p>
                    {selectedDetails.subscription.daysRemaining !== null && (
                      <p className="text-[11px] text-slate-400">
                        {selectedDetails.subscription.daysRemaining} days left
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-slate-400">Seats</p>
                    <p className="font-bold">
                      {selectedDetails.usage.activeUsers} /{' '}
                      {selectedDetails.subscription.effectiveLimits.maxUsers}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Employees</p>
                    <p className="font-bold">
                      {selectedDetails.usage.employees} /{' '}
                      {selectedDetails.subscription.effectiveLimits.maxEmployees || '∞'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Monthly Txns</p>
                    <p className="font-bold">
                      {selectedDetails.usage.monthlyTransactions} /{' '}
                      {selectedDetails.subscription.effectiveLimits.maxMonthlyTransactions ?? '∞'}
                    </p>
                  </div>
                </div>

                {selectedDetails.companyCounts && (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <p className="text-slate-400">Vendors</p>
                      <p className="font-bold">{selectedDetails.companyCounts.vendors}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Invoices</p>
                      <p className="font-bold">{selectedDetails.companyCounts.invoices}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Payroll Runs</p>
                      <p className="font-bold">{selectedDetails.companyCounts.payrollRuns}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Members & Assigned Roles */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                Members &amp; Assigned Roles ({selectedDetails.members.length})
              </h4>
              <div className="space-y-1.5">
                {selectedDetails.members.map((m) => (
                  <div
                    key={m.membershipId}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{m.name}</p>
                      <p className="text-[11px] text-slate-400 truncate">{m.email}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold text-[11px]">
                        {m.roles.map((r) => r.name).join(', ') || 'Member'}
                      </span>
                      <p className="text-[10px] text-slate-400 mt-0.5">{m.membershipStatus}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Administrative Audit History */}
            {selectedDetails.recentAdminAudit.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">
                  Recent Administrative Audit Trail
                </h4>
                <div className="space-y-1.5">
                  {selectedDetails.recentAdminAudit.map((aud) => (
                    <div
                      key={aud._id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                          {aud.action}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {formatDate(aud.createdAt)}
                        </span>
                      </div>
                      {aud.newValues && (aud.newValues as { reason?: string }).reason && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                          Reason: {(aud.newValues as { reason?: string }).reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Safeguarded Activate / Suspend Modal */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={
          statusTarget?.nextStatus === 'suspended'
            ? 'Confirm Workspace Suspension'
            : 'Confirm Workspace Activation'
        }
        size="sm"
      >
        {statusTarget && (
          <form onSubmit={handleConfirmStatusChange} className="space-y-3.5">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Target: {statusTarget.name} ({statusTarget.workspaceType})
                </p>
                <p className="mt-0.5">
                  {statusTarget.nextStatus === 'suspended'
                    ? 'Suspending blocks workspace access immediately while preserving all financial records and memberships untouched.'
                    : 'Activating restores workspace login and authorized operations cleanly.'}
                </p>
              </div>
            </div>

            <FormField label="Administrative Reason" required>
              <textarea
                required
                rows={2}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="e.g. Non-payment review or compliance hold (min 5 chars)"
                className={`${inputCls} py-2 h-auto`}
              />
            </FormField>

            <FormField label={`Type "${statusTarget.name}" to confirm`} required>
              <input
                required
                value={statusConfirmName}
                onChange={(e) => setStatusConfirmName(e.target.value)}
                placeholder={statusTarget.name}
                className={inputCls}
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <SubmitButton
                loading={statusSubmitting}
                disabled={
                  statusConfirmName.trim().toLowerCase() !== statusTarget.name.trim().toLowerCase() ||
                  statusReason.trim().length < 5
                }
                label={
                  statusTarget.nextStatus === 'suspended'
                    ? 'Confirm Suspend'
                    : 'Confirm Activate'
                }
                loadingLabel="Updating..."
                className={
                  statusTarget.nextStatus === 'suspended'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : undefined
                }
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Manage Subscription / Renewal Modal */}
      <Modal
        open={Boolean(subTarget)}
        onClose={() => setSubTarget(null)}
        title={`Manage Subscription • ${subTarget?.name || ''}`}
        size="md"
      >
        {subTarget && (
          <form onSubmit={handleSaveSubscription} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Subscription Plan">
                <select
                  value={subForm.plan}
                  onChange={(e) => setSubForm({ ...subForm, plan: e.target.value })}
                  className={selectCls}
                >
                  {plans
                    .filter(
                      (p) =>
                        p.isActive &&
                        p.workspaceType ===
                          (subTarget.workspaceType === 'personal' ? 'individual' : 'business')
                    )
                    .map((p) => (
                      <option key={p._id} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </FormField>

              <FormField label="Subscription Status">
                <select
                  value={subForm.status}
                  onChange={(e) => setSubForm({ ...subForm, status: e.target.value })}
                  className={selectCls}
                >
                  <option value="active">Active</option>
                  <option value="trial">Trial</option>
                  <option value="expired">Expired</option>
                  <option value="suspended">Suspended</option>
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Extend / Renew (Days)">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  placeholder="e.g. 365"
                  value={subForm.renewDays}
                  onChange={(e) => setSubForm({ ...subForm, renewDays: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Max Users Override">
                <input
                  type="number"
                  min={1}
                  placeholder="Plan default"
                  disabled={subForm.clearOverrides}
                  value={subForm.maxUsersOverride}
                  onChange={(e) => setSubForm({ ...subForm, maxUsersOverride: e.target.value })}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Max Employees Override">
                <input
                  type="number"
                  min={0}
                  placeholder="Plan default"
                  disabled={subForm.clearOverrides}
                  value={subForm.maxEmployeesOverride}
                  onChange={(e) =>
                    setSubForm({ ...subForm, maxEmployeesOverride: e.target.value })
                  }
                  className={inputCls}
                />
              </FormField>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={subForm.clearOverrides}
                onChange={(e) => setSubForm({ ...subForm, clearOverrides: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600"
              />
              Reset organization-level overrides back to Plan defaults
            </label>

            <FormField label="Administrative Notes">
              <input
                placeholder="Optional audit note for renewal or manual override"
                value={subForm.notes}
                onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })}
                className={inputCls}
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <SubmitButton
                loading={subSubmitting}
                label="Save Subscription"
                loadingLabel="Saving..."
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Create Company Organization Modal */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Company Organization"
        size="md"
      >
        <form onSubmit={handleCreateOrg} className="space-y-3">
          <FormField label="Organization Name" required>
            <input
              required
              placeholder="Acme Technologies Pvt Ltd"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Business Email">
              <input
                type="email"
                placeholder="finance@acme.com"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className={inputCls}
              />
            </FormField>
            <FormField label="Contact Person">
              <input
                placeholder="Primary admin name"
                value={createForm.contactPerson}
                onChange={(e) => setCreateForm({ ...createForm, contactPerson: e.target.value })}
                className={inputCls}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="GSTIN">
              <input
                placeholder="27AABCA1234Z1Z5"
                value={createForm.gstin}
                onChange={(e) =>
                  setCreateForm({ ...createForm, gstin: e.target.value.toUpperCase() })
                }
                className={inputCls}
              />
            </FormField>
            <FormField label="Subscription Plan">
              <select
                value={createForm.plan}
                onChange={(e) => setCreateForm({ ...createForm, plan: e.target.value })}
                className={selectCls}
              >
                {(businessPlans.length > 0
                  ? businessPlans
                  : [
                      { _id: '1', code: 'starter', name: 'Business Starter' },
                      { _id: '2', code: 'growth', name: 'Business Growth' },
                      { _id: '3', code: 'enterprise', name: 'Business Enterprise' },
                    ]
                ).map((p) => (
                  <option key={p._id} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Currency">
              <select
                value={createForm.defaultCurrency}
                onChange={(e) => setCreateForm({ ...createForm, defaultCurrency: e.target.value })}
                className={selectCls}
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </FormField>
            <FormField label="Custom Seat Override">
              <input
                type="number"
                min={1}
                placeholder="Plan default"
                value={createForm.maxUsers}
                onChange={(e) => setCreateForm({ ...createForm, maxUsers: e.target.value })}
                className={inputCls}
              />
            </FormField>
          </div>
          <SubmitButton
            loading={creating}
            label="Create Organization"
            loadingLabel="Creating..."
            className="w-full"
          />
        </form>
      </Modal>
    </AnimatedPage>
  );
};
