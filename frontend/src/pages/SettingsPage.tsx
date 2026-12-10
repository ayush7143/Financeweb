import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  authService,
  notificationService,
  organizationService,
  subscriptionService,
} from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, SubmitButton } from '../components/ui/FormControls';
import { ResolvedSubscriptionSummary, WorkspaceUsageSummary } from '../types';
import { formatDate } from '../utils/format';

export const SettingsPage: React.FC = () => {
  const {
    user,
    activeOrganization,
    activeOrganizationId,
    activeWorkspaceType,
    subscription: sessionSubscription,
    access,
    refreshProfile,
    hasPermission,
  } = useAuth();
  const currentWorkspaceType =
    activeWorkspaceType || activeOrganization?.workspaceType || 'company';
  const isPersonalWorkspace = currentWorkspaceType === 'personal';
  const { showToast } = useToast();

  const [wsPlan, setWsPlan] = useState<{
    subscription: ResolvedSubscriptionSummary;
    usage: WorkspaceUsageSummary;
  } | null>(null);

  const [name, setName] = useState(user?.name || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);

  const [orgName, setOrgName] = useState(activeOrganization?.name || '');
  const [orgGstin, setOrgGstin] = useState(activeOrganization?.gstin || '');

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [savingOrg, setSavingOrg] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{ _id: string; label: string } | null>(null);
  const [revokingSession, setRevokingSession] = useState(false);

  const [sessions, setSessions] = useState<Array<{ _id: string; userAgent?: string; ipAddress?: string; lastUsedAt: string }>>([]);
  const [loginHistory, setLoginHistory] = useState<Array<{ _id: string; event: string; ipAddress?: string; createdAt: string }>>([]);
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>({
    inAppEnabled: true,
    emailEnabled: true,
    expenseEvents: true,
    approvalEvents: true,
    paymentEvents: true,
    budgetAlerts: true,
    invoiceReminders: true,
    payrollEvents: true,
  });

  useEffect(() => {
    setName(user?.name || '');
    setPhoneNumber(user?.phoneNumber || '');
    setOrgName(activeOrganization?.name || '');
    setOrgGstin(activeOrganization?.gstin || '');
  }, [user, activeOrganization]);

  useEffect(() => {
    authService.getSessions().then((r) => setSessions(r.data.data || [])).catch(() => {});
    authService.getLoginHistory().then((r) => setLoginHistory(r.data.data || [])).catch(() => {});
    notificationService.getPreferences().then((r) => {
      if (r.data.data) setNotifPrefs(r.data.data);
    }).catch(() => {});
    if (activeOrganizationId) {
      subscriptionService
        .getCurrent()
        .then((r) => {
          const payload = r.data?.data as
            | { subscription?: ResolvedSubscriptionSummary; usage?: WorkspaceUsageSummary }
            | undefined;
          if (payload?.subscription && payload?.usage) {
            setWsPlan({ subscription: payload.subscription, usage: payload.usage });
          }
        })
        .catch(() => {});
    }
  }, [activeOrganizationId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authService.updateProfile({ name, phoneNumber });
      await refreshProfile();
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await authService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      await refreshProfile();
      showToast('Password updated', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganization) return;
    setSavingOrg(true);
    try {
      await organizationService.update(activeOrganization._id, {
        name: orgName,
        gstin: orgGstin,
      });
      await refreshProfile();
      showToast('Organization settings updated', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingOrg(false);
    }
  };

  const resolvedSub = wsPlan?.subscription || sessionSubscription || null;
  const resolvedUsage = wsPlan?.usage || null;

  return (
    <AnimatedPage className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile, Security &amp; Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {isPersonalWorkspace
            ? 'Manage your personal finance profile, workspace plan, active sessions, and notifications.'
            : 'Manage your account credentials, active sessions, subscription plan, and company defaults.'}
        </p>
      </div>

      {/* Active Workspace & Subscription Overview */}
      {activeOrganization && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isPersonalWorkspace
                    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                    : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                }`}
              >
                {isPersonalWorkspace ? (
                  <UserIcon className="w-5 h-5" />
                ) : (
                  <Building2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeOrganization.name}
                  </h2>
                  <StatusBadge status={currentWorkspaceType} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Role:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {user?.isSuperAdmin
                      ? 'Platform Super Admin'
                      : access?.roleNames?.join(', ') || 'Member'}
                  </strong>{' '}
                  • Currency: {activeOrganization.defaultCurrency}
                </p>
              </div>
            </div>

            {resolvedSub && (
              <div className="flex items-center gap-2">
                <StatusBadge status={resolvedSub.renewalStatus} />
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
                  {resolvedSub.planName}
                </span>
              </div>
            )}
          </div>

          {isPersonalWorkspace && (
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                Personal workspace data is isolated from all company organizations and administrators.
              </span>
            </div>
          )}

          {resolvedSub && resolvedSub.isWriteBlocked && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Subscription status is <strong>{resolvedSub.effectiveStatus}</strong>. Existing
                records remain read-only until renewed.
              </span>
            </div>
          )}

          {resolvedSub && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <p className="text-slate-400">Seats Used</p>
                <p className="font-semibold">
                  {resolvedUsage ? resolvedUsage.activeUsers : 1} /{' '}
                  {resolvedSub.effectiveLimits.maxUsers}
                </p>
              </div>
              {!isPersonalWorkspace && (
                <div>
                  <p className="text-slate-400">Employees</p>
                  <p className="font-semibold">
                    {resolvedUsage ? resolvedUsage.employees : 0} /{' '}
                    {resolvedSub.effectiveLimits.maxEmployees || '∞'}
                  </p>
                </div>
              )}
              <div>
                <p className="text-slate-400">Monthly Transactions</p>
                <p className="font-semibold">
                  {resolvedUsage ? resolvedUsage.monthlyTransactions : 0} /{' '}
                  {resolvedSub.effectiveLimits.maxMonthlyTransactions ?? '∞'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Renewal / Expiry</p>
                <p className="font-semibold">
                  {resolvedSub.expiresAt ? formatDate(resolvedSub.expiresAt) : 'No Expiry'}
                  {resolvedSub.daysRemaining !== null ? ` (${resolvedSub.daysRemaining}d)` : ''}
                </p>
              </div>
            </div>
          )}
        </AnimatedCard>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <h2 className="text-sm font-semibold">Profile Details</h2>
            <FormField label="Full Name" required>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className={inputCls}
              />
            </FormField>
            <FormField label="Phone Number">
              <input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className={inputCls}
              />
            </FormField>
            <SubmitButton loading={savingProfile} label="Update Profile" loadingLabel="Updating..." />
          </form>
        </AnimatedCard>

        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-emerald-600" /> Change Password
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" />
                {user?.passwordUpdatedAt ? `Updated ${formatDate(user.passwordUpdatedAt)}` : 'Protected'}
              </span>
            </div>
            <FormField label="Current Password" required>
              <div className="relative">
                <input
                  type={showCurrentPwd ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                  onClick={() => setShowCurrentPwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FormField>
            <FormField label="New Strong Password" required>
              <div className="relative">
                <input
                  type={showNewPwd ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars with uppercase, lowercase & number"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPwd((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FormField>
            <SubmitButton loading={savingPassword} label="Update Password" loadingLabel="Updating..." />
          </form>
        </AnimatedCard>
      </div>

      {!isPersonalWorkspace &&
        activeOrganization &&
        hasPermission(['organizations:update', 'settings:manage']) && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
          <form onSubmit={handleSaveOrg} className="space-y-3">
            <h2 className="text-sm font-semibold">Organization Financial Settings</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField label="Organization Name" required>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Organization Name"
                  className={inputCls}
                />
              </FormField>
              <FormField label="GSTIN">
                <input
                  value={orgGstin}
                  onChange={(e) => setOrgGstin(e.target.value)}
                  placeholder="27AABCA1234Z1Z5"
                  className={inputCls}
                />
              </FormField>
            </div>
            <SubmitButton loading={savingOrg} label="Save Organization Settings" loadingLabel="Saving..." />
          </form>
        </AnimatedCard>
      )}

      <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card">
        <h2 className="text-sm font-semibold">Notification Preferences</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {Object.entries(notifPrefs).map(([key, val]) => (
            <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(val)}
                onChange={async (e) => {
                  const updated = { ...notifPrefs, [key]: e.target.checked };
                  setNotifPrefs(updated);
                  await notificationService.updatePreferences({ [key]: e.target.checked });
                  showToast('Notification preferences saved', 'success');
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
            </label>
          ))}
        </div>
      </AnimatedCard>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold">Active Sessions</h2>
            {sessions.length > 1 && (
              <button
                type="button"
                disabled={revokingOthers}
                onClick={async () => {
                  setRevokingOthers(true);
                  try {
                    await authService.revokeOtherSessions();
                    const r = await authService.getSessions();
                    setSessions(r.data.data || []);
                    showToast('Signed out of all other sessions', 'success');
                  } catch (err) {
                    showToast(extractErrorMessage(err), 'error');
                  } finally {
                    setRevokingOthers(false);
                  }
                }}
                className="group inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover-underline-ltr disabled:opacity-50"
              >
                <LogOut className="w-3 h-3 shrink-0" />
                <span className="hover-slide-text">
                  {revokingOthers ? 'Signing out...' : 'Sign out other sessions'}
                </span>
              </button>
            )}
          </div>
          <div className="space-y-2 text-xs">
            {sessions.length === 0 ? (
              <p className="text-slate-400">No active sessions found.</p>
            ) : (
              sessions.map((s) => (
                <div key={s._id} className="flex justify-between items-center py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <div className="truncate max-w-[230px]">
                    <p className="font-medium truncate">{s.userAgent || 'Browser Session'}</p>
                    <p className="text-slate-400">{s.ipAddress || '—'}</p>
                  </div>
                  <button
                    onClick={() =>
                      setRevokeTarget({ _id: s._id, label: s.userAgent || s.ipAddress || 'this session' })
                    }
                    className="text-rose-600 hover-underline-ltr hover-slide-text font-medium"
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </div>
        </AnimatedCard>

        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-card">
          <h2 className="text-sm font-semibold mb-3">Recent Login History</h2>
          <div className="space-y-2 text-xs">
            {loginHistory.length === 0 ? (
              <p className="text-slate-400">No recent login history.</p>
            ) : (
              loginHistory.slice(0, 8).map((l) => (
                <div key={l._id} className="flex justify-between py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                  <span className="font-mono">{l.event}</span>
                  <span className="text-slate-400">{formatDate(l.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </AnimatedCard>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Session"
        message={revokeTarget ? `Sign out and revoke refresh token for ${revokeTarget.label}?` : ''}
        confirmLabel="Revoke Session"
        danger
        loading={revokingSession}
        onConfirm={async () => {
          if (!revokeTarget) return;
          setRevokingSession(true);
          try {
            await authService.revokeSession(revokeTarget._id);
            setSessions((prev) => prev.filter((x) => x._id !== revokeTarget._id));
            showToast('Session revoked', 'success');
            setRevokeTarget(null);
          } catch (err) {
            showToast(extractErrorMessage(err), 'error');
          } finally {
            setRevokingSession(false);
          }
        }}
        onCancel={() => setRevokeTarget(null)}
      />
    </AnimatedPage>
  );
};
