import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { API_BASE_URL } from '../api/client';
import { authService } from '../api/services';
import { AuthSplitLayout } from '../components/auth/AuthSplitLayout';
import { SubmitButton } from '../components/ui/FormControls';
import { HoverSlideLink } from '../components/motion/MotionPrimitives';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin@fincore.dev' },
  { label: 'Admin', email: 'admin@fincore.dev' },
  { label: 'Finance Mgr', email: 'finance@fincore.dev' },
  { label: 'Accountant', email: 'accountant@fincore.dev' },
  { label: 'HR / Payroll', email: 'hr@fincore.dev' },
  { label: 'Employee', email: 'employee@fincore.dev' },
  { label: 'Auditor', email: 'auditor@fincore.dev' },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const oauthErr = searchParams.get('error');
    if (oauthErr) {
      const msg =
        oauthErr === 'account_suspended'
          ? 'Your account has been suspended or deactivated. Contact your administrator.'
          : oauthErr === 'google_not_configured'
            ? 'Google Sign-In is not configured on the backend environment yet.'
            : 'Google authentication failed or was cancelled. Please try again.';
      setError(msg);
      searchParams.delete('error');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    authService
      .config()
      .then((res) => {
        if (typeof res.data?.data?.googleEnabled === 'boolean') {
          setGoogleEnabled(res.data.data.googleEnabled);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      await login(email, password, rememberMe);
      showToast('Signed in successfully', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    setError('');
    setGoogleLoading(true);
    window.location.href = `${API_BASE_URL}/api/v1/auth/google`;
  };

  return (
    <AuthSplitLayout modeSwitcher="login">
      <h1 className="text-xl font-bold text-white mb-1">Welcome back</h1>
      <p className="text-xs text-slate-400 mb-6">
        Sign in with your corporate account or Google Workspace.
      </p>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          role="alert"
          className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs"
        >
          {error}
        </motion.div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-slate-300 mb-1.5">
            Email Address <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm transition-all focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-slate-300">
              Password <span className="text-rose-400">*</span>
            </label>
            <HoverSlideLink to="/forgot-password" className="text-xs text-emerald-400 hover:text-emerald-300">
              Forgot password?
            </HoverSlideLink>
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 pl-10 pr-10 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm transition-all focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
          />
          Keep me signed in
        </label>

        <SubmitButton
          loading={loading}
          label="Sign In"
          loadingLabel="Signing in..."
          className="w-full"
        />
      </form>

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-800" />
        </div>
        <div className="relative flex justify-center text-[11px]">
          <span className="px-2.5 bg-slate-900 text-slate-500 uppercase tracking-wider">
            Or continue with
          </span>
        </div>
      </div>

      <motion.button
        type="button"
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.98 }}
        disabled={!googleEnabled || googleLoading}
        onClick={handleGoogleSignIn}
        title={!googleEnabled ? 'Google OAuth requires GOOGLE_CLIENT_ID on the server' : undefined}
        className="btn-wave btn-wave-dark w-full h-10 rounded-xl border border-slate-700 bg-slate-800/70 text-slate-100 text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>
          {googleLoading
            ? 'Redirecting to Google...'
            : googleEnabled
              ? 'Continue with Google'
              : 'Google OAuth (Configure Client ID)'}
        </span>
      </motion.button>

      <div className="mt-6 pt-5 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <span>New organization?</span>
        <HoverSlideLink to="/register" className="text-emerald-400 hover:text-emerald-300 font-medium">
          Create an account
        </HoverSlideLink>
      </div>

      {import.meta.env.DEV && (
        <div className="mt-5 pt-4 border-t border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Dev Quick Fill (Password: Password123!)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('Password123!');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium border border-slate-700 transition-colors"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthSplitLayout>
  );
};
