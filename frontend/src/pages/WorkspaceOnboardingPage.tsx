import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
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

export const WorkspaceOnboardingPage: React.FC = () => {
  const { user, completeWorkspaceOnboarding, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState<AccountType>('individual');
  const [company, setCompany] = useState<CompanyOnboardingFields>({
    ...EMPTY_COMPANY_FIELDS,
    contactPerson: user?.name || '',
    businessEmail: user?.email || '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !completeWorkspaceOnboarding) return;
    setError('');

    if (accountType === 'business') {
      const errMsg = validateCompanyOnboardingFields(company);
      if (errMsg) {
        setError(errMsg);
        return;
      }
    }

    setLoading(true);
    try {
      await completeWorkspaceOnboarding({
        accountType,
        ...(accountType === 'business' ? buildCompanyOnboardingPayload(company) : {}),
      });
      showToast(
        accountType === 'individual'
          ? 'Personal workspace ready'
          : 'Company workspace ready',
        'success'
      );
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workspace provisioning failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthSplitLayout
      cardClassName={accountType === 'business' ? 'max-w-lg' : 'max-w-md'}
      subtitle="Select your FinCore workspace mode to continue"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <h1 className="text-xl font-bold text-white">Choose Your Workspace</h1>
          <p className="text-xs text-slate-400 mt-1">
            Signed in as <span className="text-emerald-400 font-medium">{user?.email}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>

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
        {accountType === 'individual' ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300 space-y-1.5">
            <p className="font-semibold text-white">Personal Finance Workspace</p>
            <p className="text-slate-400 leading-relaxed">
              We will provision an isolated personal workspace with income tracking, expense
              categorization, monthly budgets, and personal financial reports.
            </p>
          </div>
        ) : (
          <CompanyOnboardingFieldsGroup
            values={company}
            onChange={(patch) => setCompany((prev) => ({ ...prev, ...patch }))}
            idPrefix="onb"
          />
        )}

        <SubmitButton
          loading={loading}
          label={
            accountType === 'individual'
              ? 'Launch Personal Workspace'
              : 'Create Company Workspace'
          }
          loadingLabel="Provisioning workspace..."
          className="w-full"
        />
      </form>
    </AuthSplitLayout>
  );
};
