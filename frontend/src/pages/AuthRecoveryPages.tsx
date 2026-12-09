import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { authService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AuthSplitLayout } from '../components/auth/AuthSplitLayout';
import { SubmitButton } from '../components/ui/FormControls';
import { AppBootLoader } from '../components/ui/Loaders';
import { HoverSlideLink } from '../components/motion/MotionPrimitives';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const resp = await authService.forgotPassword(email);
      setMessage(resp.data.data.message);
    } catch (err) {
      setMessage(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout>
      <h1 className="text-xl font-bold text-white mb-1">Reset Password</h1>
      <p className="text-xs text-slate-400 mb-6">
        Enter your registered email to receive a 1-hour secure password reset link.
      </p>
      {message && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs">
          {message}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <SubmitButton
          loading={loading}
          label="Send Reset Link"
          loadingLabel="Sending..."
          className="w-full"
        />
      </form>
      <div className="text-center mt-5">
        <HoverSlideLink to="/login" className="text-xs text-emerald-400 hover:text-emerald-300">
          Back to Sign In
        </HoverSlideLink>
      </div>
    </AuthSplitLayout>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const token = new URLSearchParams(window.location.search).get('token') || '';
      await authService.resetPassword({ token, newPassword });
      navigate('/login');
    } catch (err) {
      setStatus(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout>
      <h1 className="text-xl font-bold text-white mb-1">Set New Password</h1>
      <p className="text-xs text-slate-400 mb-6">
        Choose a strong password containing at least 8 characters.
      </p>
      {status && <p className="text-xs text-rose-400 mb-3">{status}</p>}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New strong password"
            className="w-full h-10 pl-10 pr-10 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((s) => !s)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        <SubmitButton
          loading={loading}
          label="Reset Password"
          loadingLabel="Resetting..."
          className="w-full"
        />
      </form>
      <div className="text-center mt-5">
        <HoverSlideLink to="/login" className="text-xs text-emerald-400 hover:text-emerald-300">
          Back to Sign In
        </HoverSlideLink>
      </div>
    </AuthSplitLayout>
  );
};

export const AuthSuccessPage: React.FC = () => {
  const { loginWithAccessToken } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const token = params.get('token');
    const refresh = params.get('refresh') || undefined;
    if (token) {
      window.history.replaceState(null, '', window.location.pathname);
      loginWithAccessToken(token, refresh).then((sessionData) =>
        navigate(sessionData?.needsWorkspaceOnboarding ? '/onboarding/workspace' : '/', {
          replace: true,
        })
      );
    } else {
      navigate('/login?error=oauth_failed', { replace: true });
    }
  }, [loginWithAccessToken, navigate]);

  return <AppBootLoader message="Completing OAuth sign in..." />;
};
