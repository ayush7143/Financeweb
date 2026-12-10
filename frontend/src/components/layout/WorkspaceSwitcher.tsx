import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Building2, Check, ChevronDown, Loader2, User } from 'lucide-react';
import { AuthSessionData, WorkspaceType } from '../../types';
import { dropdownVariants } from '../motion/MotionPrimitives';
import { StatusBadge } from '../ui/StatusBadge';

interface WorkspaceSwitcherProps {
  organizations: AuthSessionData['organizations'];
  activeOrganizationId: string | null;
  activeWorkspaceType: WorkspaceType;
  isSuperAdmin?: boolean;
  onSwitch: (orgId: string) => Promise<void>;
}

export const WorkspaceSwitcher: React.FC<WorkspaceSwitcherProps> = ({
  organizations,
  activeOrganizationId,
  activeWorkspaceType,
  isSuperAdmin = false,
  onSwitch,
}) => {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const personalWorkspaces = useMemo(
    () => organizations.filter((o) => o.organization.workspaceType === 'personal'),
    [organizations]
  );
  const companyWorkspaces = useMemo(
    () => organizations.filter((o) => (o.organization.workspaceType || 'company') === 'company'),
    [organizations]
  );

  const activeEntry = useMemo(
    () => organizations.find((o) => o.organization._id === activeOrganizationId) || organizations[0],
    [organizations, activeOrganizationId]
  );

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (organizations.length === 0) return null;

  const activeName = activeEntry?.organization.name || 'Workspace';
  const activeRoleLabel = isSuperAdmin
    ? 'Platform Super Admin'
    : activeEntry?.roles.map((r) => r.name).join(', ') ||
      (activeWorkspaceType === 'personal' ? 'Individual Owner' : 'Member');

  const handleSelect = async (orgId: string) => {
    if (orgId === activeOrganizationId || switchingId) {
      setOpen(false);
      return;
    }
    setSwitchingId(orgId);
    try {
      await onSwitch(orgId);
      setOpen(false);
    } catch {
      // handled gracefully by caller toast
    } finally {
      setSwitchingId(null);
    }
  };

  const renderGroup = (
    title: string,
    list: AuthSessionData['organizations'],
    type: 'personal' | 'company'
  ) => {
    if (list.length === 0) return null;
    return (
      <div className="py-1">
        <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {title}
        </p>
        <div className="space-y-0.5 px-1.5">
          {list.map((item) => {
            const org = item.organization;
            const isActive = org._id === activeOrganizationId;
            const roleText = isSuperAdmin
              ? 'Platform Admin'
              : item.roles.map((r) => r.name).join(', ') ||
                (type === 'personal' ? 'Individual Owner' : 'Member');
            const isBusy = switchingId === org._id;

            return (
              <button
                key={org._id}
                type="button"
                role="option"
                aria-selected={isActive}
                disabled={Boolean(switchingId)}
                onClick={() => handleSelect(org._id)}
                className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                } disabled:opacity-60`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      type === 'personal'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300'
                    }`}
                  >
                    {type === 'personal' ? (
                      <User className="w-3.5 h-3.5" />
                    ) : (
                      <Building2 className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-semibold truncate">{org.name}</p>
                      {org.status !== 'active' && <StatusBadge status={org.status} />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {type === 'personal' ? 'Personal' : 'Company'} • {roleText}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  ) : isActive ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Switch workspace"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((s) => !s)}
        className="flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 hover:border-emerald-400/70 transition-colors max-w-[205px] sm:max-w-[250px] text-left"
      >
        <div
          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
            activeWorkspaceType === 'personal'
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300'
          }`}
        >
          {activeWorkspaceType === 'personal' ? (
            <User className="w-3.5 h-3.5" />
          ) : (
            <Building2 className="w-3.5 h-3.5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
            {activeName}
          </p>
          <p className="hidden sm:block text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
            {activeWorkspaceType === 'personal' ? 'Personal' : 'Company'} • {activeRoleLabel}
          </p>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label="Available Workspaces"
            variants={reduced ? undefined : dropdownVariants}
            initial={reduced ? false : 'initial'}
            animate="animate"
            exit="exit"
            className="absolute left-0 mt-2 w-72 sm:w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto"
          >
            {renderGroup('Personal Workspace', personalWorkspaces, 'personal')}
            {renderGroup('Company Workspaces', companyWorkspaces, 'company')}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
