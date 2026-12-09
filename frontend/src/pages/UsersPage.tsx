import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Shield,
  Trash2,
  Edit3,
  Power,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  History,
  Mail,
} from 'lucide-react';
import { userService, rbacService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage } from '../components/motion/MotionPrimitives';
import { FormSection, FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatDate } from '../utils/format';

interface UserMemberRow extends Record<string, unknown> {
  membershipId: string;
  user: {
    _id: string;
    name: string;
    email: string;
    status: string;
    isSuperAdmin?: boolean;
    phoneNumber?: string;
    authProvider?: string;
    lastLoginAt?: string;
    mustChangePassword?: boolean;
    passwordUpdatedAt?: string | null;
    temporaryPasswordExpiresAt?: string | null;
    lastPasswordResetAt?: string | null;
  };
  roles: Array<{ _id: string; name: string; slug: string }>;
  directPermissions?: string[];
  department?: string;
  status: 'active' | 'suspended';
}

const DELEGATED_AUDIT_KEYS = [
  { key: 'audit.login.read', label: 'Login History' },
  { key: 'audit.activity.read', label: 'User Activity' },
  { key: 'audit.roles.read', label: 'Role History' },
  { key: 'audit.permissions.read', label: 'Permission History' },
  { key: 'audit.security.read', label: 'Security Logs' },
  { key: 'audit.export', label: 'Audit Export' },
];

const DELEGATED_PASSWORD_KEYS = [
  { key: 'users.password.reset', label: 'Initiate Password Reset / Temp Password' },
  { key: 'users.password.force_reset', label: 'Force Reset on Next Login' },
  { key: 'users.sessions.revoke', label: 'Revoke User Sessions' },
  { key: 'users.password.history', label: 'View Password Reset History' },
];

interface PasswordHistoryPayload {
  user: {
    id: string;
    name: string;
    email: string;
    mustChangePassword: boolean;
    passwordUpdatedAt?: string | null;
    temporaryPasswordExpiresAt?: string | null;
    lastPasswordResetAt?: string | null;
    activeSessionCount: number;
  };
  auditEvents: Array<{
    _id: string;
    action: string;
    userEmail?: string;
    createdAt: string;
    newValues?: Record<string, unknown>;
  }>;
  loginEvents: Array<{
    _id: string;
    event: string;
    failureReason?: string;
    ipAddress?: string;
    createdAt: string;
  }>;
}

