import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { API_BASE_URL } from '../api/client';
import { authService } from '../api/services';
import { AccountType, CompanyOnboardingFields } from '../types';
import { AuthSplitLayout } from '../components/auth/AuthSplitLayout';
import { AccountTypeSelector } from '../components/auth/AccountTypeSelector';
import {
  buildCompanyOnboardingPayload,
  CompanyOnboardingFieldsGroup,
  EMPTY_COMPANY_FIELDS,
  validateCompanyOnboardingFields,
} from '../components/auth/CompanyOnboardingFields';
import { SubmitButton } from '../components/ui/FormControls';
import { HoverSlideLink } from '../components/motion/MotionPrimitives';

const PASSWORD_RULES = [
  { id: 'length', label: '8+ chars', test: (v: string) => v.length >= 8 },
  { id: 'upper', label: 'Uppercase', test: (v: string) => /[A-Z]/.test(v) },
  { id: 'lower', label: 'Lowercase', test: (v: string) => /[a-z]/.test(v) },
  { id: 'number', label: 'Number', test: (v: string) => /[0-9]/.test(v) },
];

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState<AccountType>('individual');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [company, setCompany] = useState<CompanyOnboardingFields>(EMPTY_COMPANY_FIELDS);
  const [showPassword, setShowPassword] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address');
      return;
    }
    if (accountType === 'business') {
      const companyErr = validateCompanyOnboardingFields(company);
      if (companyErr) {
        setError(companyErr);
        return;
      }
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (!/[A-Z]/.test(form.password)) {
      setError('Password must include an uppercase letter');
      return;
    }
    if (!/[a-z]/.test(form.password)) {
      setError('Password must include a lowercase letter');
      return;
    }
    if (!/[0-9]/.test(form.password)) {
      setError('Password must include a number');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await register({
        accountType,
        name: trimmedName,
        email: trimmedEmail,
        password: form.password,
        ...(accountType === 'business' ? buildCompanyOnboardingPayload(company) : {}),
      });
      showToast(
        accountType === 'individual'
          ? 'Personal finance workspace created successfully'
          : 'Company Finance ERP workspace created successfully',
        'success'
      );
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout cardClassName={accountType === 'business' ? 'max-w-lg' : 'max-w-md'}>
      <h1 className="text-xl font-bold text-white mb-1">Get Started with FinCore</h1>
      <p className="text-xs text-slate-400 mb-4">
        Choose how you want to use FinCore, then create your account.
      </p>

      <AccountTypeSelector
        value={accountType}
        onChange={(next) => {
          setAccountType(next);
          setError('');
        }}
      />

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

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium text-slate-300 mb-1">
            Full Name <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Aarav Mehta"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300 mb-1">
            {accountType === 'business' ? 'Admin Email' : 'Email Address'}{' '}
            <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder={accountType === 'business' ? 'finance@company.com' : 'you@example.com'}
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        {accountType === 'business' && (
          <CompanyOnboardingFieldsGroup
            values={company}
            onChange={(patch) => setCompany((prev) => ({ ...prev, ...patch }))}
            idPrefix="reg"
          />
        )}

        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium text-slate-300 mb-1">
            Password <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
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
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Password requirements">
            {PASSWORD_RULES.map((rule) => {
              const passed = rule.test(form.password);
              return (
                <span
                  key={rule.id}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border transition-colors ${
                    passed
                      ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                      : 'bg-slate-800/70 border-slate-700 text-slate-400'
                  }`}
                >
                  {passed && <Check className="w-3 h-3" />}
                  {rule.label}
                </span>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-confirm-password"
            className="block text-xs font-medium text-slate-300 mb-1"
          >
            Confirm Password <span className="text-rose-400">*</span>
          </label>
          <input
            id="reg-confirm-password"
            type={showPassword ? 'text' : 'password'}
            required
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
            className="w-full h-10 px-3 rounded-xl bg-slate-800/90 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <SubmitButton
          loading={loading}
          label={
            accountType === 'individual' ? 'Create Personal Account' : 'Create Company Workspace'
          }
          loadingLabel={
            accountType === 'individual'
              ? 'Creating personal workspace...'
              : 'Provisioning company ERP...'
          }
          className="w-full"
        />
      </form>

      {googleEnabled && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => {
              window.location.href = `${API_BASE_URL}/api/v1/auth/google`;
            }}
            className="w-full h-10 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            Continue with Google
          </button>
        </div>
      )}

      <div className="mt-5 text-center text-xs text-slate-400">
        Already have an account?{' '}
        <HoverSlideLink to="/login" className="text-emerald-400 hover:text-emerald-300 font-medium">
          Sign in
        </HoverSlideLink>
      </div>
    </AuthSplitLayout>
  );
};
