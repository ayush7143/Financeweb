import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Building2 } from 'lucide-react';
import { organizationService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, selectCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionLoader } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { OrganizationSummary } from '../types';

export const OrganizationsPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [orgs, setOrgs] = useState<OrganizationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    name: '',
    gstin: '',
    defaultCurrency: 'INR',
    plan: 'enterprise',
    maxUsers: '100',
  });

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const resp = await organizationService.list();
      setOrgs(resp.data.data || []);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadOrgs();
  }, [loadOrgs]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await organizationService.create({
        ...form,
        maxUsers: Number(form.maxUsers),
      });
      showToast('Organization created', 'success');
      setShowCreate(false);
      await loadOrgs();
      await refreshProfile();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatedPage className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Organizations & Subscriptions</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-tenant organizations, subscription tiers, license keys, and status controls.
          </p>
        </div>
        {user?.isSuperAdmin && (
          <button
            onClick={() => setShowCreate(true)}
            className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span className="hover-slide-text">Create Organization</span>
          </button>
        )}
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load organizations" message={loadError} onRetry={loadOrgs} />
      )}

      {loading ? (
        <SectionLoader label="Loading tenant organizations..." />
      ) : orgs.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No organizations available"
          description="Create an organization workspace to isolate multi-tenant ledgers, users, and permissions."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {orgs.map((o) => (
            <AnimatedCard
              key={o._id}
              hoverable
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-sm">{o.name}</h3>
                  <p className="text-xs font-mono text-slate-400">{o.slug}</p>
                </div>
                <StatusBadge status={o.status} />
              </div>
              <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                <p>Currency: {o.defaultCurrency}</p>
                <p>GSTIN: {o.gstin || 'Not configured'}</p>
                <p>
                  Plan: <strong className="uppercase">{o.subscription?.plan}</strong> ({o.subscription?.maxUsers} seats)
                </p>
                <p className="font-mono text-[11px] text-slate-400">
                  License: {o.subscription?.licenseKey}
                </p>
              </div>
              {user?.isSuperAdmin && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    onClick={async () => {
                      await organizationService.updateStatus(
                        o._id,
                        o.status === 'active' ? 'suspended' : 'active'
                      );
                      showToast(`Organization ${o.status === 'active' ? 'suspended' : 'activated'}`, 'success');
                      loadOrgs();
                    }}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {o.status === 'active' ? 'Suspend Org' : 'Activate Org'}
                  </button>
                </div>
              )}
            </AnimatedCard>
          ))}
        </div>
      )}

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Organization" size="sm">
        <form onSubmit={handleCreate} className="space-y-3">
          <FormField label="Organization Name" required>
            <input
              required
              placeholder="Acme Technologies Pvt Ltd"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="GSTIN">
            <input
              placeholder="27AABCA1234Z1Z5"
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              className={inputCls}
            />
          </FormField>
          <FormField label="Subscription Plan">
            <select
              value={form.plan}
              onChange={(e) => setForm({ ...form, plan: e.target.value })}
              className={selectCls}
            >
              <option value="starter">Starter</option>
              <option value="growth">Growth</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </FormField>
          <SubmitButton loading={submitting} label="Create Organization" loadingLabel="Creating..." className="w-full" />
        </form>
      </Modal>
    </AnimatedPage>
  );
};
