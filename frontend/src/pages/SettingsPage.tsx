import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  Upload,
  X,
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
import { OrganizationLogo, UserAvatar } from '../components/ui/UserAvatar';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, SubmitButton } from '../components/ui/FormControls';
import { prepareImageForUpload } from '../utils/media';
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

  const photoInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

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

  // Profile photo upload states
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoProgress, setPhotoProgress] = useState<number>(0);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);

  // Company logo upload states
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoProgress, setLogoProgress] = useState<number>(0);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [savingOrg, setSavingOrg] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{ _id: string; label: string } | null>(null);
  const [revokingSession, setRevokingSession] = useState(false);

  const [sessions, setSessions] = useState<
    Array<{ _id: string; userAgent?: string; ipAddress?: string; lastUsedAt: string }>
  >([]);
  const [loginHistory, setLoginHistory] = useState<
    Array<{ _id: string; event: string; ipAddress?: string; createdAt: string }>
  >([]);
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
  }, [user?.id, user?.name, user?.phoneNumber]);

  useEffect(() => {
    setOrgName(activeOrganization?.name || '');
    setOrgGstin(activeOrganization?.gstin || '');
  }, [activeOrganization?._id, activeOrganization?.name, activeOrganization?.gstin]);

  useEffect(() => {
    setPendingLogoFile(null);
    setLogoPreviewUrl(null);
    setLogoError(null);
  }, [activeOrganizationId]);

  useEffect(() => {
    authService.getSessions().then((r) => setSessions(r.data.data || [])).catch(() => {});
    authService.getLoginHistory().then((r) => setLoginHistory(r.data.data || [])).catch(() => {});
    notificationService
      .getPreferences()
      .then((r) => {
        if (r.data.data) setNotifPrefs(r.data.data);
      })
      .catch(() => {});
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

  const savedProfilePhoto = user?.profileImageUrl || user?.avatarUrl || null;
  const savedOrgLogo = !isPersonalWorkspace ? activeOrganization?.logoUrl || null : null;

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    try {
      const prepared = await prepareImageForUpload(file, 'avatar');
      setPendingPhotoFile(prepared.file);
      setPhotoPreviewUrl(prepared.previewUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid profile image';
      setPhotoError(msg);
      showToast(msg, 'error');
    }
  };

  const handleUploadPhoto = async () => {
    if (!pendingPhotoFile) return;
    setUploadingPhoto(true);
    setPhotoProgress(15);
    setPhotoError(null);
    try {
      await authService.uploadProfilePhoto(pendingPhotoFile, (pct) => setPhotoProgress(pct));
      setPhotoProgress(100);
      await refreshProfile();
      setPendingPhotoFile(null);
      setPhotoPreviewUrl(null);
      showToast('Profile photo updated', 'success');
    } catch (err) {
      const msg = extractErrorMessage(err);
      setPhotoError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingPhoto(false);
      setPhotoProgress(0);
    }
  };

  const handleRemovePhoto = async () => {
    setRemovingPhoto(true);
    setPhotoError(null);
    try {
      await authService.removeProfilePhoto();
      await refreshProfile();
      setPendingPhotoFile(null);
      setPhotoPreviewUrl(null);
      showToast('Profile photo removed', 'success');
    } catch (err) {
      const msg = extractErrorMessage(err);
      setPhotoError(msg);
      showToast(msg, 'error');
    } finally {
      setRemovingPhoto(false);
    }
  };

  const handleSelectLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const prepared = await prepareImageForUpload(file, 'logo');
      setPendingLogoFile(prepared.file);
      setLogoPreviewUrl(prepared.previewUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid company logo image';
      setLogoError(msg);
      showToast(msg, 'error');
    }
  };

  const handleUploadLogo = async () => {
    if (!pendingLogoFile || !activeOrganization) return;
    setUploadingLogo(true);
    setLogoProgress(15);
    setLogoError(null);
    try {
      await organizationService.uploadLogo(activeOrganization._id, pendingLogoFile, (pct) =>
        setLogoProgress(pct)
      );
      setLogoProgress(100);
      await refreshProfile();
      setPendingLogoFile(null);
      setLogoPreviewUrl(null);
      showToast('Company logo updated', 'success');
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLogoError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingLogo(false);
      setLogoProgress(0);
    }
  };

  const handleRemoveLogo = async () => {
    if (!activeOrganization) return;
    setRemovingLogo(true);
    setLogoError(null);
    try {
      await organizationService.removeLogo(activeOrganization._id);
      await refreshProfile();
      setPendingLogoFile(null);
      setLogoPreviewUrl(null);
      showToast('Company logo removed', 'success');
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLogoError(msg);
      showToast(msg, 'error');
    } finally {
      setRemovingLogo(false);
    }
  };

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
  const canManageOrg = Boolean(
    !isPersonalWorkspace &&
      activeOrganization &&
      hasPermission(['organizations:update', 'organizations:manage', 'settings:manage'])
  );

  return (
    <AnimatedPage className="w-full space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Profile, Security &amp; Settings
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isPersonalWorkspace
              ? 'Manage your personal finance profile, workspace plan, active sessions, and notifications.'
              : 'Manage your profile, workspace branding, credentials, active sessions, and organization defaults.'}
          </p>
        </div>
      </div>

      {/* Section A: Workspace Overview */}
      {activeOrganization && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <OrganizationLogo
                name={activeOrganization.name}
                src={savedOrgLogo}
                workspaceType={currentWorkspaceType}
                size="md"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    {activeOrganization.name}
                  </h2>
                  <StatusBadge status={currentWorkspaceType} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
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
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={resolvedSub.renewalStatus} />
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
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
            <div
              className={`grid grid-cols-2 ${
                isPersonalWorkspace ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
              } gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs`}
            >
              <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <p className="text-slate-400">Seats Used</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {resolvedUsage ? resolvedUsage.activeUsers : 1} /{' '}
                  {resolvedSub.effectiveLimits.maxUsers}
                </p>
              </div>
              {!isPersonalWorkspace && (
                <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                  <p className="text-slate-400">Employees</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {resolvedUsage ? resolvedUsage.employees : 0} /{' '}
                    {resolvedSub.effectiveLimits.maxEmployees || '∞'}
                  </p>
                </div>
              )}
              <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <p className="text-slate-400">Monthly Transactions</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {resolvedUsage ? resolvedUsage.monthlyTransactions : 0} /{' '}
                  {resolvedSub.effectiveLimits.maxMonthlyTransactions ?? '∞'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                <p className="text-slate-400">Renewal / Expiry</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {resolvedSub.expiresAt ? formatDate(resolvedSub.expiresAt) : 'No Expiry'}
                  {resolvedSub.daysRemaining !== null ? ` (${resolvedSub.daysRemaining}d)` : ''}
                </p>
              </div>
            </div>
          )}
        </AnimatedCard>
      )}

      {/* Section B: Account Settings (Profile Details + Change Password) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <AnimatedCard className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Profile Details
              </h2>
              {user?.email && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                  {user.email}
                </span>
              )}
            </div>

            {/* Circular Profile Picture Upload & Preview */}
            <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="relative shrink-0 self-start sm:self-auto">
                  <UserAvatar
                    name={user?.name}
                    src={photoPreviewUrl || savedProfilePhoto}
                    size="xl"
                    className="ring-2 ring-white dark:ring-slate-900 shadow-sm"
                  />
                  {photoPreviewUrl && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wide shadow">
                      Preview
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Personal Profile Picture
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      PNG, JPG, JPEG, or WebP up to 2 MB. Displayed in the header and sidebar.
                    </p>
                  </div>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload profile photo"
                    onChange={handleSelectPhoto}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingPhoto || removingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition-colors disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5 text-emerald-600" />
                      {savedProfilePhoto || photoPreviewUrl ? 'Change Photo' : 'Upload Photo'}
                    </button>

                    {pendingPhotoFile && photoPreviewUrl && (
                      <>
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={handleUploadPhoto}
                          className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold shadow-xs disabled:opacity-60"
                        >
                          {uploadingPhoto ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          {uploadingPhoto ? `Uploading ${photoProgress}%` : 'Save Photo'}
                        </button>
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => {
                            setPendingPhotoFile(null);
                            setPhotoPreviewUrl(null);
                            setPhotoError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </>
                    )}

                    {savedProfilePhoto && !pendingPhotoFile && (
                      <button
                        type="button"
                        disabled={removingPhoto || uploadingPhoto}
                        onClick={handleRemovePhoto}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 transition-colors disabled:opacity-50"
                      >
                        {removingPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        Remove Photo
                      </button>
                    )}
                  </div>

                  {uploadingPhoto && (
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{ width: `${Math.max(15, photoProgress)}%` }}
                      />
                    </div>
                  )}

                  {photoError && (
                    <p role="alert" className="text-[11px] font-medium text-rose-600">
                      {photoError}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              </div>
              <SubmitButton
                loading={savingProfile}
                label="Update Profile"
                loadingLabel="Updating..."
              />
            </form>
          </div>
        </AnimatedCard>

        <AnimatedCard className="xl:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card flex flex-col justify-between">
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                <KeyRound className="w-4 h-4 text-emerald-600" /> Change Password
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" />
                {user?.passwordUpdatedAt ? `Updated ${formatDate(user.passwordUpdatedAt)}` : 'Protected'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4 max-w-xl">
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
            </div>

            <SubmitButton
              loading={savingPassword}
              label="Update Password"
              loadingLabel="Updating..."
            />
          </form>
        </AnimatedCard>
      </div>

      {/* Section C: Organization Settings (Company Logo + Financial Settings) */}
      {canManageOrg && activeOrganization && (
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Organization Financial Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure company branding, legal display name, and GST registration details.
              </p>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              Workspace Slug: {activeOrganization.slug}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Company Logo Uploader */}
            <div className="lg:col-span-5 p-4 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 space-y-3">
              <div className="flex items-start gap-4">
                <div className="relative shrink-0">
                  <OrganizationLogo
                    name={activeOrganization.name}
                    src={logoPreviewUrl || savedOrgLogo}
                    workspaceType="company"
                    size="lg"
                    className="shadow-xs"
                  />
                  {logoPreviewUrl && (
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wide shadow">
                      Preview
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Company Logo
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      PNG (transparent supported), JPG, JPEG, or WebP up to 2 MB. Preserves aspect
                      ratio.
                    </p>
                  </div>

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Upload company logo"
                    onChange={handleSelectLogo}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingLogo || removingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="btn-wave btn-wave-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition-colors disabled:opacity-50"
                    >
                      {savedOrgLogo || logoPreviewUrl ? (
                        <Upload className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {savedOrgLogo || logoPreviewUrl ? 'Replace Logo' : 'Upload Logo'}
                    </button>

                    {pendingLogoFile && logoPreviewUrl && (
                      <>
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={handleUploadLogo}
                          className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold shadow-xs disabled:opacity-60"
                        >
                          {uploadingLogo ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          {uploadingLogo ? `Uploading ${logoProgress}%` : 'Save Logo'}
                        </button>
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={() => {
                            setPendingLogoFile(null);
                            setLogoPreviewUrl(null);
                            setLogoError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </>
                    )}

                    {savedOrgLogo && !pendingLogoFile && (
                      <button
                        type="button"
                        disabled={removingLogo || uploadingLogo}
                        onClick={handleRemoveLogo}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 transition-colors disabled:opacity-50"
                      >
                        {removingLogo ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        Remove Logo
                      </button>
                    )}
                  </div>

                  {uploadingLogo && (
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{ width: `${Math.max(15, logoProgress)}%` }}
                      />
                    </div>
                  )}

                  {logoError && (
                    <p role="alert" className="text-[11px] font-medium text-rose-600">
                      {logoError}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Organization Financial Details Form */}
            <form onSubmit={handleSaveOrg} className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              <SubmitButton
                loading={savingOrg}
                label="Save Organization Settings"
                loadingLabel="Saving..."
              />
            </form>
          </div>
        </AnimatedCard>
      )}

      {/* Section D: Preferences & Session Security */}
      <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-card">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Notification Preferences
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choose which financial alerts and workflow notifications you receive.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {Object.entries(notifPrefs).map(([key, val]) => (
            <label
              key={key}
              className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
            >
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
              <span className="capitalize font-medium text-slate-700 dark:text-slate-200">
                {key.replace(/([A-Z])/g, ' $1')}
              </span>
            </label>
          ))}
        </div>
      </AnimatedCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card">
          <div className="flex items-center justify-between mb-3 gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Active Sessions
            </h2>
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
                <div
                  key={s._id}
                  className="flex justify-between items-center gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate text-slate-800 dark:text-slate-100">
                      {s.userAgent || 'Browser Session'}
                    </p>
                    <p className="text-slate-400">{s.ipAddress || '—'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRevokeTarget({
                        _id: s._id,
                        label: s.userAgent || s.ipAddress || 'this session',
                      })
                    }
                    className="text-rose-600 hover-underline-ltr hover-slide-text font-medium shrink-0"
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </div>
        </AnimatedCard>

        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card">
          <h2 className="text-sm font-semibold mb-3 text-slate-900 dark:text-white">
            Recent Login History
          </h2>
          <div className="space-y-2 text-xs">
            {loginHistory.length === 0 ? (
              <p className="text-slate-400">No recent login history.</p>
            ) : (
              loginHistory.slice(0, 8).map((l) => (
                <div
                  key={l._id}
                  className="flex justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                >
                  <span className="font-mono truncate text-slate-700 dark:text-slate-200">
                    {l.event}
                  </span>
                  <span className="text-slate-400 shrink-0">{formatDate(l.createdAt)}</span>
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
