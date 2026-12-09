import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, LogOut } from 'lucide-react';
import { authService, organizationService, notificationService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, SubmitButton } from '../components/ui/FormControls';
import { formatDate } from '../utils/format';

export const SettingsPage: React.FC = () => {
  const { user, activeOrganization, refreshProfile, hasPermission } = useAuth();
  const { showToast } = useToast();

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
  }, []);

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

  return (
    <AnimatedPage className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile, Security & Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage your account credentials, active sessions, login history, and organization defaults.
        </p>
      </div>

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

      {activeOrganization && hasPermission(['organizations:update', 'settings:manage']) && (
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
