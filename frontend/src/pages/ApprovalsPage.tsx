import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, CheckSquare } from 'lucide-react';
import { approvalService } from '../api/services';
import { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { PermissionGate } from '../components/ui/PermissionGate';
import { AnimatedPage, AnimatedCard } from '../components/motion/MotionPrimitives';
import { FormField, inputCls, SubmitButton } from '../components/ui/FormControls';
import { EmptyState } from '../components/ui/EmptyState';
import { SectionLoader } from '../components/ui/Loaders';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { formatCurrency, formatDate } from '../utils/format';

interface ApprovalReq {
  _id: string;
  entityType: string;
  entityNumber: string;
  amount: number;
  currentStageIndex: number;
  stages: Array<{ order: number; name: string; requiredRoleSlug: string }>;
  status: string;
  requestedBy?: { name: string; email: string };
  history: Array<{
    stageName: string;
    action: string;
    actorName: string;
    comment?: string;
    timestamp: string;
  }>;
  createdAt: string;
}

export const ApprovalsPage: React.FC = () => {
  const { activeOrganization } = useAuth();
  const { showToast } = useToast();
  const currency = activeOrganization?.defaultCurrency || 'INR';

  const [requests, setRequests] = useState<ApprovalReq[]>([]);
  const [workflows, setWorkflows] = useState<
    Array<{ _id: string; name: string; entityType: string; stages: Array<{ name: string; requiredRoleSlug: string }> }>
  >([]);
  const [selected, setSelected] = useState<ApprovalReq | null>(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [reqResp, wfResp] = await Promise.all([
        approvalService.listRequests(),
        approvalService.listWorkflows().catch(() => ({ data: { data: [] } })),
      ]);
      setRequests(reqResp.data.data || []);
      setWorkflows(wfResp.data.data || []);
    } catch (err) {
      const msg = extractErrorMessage(err);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const decide = async (reqItem: ApprovalReq, decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !comment.trim()) {
      showToast('Please provide a rejection reason', 'error');
      return;
    }
    setDecidingId(reqItem._id);
    try {
      await approvalService.decide(reqItem._id, { decision, comment });
      showToast(`${reqItem.entityNumber} ${decision}d`, 'success');
      setSelected(null);
      setComment('');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <AnimatedPage className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Approval Workflows & Queue</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Multi-stage review queue with audit trail, comments, and configurable escalation stages.
        </p>
      </div>

      {loadError && !loading && (
        <ErrorStateBanner title="Could not load approval queue" message={loadError} onRetry={loadData} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {loading ? (
            <SectionLoader label="Loading approval queue..." />
          ) : requests.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title="Approval queue is clear"
              description="No expenses, payroll runs, or financial documents are awaiting your review."
            />
          ) : (
            requests.map((r) => {
              const stage = r.stages[r.currentStageIndex];
              const isBusy = decidingId === r._id;
              return (
                <AnimatedCard
                  key={r._id}
                  hoverable
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 shadow-card"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold">{r.entityNumber}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.entityType.toUpperCase()} • Requested by {r.requestedBy?.name || 'User'} on{' '}
                        {formatDate(r.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold">{formatCurrency(r.amount, currency)}</p>
                      {stage && (r.status === 'Pending' || r.status === 'Escalated') && (
                        <p className="text-[11px] text-indigo-600 dark:text-indigo-400">
                          Stage {r.currentStageIndex + 1}/{r.stages.length}: {stage.name}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Timeline */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {r.history.map((h, idx) => (
                      <div
                        key={idx}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800"
                      >
                        <strong>{h.actorName}</strong> ({h.action}) — {h.stageName}
                        {h.comment ? `: "${h.comment}"` : ''}
                      </div>
                    ))}
                  </div>

                  {(r.status === 'Pending' || r.status === 'Escalated') && (
                    <PermissionGate permission={['approvals:approve', 'expenses:approve', 'payroll:approve']}>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          disabled={isBusy}
                          onClick={() => decide(r, 'approve')}
                          className="btn-wave btn-wave-primary inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold transition-all disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> {isBusy ? 'Approving...' : 'Approve Stage'}
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={() => setSelected(r)}
                          className="btn-wave btn-wave-danger inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold transition-all disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </PermissionGate>
                  )}
                </AnimatedCard>
              );
            })
          )}
        </div>

        <AnimatedCard className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 h-fit shadow-card">
          <h2 className="text-sm font-semibold mb-3">Configured Workflows</h2>
          <div className="space-y-3">
            {workflows.map((wf) => (
              <div key={wf._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <p className="text-xs font-bold">{wf.name}</p>
                <p className="text-[11px] text-slate-500 uppercase mb-2">{wf.entityType}</p>
                <ol className="space-y-1 text-xs">
                  {wf.stages.map((s, idx) => (
                    <li key={idx}>
                      {idx + 1}. {s.name} ({s.requiredRoleSlug})
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </AnimatedCard>
      </div>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={`Reject ${selected?.entityNumber || ''}`}
        size="sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (selected) decide(selected, 'reject');
          }}
          className="space-y-4"
        >
          <FormField label="Reason for rejection" required>
            <textarea
              rows={3}
              required
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Explain why this request is rejected..."
              className={`${inputCls} !h-auto py-2`}
            />
          </FormField>
          <SubmitButton
            loading={Boolean(selected && decidingId === selected._id)}
            label="Confirm Rejection"
            loadingLabel="Rejecting..."
            variant="danger"
            className="w-full"
          />
        </form>
      </Modal>
    </AnimatedPage>
  );
};
