import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Trash2,
  ShieldAlert,
  Copy,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  Search,
  RotateCcw,
  Save,
  History,
  UserCheck,
  Shield,
  ArrowRight,
} from 'lucide-react';
import { rbacService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/ui/Modal';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PermissionGate } from '../components/ui/PermissionGate';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedPage, AnimatedCard, AnimatedTabs } from '../components/motion/MotionPrimitives';
import { FormSection, FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionLoader } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatDate } from '../utils/format';

interface RoleItem {
  _id: string;
  name: string;
  slug: string;
  isSystem: boolean;
  description?: string;
  inheritsFrom?: { _id: string; name: string } | null;
  permissions: string[];
  assignmentCount?: number;
  updatedAt?: string;
}

interface PermissionItem {
  key: string;
  module: string;
  page?: string;
  action: string;
  description: string;
}

interface AssignmentRow {
  membershipId: string;
  user: { _id: string; name: string; email: string; isSuperAdmin?: boolean; status: string };
  organization?: { _id: string; name: string; slug: string };
  roles: Array<{ _id: string; name: string; slug: string; permissions?: string[] }>;
  directPermissions: string[];
  deniedPermissions: string[];
  department?: string;
  status: string;
  assignedBy?: { _id: string; name: string; email: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

interface RoleHistoryRow {
  _id: string;
  action: string;
  module?: string;
  roleName?: string;
  newRoles: string[];
  previousRoles: string[];
  previousPermissions?: string[];
  newPermissions?: string[];
  targetUserId?: { name: string; email: string };
  targetUserName?: string;
  targetUserEmail?: string;
  changedBy?: { name: string; email?: string };
  actingUserName?: string;
  actingUserEmail?: string;
  actingUserRole?: string;
  organizationId?: { name: string; slug?: string } | null;
  ipAddress?: string;
  reason?: string;
  createdAt: string;
}

const DELEGATED_AUDIT_KEYS = [
  { key: 'audit.login.read', label: 'Login History (audit.login.read)' },
  { key: 'audit.activity.read', label: 'User Activity (audit.activity.read)' },
  { key: 'audit.roles.read', label: 'Role Assignment History (audit.roles.read)' },
  { key: 'audit.permissions.read', label: 'Permission Change History (audit.permissions.read)' },
  { key: 'audit.security.read', label: 'Security Audit Logs (audit.security.read)' },
  { key: 'audit.export', label: 'Audit CSV Export (audit.export)' },
];

type RolesTab = 'matrix' | 'assignments' | 'history';

export const RolesPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const canViewHistory = Boolean(
    user?.isSuperAdmin || hasPermission(['audit.roles.read', 'audit.permissions.read'])
  );

  const initialTabParam = searchParams.get('tab') as RolesTab | null;
  const [activeTab, setActiveTab] = useState<RolesTab>(
    initialTabParam === 'history' && canViewHistory
      ? 'history'
      : initialTabParam === 'assignments'
        ? 'assignments'
        : 'matrix'
  );

  useEffect(() => {
    const t = searchParams.get('tab') as RolesTab | null;
    if (t === 'history' && canViewHistory) setActiveTab('history');
    else if (t === 'assignments') setActiveTab('assignments');
    else if (t === 'matrix') setActiveTab('matrix');
  }, [searchParams, canViewHistory]);

  const switchTab = (next: RolesTab) => {
    setActiveTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [compareRoleId, setCompareRoleId] = useState<string>('');
  const [roleSearch, setRoleSearch] = useState('');
  const [moduleSearch, setModuleSearch] = useState('');
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});

