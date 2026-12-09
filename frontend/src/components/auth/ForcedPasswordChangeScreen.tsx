import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Eye, EyeOff, Lock, CheckCircle2, LogOut } from 'lucide-react';
import { authService } from '../../api/services';
import { extractErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { SubmitButton } from '../ui/FormControls';
import { EASE_OUT } from '../motion/MotionPrimitives';

export const ForcedPasswordChangeScreen: React.FC = () => {
  const { user, refreshProfile, logout } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const rules = [
    { label: 'At least 8 characters', ok: newPassword.length >= 8 },
    { label: 'One uppercase letter (A-Z)', ok: /[A-Z]/.test(newPassword) },
    { label: 'One lowercase letter (a-z)', ok: /[a-z]/.test(newPassword) },
    { label: 'One digit (0-9)', ok: /[0-9]/.test(newPassword) },
    { label: 'Matches confirmation', ok: Boolean(newPassword) && newPassword === confirmPassword },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match');
      return;
    }
    setSubmitting(true);
    try {
      await authService.changePassword({
        currentPassword: currentPassword || undefined,
        newPassword,
      });
      await refreshProfile();
      showToast('Password updated. Welcome back to your workspace.', 'success');
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not update password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8"
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Password Update Required
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your administrator required a password reset for {user?.email}.
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {user?.authProvider !== 'google' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Current / Temporary Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your temporary or current password"
                  className="w-full h-10 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                <button
                  type="button"
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  onClick={() => setShowCurrent((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showNew ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Choose a strong permanent password"
                className="w-full h-10 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                onClick={() => setShowNew((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Confirm New Password
            </label>
            <input
              type={showNew ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
            {rules.map((r) => (
              <div
                key={r.label}
                className={`flex items-center gap-2 text-[11px] ${
                  r.ok ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500'
                }`}
              >
                <CheckCircle2 className={`w-3.5 h-3.5 ${r.ok ? 'opacity-100' : 'opacity-35'}`} />
                <span>{r.label}</span>
              </div>
            ))}
          </div>

          <SubmitButton
            loading={submitting}
            disabled={!rules.every((r) => r.ok)}
            label="Update Password & Continue"
            loadingLabel="Updating password..."
            className="w-full"
          />
        </form>

        <button
          type="button"
          onClick={() => logout()}
          className="mt-4 w-full inline-flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-rose-600 py-1.5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </motion.div>
    </div>
  );
};
