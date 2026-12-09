import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Search,
  Receipt,
  FileText,
  CreditCard,
  Building2,
  Users,
  BookOpen,
  PiggyBank,
  CheckSquare,
  BarChart3,
  TrendingUp,
  UserPlus,
  Shield,
  KeyRound,
  ShieldAlert,
  Settings,
  Clock,
  ArrowRight,
  Command,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { EASE_OUT } from '../motion/MotionPrimitives';

export interface QuickActionItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'Finance' | 'Approvals' | 'Reports' | 'Administration';
  to: string;
  permission?: string | string[];
  workspace?: 'company' | 'personal';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const RECENT_STORAGE_KEY = 'fincore.quickactions.recent';

export const QUICK_ACTIONS: QuickActionItem[] = [
  // Finance
  {
    id: 'add-expense',
    title: 'Add Expense',
    subtitle: 'Submit a new vendor, employee, or operational expense',
    category: 'Finance',
    to: '/expenses?action=new',
    permission: 'expenses:create',
    keywords: 'expense receipt claim reimbursement spend',
    icon: Receipt,
  },
  {
    id: 'create-invoice',
    title: 'Create Invoice',
    subtitle: 'Generate a GST-compliant billing invoice',
    category: 'Finance',
    to: '/invoices?action=new',
    permission: 'invoices:create',
    workspace: 'company',
    keywords: 'invoice billing gst client customer',
    icon: FileText,
  },
  {
    id: 'record-payment',
    title: 'Record Payment',
    subtitle: 'Log vendor payout, reimbursement, or receipt transaction',
    category: 'Finance',
    to: '/payments?action=new',
    permission: 'payments:create',
    workspace: 'company',
    keywords: 'payment payout settlement transaction transfer',
    icon: CreditCard,
  },
  {
    id: 'add-vendor',
    title: 'Add Vendor',
    subtitle: 'Register a supplier with GSTIN and banking details',
    category: 'Finance',
    to: '/vendors?action=new',
    permission: 'vendors:create',
    workspace: 'company',
    keywords: 'vendor supplier contractor onboarding',
    icon: Building2,
  },
  {
    id: 'add-employee',
    title: 'Add Employee',
    subtitle: 'Create employee profile and compensation structure',
    category: 'Finance',
    to: '/employees?action=new',
    permission: 'employees:create',
    workspace: 'company',
    keywords: 'employee staff hr salary payroll member',
    icon: Users,
  },
  {
    id: 'create-journal',
    title: 'Create Journal Entry',
    subtitle: 'Post balanced double-entry accounting journal lines',
    category: 'Finance',
    to: '/accounting?tab=journals&action=new',
    permission: 'accounting:create',
    workspace: 'company',
    keywords: 'journal debit credit ledger accounting entry',
    icon: BookOpen,
  },
  {
    id: 'budgets-income',
    title: 'Budgets & Income',
    subtitle: 'Review budget caps, allocations, and revenue inflows',
    category: 'Finance',
    to: '/budgets',
    permission: ['budgets:read', 'income:read'],
    keywords: 'budget allocation income revenue target',
    icon: PiggyBank,
  },
  // Approvals
  {
    id: 'pending-approvals',
    title: 'Pending Approvals',
    subtitle: 'Inspect items awaiting manager or finance sign-off',
    category: 'Approvals',
    to: '/approvals',
    permission: 'approvals:read',
    workspace: 'company',
    keywords: 'approval queue workflow pending decision',
    icon: CheckSquare,
  },
  {
    id: 'review-expenses',
    title: 'Review Expenses',
    subtitle: 'Audit submitted employee & vendor expense requests',
    category: 'Approvals',
    to: '/expenses',
    permission: 'expenses:approve',
    workspace: 'company',
    keywords: 'review verify expense approve reject',
    icon: Receipt,
  },
  {
    id: 'approve-requests',
    title: 'Approve Requests',
    subtitle: 'Approve or reject escalated financial workflow requests',
    category: 'Approvals',
    to: '/approvals',
    permission: 'approvals:approve',
    workspace: 'company',
    keywords: 'approve reject workflow signoff authorize',
    icon: CheckSquare,
  },
  // Reports
  {
    id: 'financial-reports',
    title: 'Financial Reports',
    subtitle: 'Open full financial statements, exports, and analytics',
    category: 'Reports',
    to: '/reports',
    permission: 'reports:read',
    keywords: 'reports statements export csv excel pdf',
    icon: BarChart3,
  },
  {
    id: 'expense-summary',
    title: 'Expense Summary',
    subtitle: 'View categorized spend breakdown and trends',
    category: 'Reports',
    to: '/reports?report=expense-summary',
    permission: 'reports:read',
    keywords: 'expense summary report spending analytics',
    icon: BarChart3,
  },
  {
    id: 'profit-loss',
    title: 'Profit & Loss',
    subtitle: 'Analyze revenue, operating costs, and net profitability',
    category: 'Reports',
    to: '/reports?report=profit-loss',
    permission: 'reports:read',
    keywords: 'profit loss p&l pnl income statement',
    icon: TrendingUp,
  },
  // Administration
  {
    id: 'add-user',
    title: 'Add User',
    subtitle: 'Provision a new team member with RBAC role assignment',
    category: 'Administration',
    to: '/users?action=new',
    permission: 'users:create',
    workspace: 'company',
    keywords: 'user create invite account password access',
    icon: UserPlus,
  },
  {
    id: 'manage-roles',
    title: 'Manage Roles',
    subtitle: 'Create custom roles or clone existing RBAC templates',
    category: 'Administration',
    to: '/roles?tab=matrix',
    permission: 'roles:read',
    workspace: 'company',
    keywords: 'role rbac matrix custom role clone',
    icon: Shield,
  },
  {
    id: 'manage-permissions',
    title: 'Manage Permissions',
    subtitle: 'Assign granular module, action, or delegated privileges',
    category: 'Administration',
    to: '/roles?tab=assignments',
    permission: 'roles:manage',
    workspace: 'company',
    keywords: 'permission delegate grant revoke matrix',
    icon: KeyRound,
  },
  {
    id: 'view-audit-history',
    title: 'View Audit History',
    subtitle: 'Inspect security trails, login logs, and sensitive access',
    category: 'Administration',
    to: '/audit-logs',
    permission: ['audit.security.read', 'audit.login.read', 'audit.activity.read', 'audit:read'],
    workspace: 'company',
    keywords: 'audit logs security login history activity compliance',
    icon: ShieldAlert,
  },
  {
    id: 'profile-settings',
    title: 'Security & Password Settings',
    subtitle: 'Update your password, active sessions, and preferences',
    category: 'Administration',
    to: '/settings',
    keywords: 'profile settings password sessions security',
    icon: Settings,
  },
];