  // History filters & pagination
  const [history, setHistory] = useState<RoleHistoryRow[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearch, setHistorySearch] = useState('');
  const [historyAction, setHistoryAction] = useState('');
  const [historyRole, setHistoryRole] = useState('');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyDetail, setHistoryDetail] = useState<RoleHistoryRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Create Role modal
  const [showCreate, setShowCreate] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [inheritsFrom, setInheritsFrom] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<string[]>([]);

  // Edit User Assignment modal
  const [assignTarget, setAssignTarget] = useState<AssignmentRow | null>(null);
  const [assignRoleIds, setAssignRoleIds] = useState<string[]>([]);
  const [assignDirectPerms, setAssignDirectPerms] = useState<string[]>([]);
  const [assignReason, setAssignReason] = useState('');

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [rResp, pResp, aResp] = await Promise.all([
        rbacService.roles(),
        rbacService.permissions(),
        rbacService.assignments().catch(() => ({ data: { data: [] } })),
      ]);
      const rList: RoleItem[] = rResp.data.data || [];
      setRoles(rList);
      setPermissions(pResp.data.data || []);
      setAssignments(aResp.data.data || []);

      if (rList.length) {
        setSelectedRoleId((prev) => prev && rList.some((r) => r._id === prev) ? prev : rList[0]._id);
      }
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadHistory = useCallback(async () => {
    if (!canViewHistory) return;
    setHistoryLoading(true);
    try {
      const resp = await rbacService.history({
        page: historyPage,
        limit: 15,
        ...(historySearch ? { search: historySearch } : {}),
        ...(historyAction ? { action: historyAction } : {}),
        ...(historyRole ? { role: historyRole } : {}),
        ...(historyStartDate ? { startDate: historyStartDate } : {}),
        ...(historyEndDate ? { endDate: historyEndDate } : {}),
      });
      setHistory(resp.data.data || []);
      setHistoryTotal(resp.data.meta?.total || (resp.data.data || []).length);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setHistoryLoading(false);
    }
  }, [canViewHistory, historyPage, historySearch, historyAction, historyRole, historyStartDate, historyEndDate, showToast]);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const selectedRole = useMemo(
    () => roles.find((r) => r._id === selectedRoleId) || null,
    [roles, selectedRoleId]
  );

  useEffect(() => {
    if (selectedRole) {
      setDraftPerms([...selectedRole.permissions]);
    }
  }, [selectedRole]);

  const compareRole = useMemo(
    () => roles.find((r) => r._id === compareRoleId) || null,
    [roles, compareRoleId]
  );

  const filteredRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    );
  }, [roles, roleSearch]);

  const groupedPerms = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    const mq = moduleSearch.trim().toLowerCase();
    for (const p of permissions) {
      if (
        mq &&
        !p.module.toLowerCase().includes(mq) &&
        !(p.page || '').toLowerCase().includes(mq) &&
        !p.key.toLowerCase().includes(mq)
      ) {
        continue;
      }
      const list = map.get(p.module) || [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries());
  }, [permissions, moduleSearch]);

  const isRoleEditable = Boolean(
    selectedRole &&
      selectedRole.slug !== 'super_admin' &&
      (!selectedRole.isSystem || user?.isSuperAdmin) &&
      hasPermission('roles:update')
  );

  const hasUnsavedMatrixChanges = useMemo(() => {
    if (!selectedRole) return false;
    const orig = new Set(selectedRole.permissions);
    const curr = new Set(draftPerms);
    if (orig.size !== curr.size) return true;
    for (const p of orig) if (!curr.has(p)) return true;
    return false;
  }, [selectedRole, draftPerms]);

  const handleToggleDraftPerm = (key: string) => {
    if (!isRoleEditable) return;
    setDraftPerms((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectModuleAll = (perms: PermissionItem[], enable: boolean) => {
    if (!isRoleEditable) return;
    const keys = perms.map((p) => p.key);
    setDraftPerms((prev) => {
      const set = new Set(prev);
      for (const k of keys) {
        if (enable) set.add(k);
        else set.delete(k);
      }
      return Array.from(set);
    });
  };

  const handleSelectAllPerms = (enable: boolean) => {
    if (!isRoleEditable) return;
    if (!enable) {
      setDraftPerms([]);
      return;
    }
    const allowed = permissions
      .map((p) => p.key)
      .filter((k) => user?.isSuperAdmin || !k.startsWith('audit'));
    setDraftPerms(allowed);
  };

  const handleSaveMatrix = async () => {
    if (!selectedRole || !isRoleEditable) return;
    setSubmitting(true);
    try {
      await rbacService.updateRole(selectedRole._id, { permissions: draftPerms });
      showToast(`Saved permission matrix for "${selectedRole.name}"`, 'success');
      setShowSaveConfirm(false);
      await loadCoreData();
      await loadHistory();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicateRole = async (role: RoleItem) => {
    try {
      const resp = await rbacService.duplicateRole(role._id, { name: `${role.name} Copy` });
      showToast(`Created copy "${resp.data.data.name}"`, 'success');
      await loadCoreData();
      setSelectedRoleId(resp.data.data._id);
      await loadHistory();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const resp = await rbacService.createRole({
        name: newRoleName,
        description: newRoleDesc,
        inheritsFrom: inheritsFrom || null,
        permissions: newRolePerms,
      });
      showToast('Custom role created', 'success');
      setShowCreate(false);
      setNewRoleName('');
      setNewRoleDesc('');
      setInheritsFrom('');
      setNewRolePerms([]);
      await loadCoreData();
      setSelectedRoleId(resp.data.data._id);
      await loadHistory();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await rbacService.deleteRole(deleteTarget._id);
      showToast(`Role "${deleteTarget.name}" deleted`, 'success');
      if (selectedRoleId === deleteTarget._id) setSelectedRoleId(null);
      setDeleteTarget(null);
      await loadCoreData();
      await loadHistory();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || assignRoleIds.length === 0) return;
    setSubmitting(true);
    try {
      await rbacService.assignUserRoles(assignTarget.user._id, {
        roleIds: assignRoleIds,
        ...(user?.isSuperAdmin ? { directPermissions: assignDirectPerms } : {}),
        reason: assignReason || undefined,
      });
      showToast(`Updated role assignment for ${assignTarget.user.name}`, 'success');
      setAssignTarget(null);
      setAssignReason('');
      await loadCoreData();
      await loadHistory();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAllGroups = (collapse: boolean) => {
    const next: Record<string, boolean> = {};
    for (const [mod] of groupedPerms) next[mod] = collapse;
    setCollapsedModules(next);
  };

  const tabs: Array<{ id: RolesTab; label: string }> = [
    { id: 'matrix', label: 'Roles & Permission Matrix' },
    { id: 'assignments', label: 'User Role Assignments' },
    ...(canViewHistory ? [{ id: 'history' as const, label: 'Assignment & Permission History' }] : []),
  ];

  const historyTotalPages = Math.max(1, Math.ceil(historyTotal / 15));

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Roles &amp; Granular Permissions</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Enterprise RBAC matrix, custom role builder with inheritance, audit delegation, and immutable history.
          </p>
        </div>
        <PermissionGate permission="roles:create">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Create Custom Role</span>
          </button>
        </PermissionGate>
      </div>

      <AnimatedTabs
        layoutId="roles-page-tabs"
        activeTab={activeTab}
        onChange={switchTab}
        tabs={tabs}
      />

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load RBAC configuration" message={loadError} onRetry={loadCoreData} />
      )}

      {loading ? (
        <SectionLoader label="Loading enterprise RBAC catalog..." />
      ) : activeTab === 'matrix' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT PANEL: Roles List */}
          <AnimatedCard className="lg:col-span-4 p-4 space-y-3 h-fit">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search roles..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {filteredRoles.map((r) => {
                const isSelected = selectedRole?._id === r._id;
                return (
                  <div
                    key={r._id}
                    onClick={() => setSelectedRoleId(r._id)}
                    className={`p-3 rounded-xl cursor-pointer border transition-all ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-xs'
                        : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-sm">{r.name}</span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                              r.slug === 'super_admin'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : r.isSystem
                                  ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                            }`}
                          >
                            {r.slug === 'super_admin' ? 'Root Authority' : r.isSystem ? 'System' : 'Custom'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{r.description}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {r.slug !== 'super_admin' && (
                          <PermissionGate permission="roles:create">
                            <button
                              type="button"
                              title="Duplicate role"
                              aria-label={`Duplicate role ${r.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateRole(r);
                              }}
                              className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-lg hover:bg-white dark:hover:bg-slate-900 transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </PermissionGate>
                        )}
                        {!r.isSystem && (
                          <PermissionGate permission="roles:delete">
                            <button
                              type="button"
                              title="Delete custom role"
                              aria-label={`Delete role ${r.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTarget(r);
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white dark:hover:bg-slate-900 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </PermissionGate>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/70">
                      <span>{r.assignmentCount ?? 0} assigned user{(r.assignmentCount ?? 0) === 1 ? '' : 's'}</span>
                      <span>{r.permissions.length} perms</span>
                    </div>
                    {r.inheritsFrom && (
                      <p className="text-[10px] text-indigo-600 dark:text-indigo-400 mt-1">
                        Inherits from: {r.inheritsFrom.name}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </AnimatedCard>

          {/* RIGHT PANEL: Permission Matrix */}
          <AnimatedCard className="lg:col-span-8 p-5 space-y-4">
            {selectedRole ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold">{selectedRole.name} — Permission Matrix</h2>
                      <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        {draftPerms.length} selected
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedRole.slug === 'super_admin'
                        ? 'Super Admin holds unrestricted platform-wide authority and cannot be downgraded.'
                        : isRoleEditable
                          ? 'Toggle module/action permissions below, then click Save Changes.'
                          : 'Read-only view of standardized role permissions.'}
                      {selectedRole.updatedAt && ` • Last updated ${formatDate(selectedRole.updatedAt)}`}
                    </p>
                  </div>

                  {isRoleEditable && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!hasUnsavedMatrixChanges}
                        onClick={() => setDraftPerms([...selectedRole.permissions])}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset
                      </button>
                      <button
                        type="button"
                        disabled={!hasUnsavedMatrixChanges}
                        onClick={() => setShowSaveConfirm(true)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 shadow-xs"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Changes
                      </button>
                    </div>
                  )}
                </div>

                {/* Toolbar: Search modules, Compare with role, Select All / Deselect All, Expand/Collapse */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                    <div className="relative flex-1 max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={moduleSearch}
                        onChange={(e) => setModuleSearch(e.target.value)}
                        placeholder="Filter modules or actions..."
                        className="w-full h-9 pl-8 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <select
                      aria-label="Compare permissions with role"
                      value={compareRoleId}
                      onChange={(e) => setCompareRoleId(e.target.value)}
                      className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="">Compare with role...</option>
                      {roles
                        .filter((r) => r._id !== selectedRole._id)
                        .map((r) => (
                          <option key={r._id} value={r._id}>
                            Compare: {r.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isRoleEditable && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectAllPerms(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100"
                        >
                          <CheckSquare className="w-3.5 h-3.5" /> Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectAllPerms(false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold hover:bg-slate-200"
                        >
                          <Square className="w-3.5 h-3.5" /> Deselect All
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleAllGroups(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAllGroups(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>

                {compareRole && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900 text-[11px] flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                      Comparing {selectedRole.name} vs {compareRole.name}:
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{draftPerms.filter((p) => !compareRole.permissions.includes(p)).length} extra in {selectedRole.name}
                    </span>
                    <span className="text-amber-700 dark:text-amber-400">
                      {compareRole.permissions.filter((p) => !draftPerms.includes(p)).length} only in {compareRole.name}
                    </span>
                  </div>
                )}

                <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                  {groupedPerms.map(([mod, perms]) => {
                    const isCollapsed = Boolean(collapsedModules[mod]);
                    const activeCount = perms.filter((p) => draftPerms.includes(p.key)).length;
                    return (
                      <div
                        key={mod}
                        className="rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 overflow-hidden"
                      >
                        <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-100/70 dark:bg-slate-800/80">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedModules((prev) => ({ ...prev, [mod]: !prev[mod] }))
                            }
                            className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            )}
                            <span>{mod}</span>
                            <span className="text-[10px] font-mono font-normal text-slate-500">
                              ({activeCount}/{perms.length})
                            </span>
                          </button>

                          {isRoleEditable && (
                            <div className="flex items-center gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => handleSelectModuleAll(perms, true)}
                                className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                              >
                                Select all
                              </button>
                              <span className="text-slate-300 dark:text-slate-600">|</span>
                              <button
                                type="button"
                                onClick={() => handleSelectModuleAll(perms, false)}
                                className="text-slate-500 hover:text-rose-600 hover:underline"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>

                        {!isCollapsed && (
                          <div className="p-3 flex flex-wrap gap-2">
                            {perms.map((p) => {
                              const active = draftPerms.includes(p.key);
                              const inCompare = compareRole?.permissions.includes(p.key);
                              const actionLabel = p.key.includes(':')
                                ? p.key.split(':')[1]
                                : p.key.replace(/^(audit|users)\./, '');
                              const isPrivilegedRestricted =
                                (p.module === 'audit' ||
                                  p.key.startsWith('users.password.') ||
                                  p.key.startsWith('users.sessions.')) &&
                                !user?.isSuperAdmin;

                              return (
                                <button
                                  key={p.key}
                                  type="button"
                                  disabled={!isRoleEditable || isPrivilegedRestricted}
                                  title={
                                    isPrivilegedRestricted
                                      ? 'Only Super Admin may modify audit or password management permissions'
                                      : p.description
                                  }
                                  onClick={() => handleToggleDraftPerm(p.key)}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                                    active
                                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                  } ${
                                    compareRole && active !== inCompare
                                      ? 'ring-2 ring-amber-400/70'
                                      : ''
                                  } disabled:opacity-75 disabled:cursor-not-allowed`}
                                >
                                  <span>{actionLabel}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <EmptyState
                icon={ShieldAlert}
                title="No role selected"
                description="Choose a role from the left sidebar to inspect or update its module permissions."
              />
            )}
          </AnimatedCard>
        </div>
      ) : activeTab === 'assignments' ? (
        <AnimatedCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" /> Organization Role &amp; Audit Access Assignments
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign multiple roles per user. Super Admin may also delegate explicit granular audit permissions.
              </p>
            </div>
          </div>

          {assignments.length === 0 ? (
            <EmptyState
              icon={Shield}
              title="No user memberships found"
              description="Add users to this organization from User Management to configure their role assignments."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Organization</th>
                    <th className="px-4 py-3 font-semibold">Current Roles</th>
                    <th className="px-4 py-3 font-semibold">Delegated Permissions</th>
                    <th className="px-4 py-3 font-semibold">Assigned By</th>
                    <th className="px-4 py-3 font-semibold">Last Updated</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {assignments.map((a) => (
                    <tr key={a.membershipId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{a.user.name}</p>
                        <p className="text-[11px] text-slate-400">{a.user.email}</p>
                      </td>
                      <td className="px-4 py-3">{a.organization?.name || 'Current Org'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {a.roles.map((r) => (
                            <span
                              key={r._id}
                              className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[11px] font-medium"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {a.directPermissions.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {a.directPermissions.map((p) => (
                              <span
                                key={p}
                                className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-mono text-[10px]"
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">{a.assignedBy?.name || 'System'}</td>
                      <td className="px-4 py-3 text-slate-500">
                        {a.updatedAt ? formatDate(a.updatedAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <PermissionGate permission="roles:manage">
                          <button
                            type="button"
                            disabled={Boolean(a.user.isSuperAdmin && !user?.isSuperAdmin)}
                            onClick={() => {
                              setAssignTarget(a);
                              setAssignRoleIds(a.roles.map((r) => r._id));
                              setAssignDirectPerms([...a.directPermissions]);
                              setAssignReason('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:hover:bg-emerald-950/60 text-xs font-semibold transition-colors disabled:opacity-40"
                          >
                            Modify Access
                          </button>
                        </PermissionGate>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AnimatedCard>
      ) : (
        /* TAB 3: Role & Permission Assignment History */
        <AnimatedCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" /> Role &amp; Permission Assignment History
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Immutable audit log of role creation, permission matrix changes, delegations, and user activations.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input
              type="text"
              value={historySearch}
              onChange={(e) => {
                setHistorySearch(e.target.value);
                setHistoryPage(1);
              }}
              placeholder="Search actor, target, reason..."
              className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
            <select
              value={historyAction}
              onChange={(e) => {
                setHistoryAction(e.target.value);
                setHistoryPage(1);
              }}
              className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="">All Actions</option>
              {[
                'assigned',
                'revoked',
                'role_created',
                'role_updated',
                'role_deleted',
                'role_duplicated',
                'permission_granted',
                'permission_revoked',
                'permission_matrix_modified',
                'admin_access_changed',
                'user_activated',
                'user_deactivated',
              ].map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={historyRole}
              onChange={(e) => {
                setHistoryRole(e.target.value);
                setHistoryPage(1);
              }}
              placeholder="Filter role slug/name..."
              className="h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
            <input
              type="date"
              aria-label="Start date"
              value={historyStartDate}
              onChange={(e) => {
                setHistoryStartDate(e.target.value);
                setHistoryPage(1);
              }}
              className="h-9 px-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
            <input
              type="date"
              aria-label="End date"
              value={historyEndDate}
              onChange={(e) => {
                setHistoryEndDate(e.target.value);
                setHistoryPage(1);
              }}
              className="h-9 px-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
          </div>

          {historyLoading ? (
            <SectionLoader label="Loading immutable RBAC history..." />
          ) : history.length === 0 ? (
            <EmptyState
              icon={History}
              title="No matching RBAC history records"
              description="Changes to roles, permission matrices, and user access assignments appear here automatically."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Timestamp</th>
                    <th className="px-3 py-2.5 font-semibold">Acting User</th>
                    <th className="px-3 py-2.5 font-semibold">Action</th>
                    <th className="px-3 py-2.5 font-semibold">Target User / Role</th>
                    <th className="px-3 py-2.5 font-semibold">Role Change</th>
                    <th className="px-3 py-2.5 font-semibold">IP</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((h) => (
                    <tr
                      key={h._id}
                      onClick={() => setHistoryDetail(h)}
                      className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">
                        {new Date(h.createdAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold">{h.actingUserName || h.changedBy?.name || 'Admin'}</p>
                        <p className="text-[11px] text-slate-400">
                          {h.actingUserEmail || h.changedBy?.email || ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={h.action} />
                      </td>
                      <td className="px-3 py-2.5">
                        {h.targetUserEmail || h.targetUserId?.email ? (
                          <div>
                            <p className="font-medium">{h.targetUserName || h.targetUserId?.name}</p>
                            <p className="text-[11px] text-slate-400">
                              {h.targetUserEmail || h.targetUserId?.email}
                            </p>
                          </div>
                        ) : (
                          <span className="font-medium">{h.roleName || h.newRoles[0] || '—'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        <span className="text-slate-400">{h.previousRoles.join(', ') || '—'}</span>
                        <ArrowRight className="inline w-3 h-3 mx-1 text-slate-400" />
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {h.newRoles.join(', ') || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                        {h.ipAddress || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          className="text-emerald-600 hover:underline font-medium"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
            <span>
              Page {historyPage} of {historyTotalPages} ({historyTotal} events)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage((p) => p - 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={historyPage >= historyTotalPages}
                onClick={() => setHistoryPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </AnimatedCard>
      )}

      {/* Create Custom Role Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Custom Role" size="lg">
        <form onSubmit={handleCreateRole} className="space-y-4">
          <FormSection title="Role Identity">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField label="Role Name" required>
                <input
                  required
                  placeholder="Regional Controller"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className={inputCls}
                />
              </FormField>
              <FormField label="Base Role Inheritance">
                <select
                  value={inheritsFrom}
                  onChange={(e) => setInheritsFrom(e.target.value)}
                  className={selectCls}
                >
                  <option value="">No Base Role Inheritance</option>
                  {roles
                    .filter((r) => r.slug !== 'super_admin')
                    .map((r) => (
                      <option key={r._id} value={r._id}>
                        Inherit from: {r.name}
                      </option>
                    ))}
                </select>
              </FormField>
            </div>
            <FormField label="Description">
              <input
                placeholder="Role responsibilities & scope"
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
                className={inputCls}
              />
            </FormField>
          </FormSection>

          <FormSection title="Permissions">
            <div className="max-h-64 overflow-y-auto space-y-2 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              {groupedPerms.map(([mod, perms]) => (
                <div key={mod}>
                  <p className="text-[11px] font-bold uppercase text-slate-400 mb-1">{mod}</p>
                  <div className="flex flex-wrap gap-2">
                    {perms
                      .filter((p) => user?.isSuperAdmin || p.module !== 'audit')
                      .map((p) => (
                        <label key={p.key} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newRolePerms.includes(p.key)}
                            onChange={(e) =>
                              setNewRolePerms((prev) =>
                                e.target.checked ? [...prev, p.key] : prev.filter((k) => k !== p.key)
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          {p.key.includes(':') ? p.key.split(':')[1] : p.key.replace(/^audit\./, '')}
                        </label>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </FormSection>

          <SubmitButton loading={submitting} label="Create Role" loadingLabel="Creating..." className="w-full" />
        </form>
      </Modal>

      {/* Modify User Role & Delegated Audit Access Modal */}
      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`Modify Access — ${assignTarget?.user.name || ''}`}
        size="md"
      >
        <form onSubmit={handleSaveAssignment} className="space-y-4">
          <FormSection title="Assigned Roles">
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {roles
                .filter((r) => user?.isSuperAdmin || r.slug !== 'super_admin')
                .map((r) => (
                  <label
                    key={r._id}
                    className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer text-xs"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={assignRoleIds.includes(r._id)}
                        onChange={(e) =>
                          setAssignRoleIds((prev) =>
                            e.target.checked ? [...prev, r._id] : prev.filter((id) => id !== r._id)
                          )
                        }
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="font-medium">{r.name}</span>
                    </span>
                    <span className="text-[10px] text-slate-400">{r.permissions.length} perms</span>
                  </label>
                ))}
            </div>
          </FormSection>

          {user?.isSuperAdmin && (
            <FormSection
              title="Delegated Audit History Access"
              description="Super Admin only: explicitly delegate or revoke audit log access for this user"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DELEGATED_AUDIT_KEYS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 p-2 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/50 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={assignDirectPerms.includes(item.key)}
                      onChange={(e) =>
                        setAssignDirectPerms((prev) =>
                          e.target.checked ? [...prev, item.key] : prev.filter((k) => k !== item.key)
                        )
                      }
                      className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span className="truncate">{item.label}</span>
                  </label>
                ))}
              </div>
            </FormSection>
          )}

          <FormField label="Reason for change">
            <input
              placeholder="e.g., Q4 compliance audit delegation"
              value={assignReason}
              onChange={(e) => setAssignReason(e.target.value)}
              className={inputCls}
            />
          </FormField>

          <SubmitButton
            loading={submitting}
            disabled={assignRoleIds.length === 0}
            label="Save Assignment"
            loadingLabel="Updating..."
            className="w-full"
          />
        </form>
      </Modal>

      {/* Before / After History Inspection Drawer */}
      <Drawer
        open={Boolean(historyDetail)}
        onClose={() => setHistoryDetail(null)}
        title="RBAC Activity Details"
        subtitle={historyDetail ? `${historyDetail.action} • ${new Date(historyDetail.createdAt).toLocaleString()}` : ''}
      >
        {historyDetail && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-1.5">
              <p>
                <strong>Activity ID:</strong>{' '}
                <span className="font-mono text-slate-500">{historyDetail._id}</span>
              </p>
              <p>
                <strong>Acting User:</strong>{' '}
                {historyDetail.actingUserName || historyDetail.changedBy?.name} (
                {historyDetail.actingUserEmail || historyDetail.changedBy?.email || '—'})
              </p>
              <p>
                <strong>Acting Role:</strong> {historyDetail.actingUserRole || 'Admin'}
              </p>
              {(historyDetail.targetUserEmail || historyDetail.targetUserId?.email) && (
                <p>
                  <strong>Affected User:</strong>{' '}
                  {historyDetail.targetUserName || historyDetail.targetUserId?.name} (
                  {historyDetail.targetUserEmail || historyDetail.targetUserId?.email})
                </p>
              )}
              <p>
                <strong>IP Address:</strong> {historyDetail.ipAddress || '—'}
              </p>
              {historyDetail.reason && (
                <p>
                  <strong>Reason:</strong> {historyDetail.reason}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-500 mb-1.5">Previous Roles &amp; Permissions</p>
                <p className="font-mono text-[11px] mb-2">
                  Roles: {historyDetail.previousRoles.join(', ') || 'None'}
                </p>
                <div className="flex flex-wrap gap-1">
                  {(historyDetail.previousPermissions || []).length === 0 ? (
                    <span className="text-slate-400">No permissions recorded</span>
                  ) : (
                    historyDetail.previousPermissions?.map((p) => (
                      <span
                        key={p}
                        className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]"
                      >
                        {p}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/20">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
                  New Roles &amp; Permissions
                </p>
                <p className="font-mono text-[11px] mb-2">
                  Roles: {historyDetail.newRoles.join(', ') || 'None'}
                </p>
                <div className="flex flex-wrap gap-1">
                  {(historyDetail.newPermissions || []).length === 0 ? (
                    <span className="text-slate-400">No direct permissions</span>
                  ) : (
                    historyDetail.newPermissions?.map((p) => (
                      <span
                        key={p}
                        className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-mono text-[10px]"
                      >
                        {p}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={showSaveConfirm}
        title="Save Permission Matrix Changes"
        message={
          selectedRole
            ? `Update permissions for "${selectedRole.name}" (${draftPerms.length} selected permissions)? Changes take effect immediately for all assigned users.`
            : ''
        }
        confirmLabel="Save Permissions"
        loading={submitting}
        onConfirm={handleSaveMatrix}
        onCancel={() => setShowSaveConfirm(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Custom Role"
        message={deleteTarget ? `Delete role "${deleteTarget.name}"? Assigned users must be reassigned first.` : ''}
        confirmLabel="Delete Role"
        danger
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </AnimatedPage>
  );
};
