import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard,
  Receipt,
  Building2,
  Users,
  Wallet,
  CreditCard,
  FileText,
  BarChart3,
  CheckSquare,
  ShieldAlert,
  Settings,
  Bell,
  Search,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  PiggyBank,
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Command,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { notificationService } from '../../api/services';
import { formatDate } from '../../utils/format';
import { dropdownVariants, EASE_OUT } from '../motion/MotionPrimitives';
import { PageTransitionSkeleton } from '../ui/Loaders';
import { QuickActionsPalette } from './QuickActionsPalette';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { AuthSessionData } from '../../types';

interface NavChild {
  to: string;
  label: string;
  permission?: string | string[];
  workspace?: 'company' | 'personal';
}

interface NavGroup {
  id: string;
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string | string[];
  workspace?: 'company' | 'personal';
  children?: NavChild[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    to: '/',
    icon: LayoutDashboard,
    permission: 'dashboard:read',
  },
  {
    id: 'finance',
    label: 'Finance & Budgets',
    to: '/budgets',
    icon: PiggyBank,
    permission: ['budgets:read', 'income:read'],
    children: [
      { to: '/budgets', label: 'Budgets & Income', permission: ['budgets:read', 'income:read'] },
      { to: '/accounting?tab=journals', label: 'Transactions & Journals', permission: 'accounting:read' },
    ],
  },
  {
    id: 'expenses',
    label: 'Expenses',
    to: '/expenses',
    icon: Receipt,
    permission: 'expenses:read',
    children: [
      { to: '/expenses', label: 'All Expenses', permission: 'expenses:read' },
      { to: '/expenses?type=vendor', label: 'Vendor Expenses', permission: 'expenses:read', workspace: 'company' },
      { to: '/expenses?type=employee', label: 'Employee Expenses', permission: 'expenses:read', workspace: 'company' },
      { to: '/expenses?type=salary', label: 'Salary Expenses', permission: 'expenses:read', workspace: 'company' },
      { to: '/expenses?action=new', label: 'Submit Expense', permission: 'expenses:create' },
    ],
  },
  {
    id: 'vendors',
    label: 'Vendors',
    to: '/vendors',
    icon: Building2,
    permission: 'vendors:read',
    workspace: 'company',
    children: [
      { to: '/vendors', label: 'All Vendors', permission: 'vendors:read' },
      { to: '/vendors?action=new', label: 'Add Vendor', permission: 'vendors:create' },
    ],
  },
  {
    id: 'employees',
    label: 'Employees',
    to: '/employees',
    icon: Users,
    permission: 'employees:read',
    workspace: 'company',
    children: [
      { to: '/employees', label: 'All Employees', permission: 'employees:read' },
      { to: '/employees?action=new', label: 'Add Employee', permission: 'employees:create' },
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll',
    to: '/payroll',
    icon: Wallet,
    permission: 'payroll:read',
    workspace: 'company',
  },
  {
    id: 'invoices',
    label: 'Invoices',
    to: '/invoices',
    icon: FileText,
    permission: 'invoices:read',
    workspace: 'company',
    children: [
      { to: '/invoices', label: 'All Invoices', permission: 'invoices:read' },
      { to: '/invoices?action=new', label: 'Create Invoice', permission: 'invoices:create' },
    ],
  },
  {
    id: 'payments',
    label: 'Payments',
    to: '/payments',
    icon: CreditCard,
    permission: 'payments:read',
    workspace: 'company',
    children: [
      { to: '/payments', label: 'All Payments', permission: 'payments:read' },
      { to: '/payments?action=new', label: 'Record Payment', permission: 'payments:create' },
    ],
  },
  {
    id: 'accounting',
    label: 'Accounting',
    to: '/accounting',
    icon: BookOpen,
    permission: 'accounting:read',
    workspace: 'company',
    children: [
      { to: '/accounting?tab=accounts', label: 'Chart of Accounts', permission: 'accounting:read' },
      { to: '/accounting?tab=journals', label: 'Journal Entries', permission: 'accounting:read' },
      { to: '/accounting?tab=ledger', label: 'General Ledger', permission: 'accounting:read' },
      { to: '/accounting?tab=trial-balance', label: 'Trial Balance', permission: 'accounting:read' },
      { to: '/accounting?tab=balance-sheet', label: 'Balance Sheet', permission: 'accounting:read' },
      { to: '/accounting?tab=automation', label: 'Recurring Automation', permission: 'accounting:read' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    to: '/reports',
    icon: BarChart3,
    permission: 'reports:read',
    children: [
      { to: '/reports?report=profit-loss', label: 'Profit & Loss', permission: 'reports:read' },
      { to: '/reports?report=expense-summary', label: 'Expense Summary', permission: 'reports:read' },
      { to: '/reports?report=gst-summary', label: 'GST & Tax Report', permission: 'reports:read', workspace: 'company' },
      { to: '/reports?report=salary-payroll', label: 'Payroll Report', permission: 'reports:read', workspace: 'company' },
      { to: '/reports?report=budget-vs-actual', label: 'Budget vs Actual', permission: 'reports:read' },
    ],
  },
  {
    id: 'approvals',
    label: 'Approvals',
    to: '/approvals',
    icon: CheckSquare,
    permission: 'approvals:read',
    workspace: 'company',
  },
  {
    id: 'administration',
    label: 'Administration',
    to: '/users',
    icon: ShieldAlert,
    workspace: 'company',
    permission: [
      'users:read',
      'roles:read',
      'organizations:read',
      'audit.security.read',
      'audit.login.read',
      'audit.activity.read',
      'audit.roles.read',
      'audit.permissions.read',
      'audit:read',
    ],
    children: [
      { to: '/users', label: 'User Management', permission: 'users:read' },
      { to: '/roles?tab=matrix', label: 'Roles & Permissions', permission: 'roles:read' },
      { to: '/roles?tab=assignments', label: 'Role Assignments', permission: 'roles:manage' },
      {
        to: '/roles?tab=history',
        label: 'Role & Perm History',
        permission: ['audit.roles.read', 'audit.permissions.read'],
      },
      { to: '/organizations', label: 'Organizations', permission: 'organizations:read' },
      {
        to: '/audit-logs?tab=logs',
        label: 'Security Audit Logs',
        permission: ['audit.security.read', 'audit:read'],
      },
      {
        to: '/audit-logs?tab=login-history',
        label: 'Login History',
        permission: 'audit.login.read',
      },
      {
        to: '/audit-logs?tab=user-activity',
        label: 'User Activity',
        permission: ['audit.activity.read', 'audit.security.read'],
      },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    to: '/settings',
    icon: Settings,
  },
];

const ROUTE_PERMISSION_MAP: Array<{
  prefix: string;
  workspace?: 'company' | 'personal';
  permission?: string | string[];
}> = [
  { prefix: '/vendors', workspace: 'company', permission: 'vendors:read' },
  { prefix: '/employees', workspace: 'company', permission: 'employees:read' },
  { prefix: '/payroll', workspace: 'company', permission: 'payroll:read' },
  { prefix: '/invoices', workspace: 'company', permission: 'invoices:read' },
  { prefix: '/payments', workspace: 'company', permission: 'payments:read' },
  { prefix: '/accounting', workspace: 'company', permission: 'accounting:read' },
  { prefix: '/approvals', workspace: 'company', permission: 'approvals:read' },
  { prefix: '/users', workspace: 'company', permission: 'users:read' },
  { prefix: '/roles', workspace: 'company', permission: 'roles:read' },
  { prefix: '/organizations', workspace: 'company', permission: 'organizations:read' },
  {
    prefix: '/audit-logs',
    workspace: 'company',
    permission: ['audit.security.read', 'audit.login.read', 'audit.activity.read', 'audit:read'],
  },
  { prefix: '/budgets', permission: ['budgets:read', 'income:read'] },
  { prefix: '/expenses', permission: 'expenses:read' },
  { prefix: '/reports', permission: 'reports:read' },
];

const EXPANDED_STORAGE_KEY = 'fincore.sidebar.expanded';
const COLLAPSED_STORAGE_KEY = 'fincore.sidebar.collapsed';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/budgets': 'Budgets & Income',
  '/expenses': 'Expenses',
  '/vendors': 'Vendors',
  '/employees': 'Employees',
  '/payroll': 'Payroll',
  '/invoices': 'Invoices',
  '/payments': 'Payments',
  '/accounting': 'Accounting',
  '/reports': 'Reports',
  '/approvals': 'Approvals',
  '/users': 'User Management',
  '/roles': 'Roles & Permissions',
  '/organizations': 'Organizations',
  '/audit-logs': 'Audit & Security History',
  '/settings': 'Profile & Settings',
};

export const AppShell: React.FC = () => {
  const {
    user,
    organizations,
    activeOrganizationId,
    activeOrganization,
    activeWorkspaceType,
    access,
    switchOrganization,
    logout,
    hasPermission,
  } = useAuth();
  const currentWorkspaceType =
    activeWorkspaceType || activeOrganization?.workspaceType || 'company';
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [collapsedTooltip, setCollapsedTooltip] = useState<{ label: string; top: number } | null>(
    null
  );
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [showQuickPalette, setShowQuickPalette] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ _id: string; title: string; message: string; isRead: boolean; createdAt: string; link?: string }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(EXPANDED_STORAGE_KEY);
      return saved ? JSON.parse(saved) : { expenses: true, administration: true };
    } catch {
      return { expenses: true, administration: true };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(expandedGroups));
    } catch {
      // ignore storage errors
    }
  }, [expandedGroups]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore
    }
    if (!collapsed) setCollapsedTooltip(null);
  }, [collapsed]);

  // Mobile drawer: lock background scroll and handle Escape key
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onEsc);
    };
  }, [mobileOpen]);

  // Ctrl/Cmd + K global shortcut for Quick Actions Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable) &&
          target.getAttribute('aria-label') !== 'Global search';
        const openDialog = document.querySelector('[role="dialog"]');
        if (isEditable || (openDialog && !showQuickPalette)) {
          return;
        }
        e.preventDefault();
        setShowNotifs(false);
        setShowProfile(false);
        setShowQuickPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQuickPalette]);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((g) => {
      if (g.workspace && g.workspace !== currentWorkspaceType) return null;
      if (g.permission && !hasPermission(g.permission)) return null;
      if (!g.children) return g;
      const permittedChildren = g.children.filter(
        (c) =>
          (!c.workspace || c.workspace === currentWorkspaceType) &&
          (!c.permission || hasPermission(c.permission))
      );
      if (permittedChildren.length === 0) return null;
      return { ...g, children: permittedChildren };
    }).filter((g): g is NavGroup => g !== null);
  }, [hasPermission, currentWorkspaceType]);

  const isChildActive = (to: string) => {
    const [path, query] = to.split('?');
    if (location.pathname !== path) return false;
    if (!query) {
      return !location.search;
    }
    const targetParams = new URLSearchParams(query);
    const currentParams = new URLSearchParams(location.search);
    for (const [k, v] of targetParams.entries()) {
      if (currentParams.get(k) !== v) return false;
    }
    return true;
  };

  const isGroupActive = (g: NavGroup) => {
    if (g.children?.length) {
      return g.children.some((c) => {
        const [cPath] = c.to.split('?');
        return location.pathname === cPath || location.pathname.startsWith(`${cPath}/`);
      });
    }
    return g.to === '/' ? location.pathname === '/' : location.pathname.startsWith(g.to);
  };

  // Auto-expand parent group matching active route
  useEffect(() => {
    for (const g of visibleGroups) {
      if (g.children?.length) {
        const matches =
          g.children.some((c) => {
            const [cPath] = c.to.split('?');
            return location.pathname === cPath && isChildActive(c.to);
          }) || g.children.some((c) => location.pathname === c.to.split('?')[0]);

        if (matches) {
          setExpandedGroups((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: true }));
        }
      }
    }
  }, [location.pathname, location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  const breadcrumbs = useMemo(() => {
    const crumbs: string[] = [];
    const activeGroup = visibleGroups.find((g) => isGroupActive(g));
    if (activeGroup) crumbs.push(activeGroup.label);
    const baseTitle = ROUTE_TITLES[location.pathname];
    if (baseTitle && !crumbs.includes(baseTitle)) {
      crumbs.push(baseTitle);
    }
    const params = new URLSearchParams(location.search);
    const subParam = params.get('tab') || params.get('type') || params.get('report');
    if (subParam) {
      crumbs.push(subParam.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()));
    }
    return crumbs.length > 0 ? crumbs : ['Workspace'];
  }, [location.pathname, location.search, visibleGroups]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadNotifications = async () => {
    try {
      const resp = await notificationService.list();
      setNotifications(resp.data.data.notifications || []);
      setUnreadCount(resp.data.data.unreadCount || 0);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [activeOrganizationId]);

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/expenses?search=${encodeURIComponent(globalSearch.trim())}`);
  };

  const handleMarkAllRead = async () => {
    await notificationService.markAllRead();
    loadNotifications();
  };

  const handleWorkspaceSwitch = async (orgId: string) => {
    try {
      const updated = (await switchOrganization(orgId)) as AuthSessionData | undefined;
      setGlobalSearch('');
      setShowNotifs(false);
      setShowProfile(false);
      setShowQuickPalette(false);

      const nextWsType =
        updated?.activeWorkspaceType ||
        updated?.organizations.find((o) => o.organization._id === updated.activeOrganizationId)
          ?.organization.workspaceType ||
        'company';
      const nextPerms = new Set(updated?.access?.permissions || []);
      const isNextSuper = Boolean(updated?.access?.isSuperAdmin || user?.isSuperAdmin);

      const matchedRule = ROUTE_PERMISSION_MAP.find((r) =>
        location.pathname.startsWith(r.prefix)
      );
      const isIncompatible =
        matchedRule &&
        ((matchedRule.workspace && matchedRule.workspace !== nextWsType) ||
          (!isNextSuper &&
            matchedRule.permission &&
            !(Array.isArray(matchedRule.permission)
              ? matchedRule.permission.some((p) => nextPerms.has(p))
              : nextPerms.has(matchedRule.permission))));

      if (isIncompatible) {
        navigate('/', { replace: true });
      }
      const switchedName =
        updated?.organizations.find((o) => o.organization._id === updated.activeOrganizationId)
          ?.organization.name || 'workspace';
      showToast(`Switched to ${switchedName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to switch workspace', 'error');
      throw err;
    }
  };

  const toggleGroup = (group: NavGroup, isMobileDrawer: boolean) => {
    if (collapsed && !isMobileDrawer) {
      navigate(group.children?.[0]?.to || group.to);
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }));
  };

  const showRailTooltip = (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>, label: string, isMobileDrawer: boolean) => {
    if (!collapsed || isMobileDrawer) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setCollapsedTooltip({ label, top: rect.top + rect.height / 2 });
  };

  const roleLabel = access?.isSuperAdmin
    ? 'Super Admin'
    : access?.roleNames.join(', ') || 'Member';

  const SidebarNavContent = (isMobileDrawer: boolean) => {
    const showFullBrand = !collapsed || isMobileDrawer;
    return (
      <>
        {/* Sidebar Brand Header with Responsive Logo */}
        <div
          className={`h-16 flex items-center border-b border-slate-200/80 dark:border-slate-800 shrink-0 ${
            showFullBrand ? 'px-4 justify-between' : 'px-2 justify-center'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              navigate('/');
              if (isMobileDrawer) setMobileOpen(false);
            }}
            aria-label="FinCore ERP Home"
            className={`flex items-center gap-2.5 min-w-0 focus:outline-none ${
              showFullBrand ? '' : 'justify-center'
            }`}
          >
            <motion.div
              layout
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0"
            >
              FC
            </motion.div>
            <AnimatePresence initial={false}>
              {showFullBrand && (
                <motion.div
                  initial={reduced ? false : { opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  className="text-left truncate overflow-hidden"
                >
                  <p className="font-bold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                    FinCore ERP
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    Enterprise Finance
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </button>

          {isMobileDrawer && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {visibleGroups.map((group) => {
            const Icon = group.icon;
            const activeParent = isGroupActive(group);
            const hasChildren = Boolean(group.children && group.children.length > 0);
            const isOpen = Boolean(expandedGroups[group.id]);

            if (!hasChildren) {
              return (
                <NavLink
                  key={group.id}
                  to={group.to}
                  end={group.to === '/'}
                  title={!showFullBrand ? group.label : undefined}
                  aria-label={group.label}
                  onMouseEnter={(e) => showRailTooltip(e, group.label, isMobileDrawer)}
                  onMouseLeave={() => setCollapsedTooltip(null)}
                  onFocus={(e) => showRailTooltip(e, group.label, isMobileDrawer)}
                  onBlur={() => setCollapsedTooltip(null)}
                  onClick={() => setMobileOpen(false)}
                  className={`relative group flex items-center ${
                    showFullBrand ? 'gap-3 px-3' : 'justify-center px-0'
                  } py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    activeParent
                      ? 'text-emerald-800 dark:text-emerald-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {activeParent && (
                    <motion.span
                      layoutId={isMobileDrawer ? 'mobile-nav-pill' : 'sidebar-nav-pill'}
                      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white dark:bg-emerald-950/70 border border-slate-200/90 dark:border-emerald-800/60 shadow-xs"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                      activeParent ? 'text-emerald-600 dark:text-emerald-400' : ''
                    }`}
                  />
                  {showFullBrand && <span className="relative z-10 truncate hover-nav-label">{group.label}</span>}
                </NavLink>
              );
            }

            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={group.label}
                  title={!showFullBrand ? group.label : undefined}
                  onMouseEnter={(e) => showRailTooltip(e, group.label, isMobileDrawer)}
                  onMouseLeave={() => setCollapsedTooltip(null)}
                  onFocus={(e) => showRailTooltip(e, group.label, isMobileDrawer)}
                  onBlur={() => setCollapsedTooltip(null)}
                  onClick={() => toggleGroup(group, isMobileDrawer)}
                  className={`w-full relative group flex items-center ${
                    showFullBrand ? 'justify-between px-3 gap-2' : 'justify-center px-0'
                  } py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    activeParent
                      ? 'bg-white dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-slate-200/90 dark:border-emerald-800/60 shadow-xs font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white border border-transparent'
                  }`}
                >
                  <span className={`flex items-center min-w-0 ${showFullBrand ? 'gap-3' : 'justify-center'}`}>
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                        activeParent ? 'text-emerald-600 dark:text-emerald-400' : ''
                      }`}
                    />
                    {showFullBrand && <span className="truncate hover-nav-label">{group.label}</span>}
                  </span>
                  {showFullBrand && (
                    <motion.span
                      animate={{ rotate: isOpen ? 90 : 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                      className="text-slate-400 shrink-0"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </motion.span>
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && showFullBrand && (
                    <motion.div
                      initial={reduced ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={reduced ? undefined : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                      className="overflow-hidden pl-3.5 ml-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5 py-0.5"
                    >
                      {group.children!.map((child) => {
                        const activeChild = isChildActive(child.to);
                        return (
                          <NavLink
                            key={child.to}
                            to={child.to}
                            onClick={() => setMobileOpen(false)}
                            className={`group block px-3 py-1.5 rounded-lg text-xs font-medium transition-colors truncate ${
                              activeChild
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <span className="hover-nav-label truncate max-w-full">{child.label}</span>
                          </NavLink>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        {/* Bottom Identity Pill */}
        {showFullBrand && (
          <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 shrink-0">
            <div className="px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user?.name}
              </p>
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                {roleLabel}
              </p>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileOpen(false);
            }}
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] lg:hidden flex"
          >
            <motion.aside
              initial={reduced ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="w-64 h-full bg-slate-50 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col"
            >
              {SidebarNavContent(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Collapsible Light Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 72 : 256 }}
        transition={reduced ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
        className="hidden lg:flex sticky top-0 h-screen shrink-0 bg-slate-50/95 dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex-col overflow-hidden"
      >
        {SidebarNavContent(false)}
      </motion.aside>

      {/* Floating Tooltip for Collapsed Desktop Sidebar Icons */}
      <AnimatePresence>
        {collapsed && collapsedTooltip && (
          <motion.div
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            style={{ top: collapsedTooltip.top }}
            className="hidden lg:block fixed left-[78px] -translate-y-1/2 z-50 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium shadow-lg pointer-events-none whitespace-nowrap"
          >
            {collapsedTooltip.label}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Modern Light Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Sidebar Collapse / Expand Toggle */}
            <button
              type="button"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            {/* Breadcrumb Navigation */}
            <nav aria-label="Breadcrumb" className="hidden xl:flex items-center gap-1.5 text-xs min-w-0 pr-2">
              <span className="font-semibold text-slate-500 dark:text-slate-400">FinCore</span>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                  <span
                    className={`truncate max-w-[160px] ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-800 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>

            <WorkspaceSwitcher
              organizations={organizations}
              activeOrganizationId={activeOrganizationId}
              activeWorkspaceType={currentWorkspaceType}
              isSuperAdmin={user?.isSuperAdmin}
              onSwitch={handleWorkspaceSwitch}
            />

            <form onSubmit={handleGlobalSearchSubmit} className="hidden md:flex relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search expenses, invoices, vendors..."
                aria-label="Global search"
                className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 border border-slate-200/80 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 rounded-xl focus:outline-none transition-all"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Searchable Command Quick Actions Trigger */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              aria-label="Open Quick Actions (Ctrl+K)"
              onClick={() => {
                setShowNotifs(false);
                setShowProfile(false);
                setShowQuickPalette(true);
              }}
              className="btn-wave btn-wave-primary group inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden sm:inline hover-slide-text">Quick Actions</span>
              <kbd className="hidden md:inline-flex items-center gap-0.5 ml-1 px-1.5 py-0.5 rounded bg-emerald-700/80 text-emerald-100 text-[10px] font-mono">
                <Command className="w-2.5 h-2.5" />K
              </kbd>
            </motion.button>

            {/* Theme toggle */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </motion.button>

            {/* Notifications */}
            <div className="relative">
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  setShowNotifs((s) => !s);
                  setShowProfile(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </motion.button>
              <AnimatePresence>
                {showNotifs && (
                  <motion.div
                    variants={dropdownVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 z-50 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">Notifications</span>
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs text-emerald-600 hover-underline-ltr"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">No notifications</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n._id}
                            onClick={async () => {
                              await notificationService.markRead(n._id);
                              setShowNotifs(false);
                              loadNotifications();
                              if (n.link) navigate(n.link);
                            }}
                            className={`p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                              !n.isRead ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                            }`}
                          >
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {n.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {n.message}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {formatDate(n.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfile((s) => !s);
                  setShowNotifs(false);
                }}
                className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                    {user?.name}
                  </p>
                  <p className="text-[10px] text-slate-500 leading-tight">{roleLabel}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              <AnimatePresence>
                {showProfile && (
                  <motion.div
                    variants={dropdownVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 text-xs font-medium"
                  >
                    <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{user?.email}</p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">{roleLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfile(false);
                        navigate('/settings');
                      }}
                      className="group w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors"
                    >
                      <Settings className="w-4 h-4 shrink-0" />
                      <span className="hover-slide-text">Profile &amp; Security</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await logout();
                        navigate('/login');
                      }}
                      className="group w-full text-left px-4 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 transition-colors"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span className="hover-slide-text">Sign Out</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <div key={activeOrganizationId || currentWorkspaceType}>
            <Suspense fallback={<PageTransitionSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {/* Global Searchable Quick Actions Command Palette */}
      <QuickActionsPalette open={showQuickPalette} onClose={() => setShowQuickPalette(false)} />
    </div>
  );
};