interface QuickActionsPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const QuickActionsPalette: React.FC<QuickActionsPaletteProps> = ({ open, onClose }) => {
  const { hasPermission, activeWorkspaceType, activeOrganization } = useAuth();
  const currentWorkspaceType =
    activeWorkspaceType || activeOrganization?.workspaceType || 'company';
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const permittedActions = useMemo(
    () =>
      QUICK_ACTIONS.filter(
        (a) =>
          (!a.workspace || a.workspace === currentWorkspaceType) &&
          (!a.permission || hasPermission(a.permission))
      ),
    [hasPermission, currentWorkspaceType]
  );

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return permittedActions;
    return permittedActions.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
  }, [permittedActions, query]);

  const recentActions = useMemo(() => {
    if (query.trim()) return [];
    const byId = new Map(permittedActions.map((a) => [a.id, a]));
    return recentIds.map((id) => byId.get(id)).filter((x): x is QuickActionItem => Boolean(x));
  }, [permittedActions, recentIds, query]);

  // Flat ordered list for consistent keyboard Up/Down/Enter indexing
  const orderedList = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ section: string; item: QuickActionItem }> = [];
    for (const r of recentActions) {
      seen.add(r.id);
      items.push({ section: 'Recently Used', item: r });
    }
    const categories: Array<QuickActionItem['category']> = [
      'Finance',
      'Approvals',
      'Reports',
      'Administration',
    ];
    for (const cat of categories) {
      for (const a of filteredActions) {
        if (a.category === cat && !seen.has(a.id)) {
          items.push({ section: cat, item: a });
        }
      }
    }
    return items;
  }, [filteredActions, recentActions]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= orderedList.length) {
      setActiveIndex(Math.max(0, orderedList.length - 1));
    }
  }, [orderedList.length, activeIndex]);

  const executeAction = (action: QuickActionItem) => {
    const updatedRecent = [action.id, ...recentIds.filter((id) => id !== action.id)].slice(0, 4);
    setRecentIds(updatedRecent);
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updatedRecent));
    } catch {
      // ignore storage quota errors
    }
    onClose();
    navigate(action.to);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) => (orderedList.length ? (idx + 1) % orderedList.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) =>
          orderedList.length ? (idx - 1 + orderedList.length) % orderedList.length : 0
        );
      } else if (e.key === 'Enter' && orderedList[activeIndex]) {
        e.preventDefault();
        executeAction(orderedList[activeIndex].item);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Group orderedList by section for visual display
  const groupedSections = useMemo(() => {
    const sections: Array<{ name: string; rows: Array<{ item: QuickActionItem; flatIdx: number }> }> = [];
    const map = new Map<string, Array<{ item: QuickActionItem; flatIdx: number }>>();
    orderedList.forEach((entry, idx) => {
      if (!map.has(entry.section)) {
        const rows: Array<{ item: QuickActionItem; flatIdx: number }> = [];
        map.set(entry.section, rows);
        sections.push({ name: entry.section, rows });
      }
      map.get(entry.section)!.push({ item: entry.item, flatIdx: idx });
    });
    return sections;
  }, [orderedList]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-slate-950/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Actions Command Palette"
        >
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            {/* Search bar */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <Search className="w-4 h-4 text-emerald-600 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Type a command or search actions (e.g. Add Expense, Profit & Loss, Roles)..."
                aria-label="Search quick actions"
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-1.5 py-0.5 rounded"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                aria-label="Close quick actions"
                onClick={onClose}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Action list */}
            <div className="max-h-[58vh] overflow-y-auto p-2 space-y-3">
              {groupedSections.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No permitted quick actions match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                groupedSections.map((section) => (
                  <div key={section.name}>
                    <div className="px-3 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {section.name === 'Recently Used' && <Clock className="w-3 h-3 text-emerald-500" />}
                      <span>{section.name}</span>
                    </div>
                    <div className="space-y-0.5">
                      {section.rows.map(({ item, flatIdx }) => {
                        const Icon = item.icon;
                        const isSelected = flatIdx === activeIndex;
                        return (
                          <button
                            key={`${section.name}-${item.id}`}
                            type="button"
                            onMouseEnter={() => setActiveIndex(flatIdx)}
                            onClick={() => executeAction(item)}
                            className={`group w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                              isSelected
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100 border border-emerald-200/70 dark:border-emerald-800/70'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate hover-slide-text">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>
                            <ArrowRight
                              className={`w-3.5 h-3.5 shrink-0 hover-icon-nudge ${
                                isSelected ? 'text-emerald-600 translate-x-0.5' : 'text-slate-300'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer hints */}
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                    ↑↓
                  </kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                    Enter
                  </kbd>
                  Run
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                    Esc
                  </kbd>
                  Close
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Command className="w-3 h-3" /> K
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