export const UsersPage: React.FC = () => {
  const { user: currentUser, hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const [members, setMembers] = useState<UserMemberRow[]>([]);
  const [roles, setRoles] = useState<Array<{ _id: string; name: string; slug: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [editUserTarget, setEditUserTarget] = useState<UserMemberRow | null>(null);
  const [editUserForm, setEditUserForm] = useState({ name: '', phoneNumber: '', department: '' });

  const [editRolesTarget, setEditRolesTarget] = useState<UserMemberRow | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedDirectPerms, setSelectedDirectPerms] = useState<string[]>([]);
  const [roleReason, setRoleReason] = useState('');

  const [pwdTarget, setPwdTarget] = useState<UserMemberRow | null>(null);
  const [pwdMode, setPwdMode] = useState<'reset_link' | 'temporary_password'>('reset_link');
  const [pwdExpiresHours, setPwdExpiresHours] = useState(24);
  const [pwdForceNext, setPwdForceNext] = useState(true);
  const [pwdRevokeSessions, setPwdRevokeSessions] = useState(true);
  const [pwdReason, setPwdReason] = useState('');
  const [generatedTempPwd, setGeneratedTempPwd] = useState<string | null>(null);
  const [copiedTempPwd, setCopiedTempPwd] = useState(false);
  const [pwdHistory, setPwdHistory] = useState<PasswordHistoryPayload | null>(null);
  const [pwdHistoryLoading, setPwdHistoryLoading] = useState(false);

  const [statusTarget, setStatusTarget] = useState<UserMemberRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserMemberRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: 'Password123!',
    department: 'Finance',
    roleId: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [uResp, rResp] = await Promise.all([
        userService.list(),
        rbacService.roles().catch(() => ({ data: { data: [] } })),
      ]);
      setMembers(uResp.data.data || []);
      const roleList = rResp.data.data || [];
      setRoles(roleList);
      if (roleList.length && !form.roleId) {
        const emp = roleList.find((r: { slug: string }) => r.slug === 'employee') || roleList[0];
        setForm((f) => ({ ...f, roleId: emp._id }));
      }
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, form.roleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get('action') === 'new' && hasPermission('users:create')) {
      setShowCreate(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, hasPermission]);

  const loadPasswordHistory = async (userId: string) => {
    if (!hasPermission('users.password.history')) {
      setPwdHistory(null);
      return;
    }
    setPwdHistoryLoading(true);
    try {
      const resp = await userService.passwordHistory(userId);
      setPwdHistory(resp.data.data || null);
    } catch {
      setPwdHistory(null);
    } finally {
      setPwdHistoryLoading(false);
    }
  };

  const openPasswordModal = (member: UserMemberRow) => {
    setPwdTarget(member);
    setPwdMode('reset_link');
    setPwdExpiresHours(24);
    setPwdForceNext(true);
    setPwdRevokeSessions(true);
    setPwdReason('');
    setGeneratedTempPwd(null);
    setCopiedTempPwd(false);
    loadPasswordHistory(member.user._id);
  };

  const handleAdminPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdTarget) return;
    setSubmitting(true);
    setGeneratedTempPwd(null);
    try {
      const resp = await userService.initiatePasswordReset(pwdTarget.user._id, {
        mode: pwdMode,
        expiresInHours: pwdExpiresHours,
        forceChangeOnNextLogin: pwdForceNext,
        revokeSessions: pwdRevokeSessions,
        reason: pwdReason || undefined,
      });
      const result = resp.data.data as {
        temporaryPassword?: string;
        emailSent?: boolean;
        sessionsRevoked?: number;
      };
      if (result.temporaryPassword) {
        setGeneratedTempPwd(result.temporaryPassword);
        showToast('Temporary password generated & existing sessions revoked', 'success');
      } else {
        showToast(
          result.emailSent
            ? 'One-time reset link sent to user email'
            : 'Reset token issued (SMTP not configured on server)',
          'success'
        );
      }
      loadData();
      loadPasswordHistory(pwdTarget.user._id);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleForceReset = async (required: boolean) => {
    if (!pwdTarget) return;
    setSubmitting(true);
    try {
      await userService.forcePasswordReset(pwdTarget.user._id, {
        required,
        revokeSessions: required,
        reason: pwdReason || (required ? 'Administrative security requirement' : 'Cleared by admin'),
      });
      showToast(
        required ? 'Password change enforced on next login' : 'Forced password change cleared',
        'success'
      );
      setPwdTarget((prev) =>
        prev ? { ...prev, user: { ...prev.user, mustChangePassword: required } } : prev
      );
      loadData();
      loadPasswordHistory(pwdTarget.user._id);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeUserSessions = async () => {
    if (!pwdTarget) return;
    setSubmitting(true);
    try {
      const resp = await userService.revokeSessions(pwdTarget.user._id);
      const count = resp.data.data?.revokedCount ?? 0;
      showToast(`Revoked ${count} active session(s)`, 'success');
      loadPasswordHistory(pwdTarget.user._id);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await userService.create({
        name: form.name,
        email: form.email,
        password: form.password,
        department: form.department,
        roleIds: [form.roleId],
      });
      showToast('User added to organization', 'success');
      setShowCreate(false);
      setForm((f) => ({ ...f, name: '', email: '' }));
      loadData();
    } catch (err) {
      const msg = extractErrorMessage(err);
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserTarget) return;
    setSubmitting(true);
    try {
      await userService.update(editUserTarget.user._id, editUserForm);
      showToast('User profile updated', 'success');
      setEditUserTarget(null);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateRoles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRolesTarget || selectedRoles.length === 0) return;
    setSubmitting(true);
    try {
      await rbacService.assignUserRoles(editRolesTarget.user._id, {
        roleIds: selectedRoles,
        ...(currentUser?.isSuperAdmin ? { directPermissions: selectedDirectPerms } : {}),
        reason: roleReason || undefined,
      });
      showToast('Roles & permissions updated', 'success');
      setEditRolesTarget(null);
      setRoleReason('');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatusConfirm = async () => {
    if (!statusTarget) return;
    const nextStatus = statusTarget.status === 'active' ? 'suspended' : 'active';
    setDeleting(true);
    try {
      await userService.updateStatus(statusTarget.user._id, nextStatus);
      showToast(`${statusTarget.user.name} marked ${nextStatus}`, 'success');
      setStatusTarget(null);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await userService.remove(deleteTarget.user._id);
      showToast(`Removed ${deleteTarget.user.name} from organization`, 'success');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<UserMemberRow>[] = [
    {
      key: 'user',
      header: 'User',
      render: (m) => (
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-xs">{m.user.name}</p>
            {m.user.isSuperAdmin && (
              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-semibold">
                Super Admin
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">{m.user.email}</p>
        </div>
      ),
    },
    { key: 'department', header: 'Department', render: (m) => <span className="text-xs">{m.department || '—'}</span> },
    {
      key: 'roles',
      header: 'Assigned Roles',
      render: (m) => (
        <div className="flex flex-wrap gap-1">
          {m.roles.map((r) => (
            <span
              key={r._id}
              className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[11px] font-medium"
            >
              {r.name}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'lastLoginAt',
      header: 'Password & Login',
      render: (m) => (
        <div className="space-y-0.5">
          <span className="text-xs text-slate-600 dark:text-slate-300 block">
            {m.user.lastLoginAt ? formatDate(m.user.lastLoginAt) : 'Never logged in'}
          </span>
          {m.user.mustChangePassword && (
            <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-semibold">
              Reset Required
            </span>
          )}
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (m) => <StatusBadge status={m.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (m) => {
        const isProtectedTarget = Boolean(m.user.isSuperAdmin && !currentUser?.isSuperAdmin);
        return (
          <div className="flex items-center justify-end gap-1.5">
            <PermissionGate
              permission={[
                'users.password.reset',
                'users.password.force_reset',
                'users.sessions.revoke',
                'users.password.history',
              ]}
            >
              <button
                type="button"
                disabled={isProtectedTarget}
                onClick={() => openPasswordModal(m)}
                title="Password & Session Security"
                aria-label={`Password security for ${m.user.name}`}
                className="group inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 hover:text-amber-700 text-xs font-medium transition-colors disabled:opacity-40"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="hover-slide-text">Security</span>
              </button>
            </PermissionGate>
            <PermissionGate permission="users:update">
              <button
                type="button"
                disabled={isProtectedTarget}
                onClick={() => {
                  setEditUserTarget(m);
                  setEditUserForm({
                    name: m.user.name,
                    phoneNumber: m.user.phoneNumber || '',
                    department: m.department || '',
                  });
                }}
                aria-label={`Edit ${m.user.name}`}
                className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-lg transition-colors disabled:opacity-40"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </PermissionGate>
            <PermissionGate permission="roles:manage">
              <button
                type="button"
                disabled={isProtectedTarget}
                onClick={() => {
                  setEditRolesTarget(m);
                  setSelectedRoles(m.roles.map((r) => r._id));
                  setSelectedDirectPerms(m.directPermissions || []);
                  setRoleReason('');
                }}
                className="group inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 hover:text-emerald-700 text-xs font-medium transition-colors disabled:opacity-40"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="hover-slide-text">Roles</span>
              </button>
            </PermissionGate>
            <PermissionGate permission="users:manage">
              <button
                type="button"
                disabled={isProtectedTarget || m.user._id === currentUser?.id}
                title={m.status === 'active' ? 'Suspend user' : 'Activate user'}
                onClick={() => setStatusTarget(m)}
                className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 ${
                  m.status === 'active'
                    ? 'text-slate-400 hover:text-amber-600'
                    : 'text-emerald-600 hover:bg-emerald-50'
                }`}
              >
                <Power className="w-4 h-4" />
              </button>
            </PermissionGate>
            <PermissionGate permission="users:delete">
              <button
                type="button"
                disabled={isProtectedTarget || m.user._id === currentUser?.id}
                onClick={() => setDeleteTarget(m)}
                aria-label={`Remove ${m.user.name}`}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors disabled:opacity-40"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </PermissionGate>
          </div>
        );
      },
    },
  ];

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">User Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Provision users, update status, and assign multiple RBAC roles or delegated audit access.
          </p>
        </div>
        <PermissionGate permission="users:create">
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setShowCreate(true);
            }}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Add User</span>
          </button>
        </PermissionGate>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load users" message={loadError} onRetry={loadData} />
      )}

      <DataTable
        columns={columns}
        data={members}
        loading={loading}
        emptyTitle="No users in this organization"
        emptyDescription="Invite team members and assign dynamic RBAC roles to control module access."
        emptyActionLabel="Add User"
        onEmptyAction={() => setShowCreate(true)}
      />

      {/* Create User Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Organization User" size="sm">
        <form onSubmit={handleCreate} className="space-y-3">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
              {formError}
            </div>
          )}
          <FormField label="Full Name" required>
            <input
              required
              placeholder="Aarav Mehta"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Work Email" required>
            <input
              required
              type="email"
              placeholder="aarav@company.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Initial Password" required>
            <input
              required
              type="password"
              placeholder="Min 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Department">
            <input
              placeholder="Finance"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Initial Role" required>
            <select
              value={form.roleId}
              onChange={(e) => setForm({ ...form, roleId: e.target.value })}
              className={selectCls}
            >
              {roles
                .filter((r) => currentUser?.isSuperAdmin || r.slug !== 'super_admin')
                .map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </FormField>
          <SubmitButton loading={submitting} label="Create User" loadingLabel="Creating..." className="w-full" />
        </form>
      </Modal>

      {/* Edit User Info Modal */}
      <Modal
        open={Boolean(editUserTarget)}
        onClose={() => setEditUserTarget(null)}
        title={`Edit User — ${editUserTarget?.user.name || ''}`}
        size="sm"
      >
        <form onSubmit={handleEditUser} className="space-y-3">
          <FormField label="Full Name" required>
            <input
              required
              value={editUserForm.name}
              onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Phone Number">
            <input
              value={editUserForm.phoneNumber}
              onChange={(e) => setEditUserForm({ ...editUserForm, phoneNumber: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Department">
            <input
              value={editUserForm.department}
              onChange={(e) => setEditUserForm({ ...editUserForm, department: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <SubmitButton loading={submitting} label="Save Changes" loadingLabel="Saving..." className="w-full" />
        </form>
      </Modal>

      {/* Assign Roles & Delegated Audit Access Modal */}
      <Modal
        open={Boolean(editRolesTarget)}
        onClose={() => setEditRolesTarget(null)}
        title={`Assign Roles — ${editRolesTarget?.user.name || ''}`}
        size="md"
      >
        <form onSubmit={handleUpdateRoles} className="space-y-4">
          <FormSection title="Roles">
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {roles
                .filter((r) => currentUser?.isSuperAdmin || r.slug !== 'super_admin')
                .map((r) => (
                  <label
                    key={r._id}
                    className="flex items-center gap-2.5 text-sm p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedRoles.includes(r._id)}
                      onChange={(e) => {
                        setSelectedRoles((prev) =>
                          e.target.checked ? [...prev, r._id] : prev.filter((id) => id !== r._id)
                        );
                      }}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>{r.name}</span>
                  </label>
                ))}
            </div>
          </FormSection>

          {currentUser?.isSuperAdmin && (
            <>
              <FormSection
                title="Delegated Audit Permissions"
                description="Explicitly grant or revoke audit access (Super Admin only)"
              >
                <div className="grid grid-cols-2 gap-2">
                  {DELEGATED_AUDIT_KEYS.map((item) => (
                    <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedDirectPerms.includes(item.key)}
                        onChange={(e) =>
                          setSelectedDirectPerms((prev) =>
                            e.target.checked ? [...prev, item.key] : prev.filter((k) => k !== item.key)
                          )
                        }
                        className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </FormSection>

              <FormSection
                title="Delegated Password & Session Permissions"
                description="Allow this user to manage resets & sessions for org members (Super Admin only)"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DELEGATED_PASSWORD_KEYS.map((item) => (
                    <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedDirectPerms.includes(item.key)}
                        onChange={(e) =>
                          setSelectedDirectPerms((prev) =>
                            e.target.checked ? [...prev, item.key] : prev.filter((k) => k !== item.key)
                          )
                        }
                        className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </FormSection>
            </>
          )}

          <FormField label="Reason">
            <input
              placeholder="Reason for role update"
              value={roleReason}
              onChange={(e) => setRoleReason(e.target.value)}
              className={inputCls}
            />
          </FormField>

          <SubmitButton
            loading={submitting}
            disabled={selectedRoles.length === 0}
            label="Save Role Assignments"
            loadingLabel="Saving..."
            className="w-full"
          />
        </form>
      </Modal>

      {/* Password & Session Security Modal */}
      <Modal
        open={Boolean(pwdTarget)}
        onClose={() => setPwdTarget(null)}
        title={`Password & Session Security — ${pwdTarget?.user.name || ''}`}
        subtitle={pwdTarget ? `${pwdTarget.user.email} (Existing passwords are never stored in plain text or retrievable)` : undefined}
        size="lg"
      >
        {pwdTarget && (
          <div className="space-y-5">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Reset Required</p>
                <p className="font-semibold mt-0.5">
                  {pwdTarget.user.mustChangePassword ? 'Yes (Forced)' : 'No'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Password Updated</p>
                <p className="font-semibold mt-0.5">
                  {pwdHistory?.user.passwordUpdatedAt
                    ? formatDate(pwdHistory.user.passwordUpdatedAt)
                    : pwdTarget.user.passwordUpdatedAt
                      ? formatDate(pwdTarget.user.passwordUpdatedAt)
                      : '—'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Last Admin Reset</p>
                <p className="font-semibold mt-0.5">
                  {pwdHistory?.user.lastPasswordResetAt
                    ? formatDate(pwdHistory.user.lastPasswordResetAt)
                    : pwdTarget.user.lastPasswordResetAt
                      ? formatDate(pwdTarget.user.lastPasswordResetAt)
                      : 'Never'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Active Sessions</p>
                <p className="font-semibold mt-0.5">{pwdHistory?.user.activeSessionCount ?? '—'}</p>
              </div>
            </div>

            {generatedTempPwd && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-2">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Single-Use Temporary Password Generated (Shown Once)
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Share securely. Expires in {pwdExpiresHours}h and forces an immediate password change on next sign-in.
                </p>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-mono text-sm">
                  <span className="select-all">{generatedTempPwd}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedTempPwd);
                      setCopiedTempPwd(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-emerald-600 hover:underline"
                  >
                    {copiedTempPwd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTempPwd ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {hasPermission('users.password.reset') && (
                <form
                  onSubmit={handleAdminPasswordReset}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Initiate Password Reset
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPwdMode('reset_link')}
                      className={`p-2 rounded-lg border text-left font-medium flex items-center gap-1.5 ${
                        pwdMode === 'reset_link'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" /> Reset Link
                    </button>
                    <button
                      type="button"
                      onClick={() => setPwdMode('temporary_password')}
                      className={`p-2 rounded-lg border text-left font-medium flex items-center gap-1.5 ${
                        pwdMode === 'temporary_password'
                          ? 'bg-amber-50 border-amber-500 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" /> Temp Password
                    </button>
                  </div>

                  <FormField label="Expiration Window (Hours)">
                    <select
                      value={pwdExpiresHours}
                      onChange={(e) => setPwdExpiresHours(Number(e.target.value))}
                      className={selectCls}
                    >
                      <option value={1}>1 Hour</option>
                      <option value={6}>6 Hours</option>
                      <option value={24}>24 Hours</option>
                      <option value={48}>48 Hours</option>
                      <option value={72}>72 Hours</option>
                    </select>
                  </FormField>

                  <FormField label="Audit Reason">
                    <input
                      placeholder="e.g. Employee onboarding or lock recovery"
                      value={pwdReason}
                      onChange={(e) => setPwdReason(e.target.value)}
                      className={inputCls}
                    />
                  </FormField>

                  <div className="space-y-1.5 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pwdForceNext}
                        disabled={pwdMode === 'temporary_password'}
                        onChange={(e) => setPwdForceNext(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Force password change on next login</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pwdRevokeSessions}
                        onChange={(e) => setPwdRevokeSessions(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Revoke existing active sessions</span>
                    </label>
                  </div>

                  <SubmitButton
                    loading={submitting}
                    label={pwdMode === 'reset_link' ? 'Send One-Time Reset Link' : 'Generate Temp Password'}
                    loadingLabel="Processing..."
                    className="w-full"
                  />
                </form>
              )}

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Quick Security Controls
                </h4>
                {hasPermission('users.password.force_reset') && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleToggleForceReset(!pwdTarget.user.mustChangePassword)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-amber-600" />
                      {pwdTarget.user.mustChangePassword
                        ? 'Clear Forced Password Change Flag'
                        : 'Force Password Change on Next Login'}
                    </span>
                  </button>
                )}

                {hasPermission('users.sessions.revoke') && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleRevokeUserSessions}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 hover:bg-rose-100/70 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <LogOut className="w-4 h-4" />
                      Revoke All Active User Sessions
                    </span>
                  </button>
                )}

                {hasPermission('users.password.history') && (
                  <div className="pt-2">
                    <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-2">
                      <History className="w-3.5 h-3.5" /> Recent Password &amp; Session Events
                    </p>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 text-[11px]">
                      {pwdHistoryLoading ? (
                        <p className="text-slate-400">Loading history...</p>
                      ) : (pwdHistory?.loginEvents?.length || 0) === 0 ? (
                        <p className="text-slate-400">No password reset or session events recorded yet.</p>
                      ) : (
                        pwdHistory!.loginEvents.slice(0, 12).map((ev) => (
                          <div
                            key={ev._id}
                            className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60"
                          >
                            <div className="flex justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {ev.event}
                              </span>
                              <span className="text-slate-400">{formatDate(ev.createdAt)}</span>
                            </div>
                            {ev.failureReason && (
                              <p className="text-slate-500 mt-0.5 truncate">{ev.failureReason}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.status === 'active' ? 'Suspend User Account' : 'Activate User Account'}
        message={
          statusTarget
            ? `${statusTarget.status === 'active' ? 'Suspend' : 'Activate'} access for ${statusTarget.user.name} (${statusTarget.user.email})?`
            : ''
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Suspend Account' : 'Activate Account'}
        danger={statusTarget?.status === 'active'}
        loading={deleting}
        onConfirm={handleToggleStatusConfirm}
        onCancel={() => setStatusTarget(null)}
      />

      {/* Password & Session Security Modal */}
      <Modal
        open={Boolean(pwdTarget)}
        onClose={() => setPwdTarget(null)}
        title={`Password & Session Security — ${pwdTarget?.user.name || ''}`}
        subtitle={pwdTarget ? `${pwdTarget.user.email} (Existing passwords are never stored in plain text or retrievable)` : undefined}
        size="lg"
      >
        {pwdTarget && (
          <div className="space-y-5">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Reset Required</p>
                <p className="font-semibold mt-0.5">
                  {pwdTarget.user.mustChangePassword ? 'Yes (Forced)' : 'No'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Password Updated</p>
                <p className="font-semibold mt-0.5">
                  {pwdHistory?.user.passwordUpdatedAt
                    ? formatDate(pwdHistory.user.passwordUpdatedAt)
                    : pwdTarget.user.passwordUpdatedAt
                      ? formatDate(pwdTarget.user.passwordUpdatedAt)
                      : '—'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Last Admin Reset</p>
                <p className="font-semibold mt-0.5">
                  {pwdHistory?.user.lastPasswordResetAt
                    ? formatDate(pwdHistory.user.lastPasswordResetAt)
                    : pwdTarget.user.lastPasswordResetAt
                      ? formatDate(pwdTarget.user.lastPasswordResetAt)
                      : 'Never'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Active Sessions</p>
                <p className="font-semibold mt-0.5">{pwdHistory?.user.activeSessionCount ?? '—'}</p>
              </div>
            </div>

            {generatedTempPwd && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 space-y-2">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Single-Use Temporary Password Generated (Shown Once)
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Share securely. Expires in {pwdExpiresHours}h and forces an immediate password change on next sign-in.
                </p>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-mono text-sm">
                  <span className="select-all">{generatedTempPwd}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedTempPwd);
                      setCopiedTempPwd(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-sans font-semibold text-emerald-600 hover:underline"
                  >
                    {copiedTempPwd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedTempPwd ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {hasPermission('users.password.reset') && (
                <form
                  onSubmit={handleAdminPasswordReset}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Initiate Password Reset
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPwdMode('reset_link')}
                      className={`p-2 rounded-lg border text-left font-medium flex items-center gap-1.5 ${
                        pwdMode === 'reset_link'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" /> Reset Link
                    </button>
                    <button
                      type="button"
                      onClick={() => setPwdMode('temporary_password')}
                      className={`p-2 rounded-lg border text-left font-medium flex items-center gap-1.5 ${
                        pwdMode === 'temporary_password'
                          ? 'bg-amber-50 border-amber-500 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" /> Temp Password
                    </button>
                  </div>

                  <FormField label="Expiration Window (Hours)">
                    <select
                      value={pwdExpiresHours}
                      onChange={(e) => setPwdExpiresHours(Number(e.target.value))}
                      className={selectCls}
                    >
                      <option value={1}>1 Hour</option>
                      <option value={6}>6 Hours</option>
                      <option value={24}>24 Hours</option>
                      <option value={48}>48 Hours</option>
                      <option value={72}>72 Hours</option>
                    </select>
                  </FormField>

                  <FormField label="Audit Reason">
                    <input
                      placeholder="e.g. Employee onboarding or lock recovery"
                      value={pwdReason}
                      onChange={(e) => setPwdReason(e.target.value)}
                      className={inputCls}
                    />
                  </FormField>

                  <div className="space-y-1.5 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pwdForceNext}
                        disabled={pwdMode === 'temporary_password'}
                        onChange={(e) => setPwdForceNext(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Force password change on next login</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pwdRevokeSessions}
                        onChange={(e) => setPwdRevokeSessions(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Revoke existing active sessions</span>
                    </label>
                  </div>

                  <SubmitButton
                    loading={submitting}
                    label={pwdMode === 'reset_link' ? 'Send One-Time Reset Link' : 'Generate Temp Password'}
                    loadingLabel="Processing..."
                    className="w-full"
                  />
                </form>
              )}

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Quick Security Controls
                </h4>
                {hasPermission('users.password.force_reset') && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleToggleForceReset(!pwdTarget.user.mustChangePassword)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-amber-600" />
                      {pwdTarget.user.mustChangePassword
                        ? 'Clear Forced Password Change Flag'
                        : 'Force Password Change on Next Login'}
                    </span>
                  </button>
                )}

                {hasPermission('users.sessions.revoke') && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleRevokeUserSessions}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 hover:bg-rose-100/70 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <LogOut className="w-4 h-4" />
                      Revoke All Active User Sessions
                    </span>
                  </button>
                )}

                {hasPermission('users.password.history') && (
                  <div className="pt-2">
                    <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-2">
                      <History className="w-3.5 h-3.5" /> Recent Password &amp; Session Events
                    </p>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 text-[11px]">
                      {pwdHistoryLoading ? (
                        <p className="text-slate-400">Loading history...</p>
                      ) : (pwdHistory?.loginEvents?.length || 0) === 0 ? (
                        <p className="text-slate-400">No password reset or session events recorded yet.</p>
                      ) : (
                        pwdHistory!.loginEvents.slice(0, 12).map((ev) => (
                          <div
                            key={ev._id}
                            className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60"
                          >
                            <div className="flex justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {ev.event}
                              </span>
                              <span className="text-slate-400">{formatDate(ev.createdAt)}</span>
                            </div>
                            {ev.failureReason && (
                              <p className="text-slate-500 mt-0.5 truncate">{ev.failureReason}</p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove User"
        message={
          deleteTarget
            ? `Remove ${deleteTarget.user.name} (${deleteTarget.user.email}) from this organization?`
            : ''
        }
        confirmLabel="Remove User"
        danger
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </AnimatedPage>
  );
};
