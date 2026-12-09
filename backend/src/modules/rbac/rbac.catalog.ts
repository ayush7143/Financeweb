import {
  PermissionAction,
  PermissionScope,
  PermissionWorkspaceScope,
} from '../../models/Permission';
import { RoleWorkspaceScope } from '../../models/Role';

export interface PermissionDef {
  key: string;
  module: string;
  page: string;
  action: PermissionAction;
  scope: PermissionScope;
  workspaceScope: PermissionWorkspaceScope;
  description: string;
}

export const PLATFORM_ONLY_PERMISSION_KEYS = [
  'organizations:create',
  'organizations:delete',
  'subscriptions:read',
  'subscriptions:update',
  'subscriptions:manage',
];

export const PERSONAL_SAFE_PERMISSION_KEYS = [
  'dashboard:read',
  'dashboard:export',
  'expenses:create',
  'expenses:read',
  'expenses:update',
  'expenses:delete',
  'expenses:export',
  'income:create',
  'income:read',
  'income:update',
  'income:delete',
  'income:export',
  'budgets:create',
  'budgets:read',
  'budgets:update',
  'budgets:delete',
  'budgets:export',
  'budgets:manage',
  'reports:read',
  'reports:export',
  'settings:read',
  'settings:update',
];

const PERSONAL_SAFE_SET = new Set(PERSONAL_SAFE_PERMISSION_KEYS);
const PLATFORM_ONLY_SET = new Set(PLATFORM_ONLY_PERMISSION_KEYS);

function inferWorkspaceScope(key: string): PermissionWorkspaceScope {
  if (PLATFORM_ONLY_SET.has(key)) return 'platform';
  if (PERSONAL_SAFE_SET.has(key)) return 'all';
  return 'company';
}

const MODULES_STANDARD: Array<{
  module: string;
  page: string;
  actions: PermissionAction[];
  scope?: PermissionScope;
}> = [
  { module: 'organizations', page: 'Organizations', actions: ['create', 'read', 'update', 'delete', 'manage'], scope: 'global' },
  { module: 'users', page: 'User Management', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'roles', page: 'Roles & Permissions', actions: ['create', 'read', 'update', 'delete', 'manage'] },
  { module: 'dashboard', page: 'Dashboard', actions: ['read', 'export'] },
  { module: 'expenses', page: 'Expenses', actions: ['create', 'read', 'update', 'delete', 'approve', 'reject', 'export', 'manage'] },
  { module: 'vendors', page: 'Vendors', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'employees', page: 'Employees', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'payroll', page: 'Salary & Payroll', actions: ['create', 'read', 'update', 'delete', 'approve', 'reject', 'export', 'manage'] },
  { module: 'payments', page: 'Payments & Payouts', actions: ['create', 'read', 'update', 'delete', 'approve', 'reject', 'export', 'manage'] },
  { module: 'invoices', page: 'Invoices', actions: ['create', 'read', 'update', 'delete', 'approve', 'reject', 'export', 'manage'] },
  { module: 'income', page: 'Income', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'tax', page: 'GST & Tax', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'accounting', page: 'Accounting & Ledger', actions: ['create', 'read', 'export', 'manage'] },
  { module: 'automation', page: 'Financial Automation', actions: ['create', 'read', 'update', 'delete', 'manage'] },
  { module: 'budgets', page: 'Budgets', actions: ['create', 'read', 'update', 'delete', 'export', 'manage'] },
  { module: 'reports', page: 'Financial Reports', actions: ['read', 'export'] },
  { module: 'approvals', page: 'Approvals', actions: ['read', 'approve', 'reject', 'manage'] },
  { module: 'audit', page: 'Audit Logs', actions: ['read', 'export'] },
  { module: 'settings', page: 'Settings', actions: ['read', 'update', 'manage'] },
  { module: 'subscriptions', page: 'Subscriptions', actions: ['read', 'update', 'manage'], scope: 'global' },
];

export const PERMISSION_CATALOG: PermissionDef[] = [
  ...MODULES_STANDARD.flatMap((m) =>
    m.actions.map((action) => {
      const key = `${m.module}:${action}`;
      return {
        key,
        module: m.module,
        page: m.page,
        action,
        scope: m.scope || 'organization',
        workspaceScope: inferWorkspaceScope(key),
        description: `${action.toUpperCase()} access on ${m.page}`,
      };
    })
  ),
  // Sensitive sub-resource / field-level permissions
  {
    key: 'vendors:read_bank',
    module: 'vendors',
    page: 'Vendors',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View unmasked vendor bank account details',
  },
  {
    key: 'employees:read_bank',
    module: 'employees',
    page: 'Employees',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View unmasked employee bank & salary structure details',
  },
  // Granular Audit & Security History permissions (Super Admin only by default)
  {
    key: 'audit.login.read',
    module: 'audit',
    page: 'Login History',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View login history, OAuth events, and session activity logs',
  },
  {
    key: 'audit.activity.read',
    module: 'audit',
    page: 'User Activity History',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View user activity and sensitive financial record view logs',
  },
  {
    key: 'audit.roles.read',
    module: 'audit',
    page: 'Role Assignment History',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View role assignment, creation, and revocation history',
  },
  {
    key: 'audit.permissions.read',
    module: 'audit',
    page: 'Permission Change History',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View permission matrix grants, revocations, and comparisons',
  },
  {
    key: 'audit.security.read',
    module: 'audit',
    page: 'Security Audit Logs',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View security and immutable compliance audit trails',
  },
  {
    key: 'audit.export',
    module: 'audit',
    page: 'Audit Export',
    action: 'export',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'Export audit, login, and role history logs',
  },
  // Granular Password & Session Management permissions (Super Admin only by default)
  {
    key: 'users.password.reset',
    module: 'users',
    page: 'Password Management',
    action: 'manage',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'Initiate password resets or generate expiring temporary passwords for users',
  },
  {
    key: 'users.password.force_reset',
    module: 'users',
    page: 'Password Management',
    action: 'manage',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'Require users to change their password on next login',
  },
  {
    key: 'users.sessions.revoke',
    module: 'users',
    page: 'Session Management',
    action: 'manage',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'Revoke active sessions for organization users',
  },
  {
    key: 'users.password.history',
    module: 'users',
    page: 'Password History',
    action: 'read',
    scope: 'organization',
    workspaceScope: 'company',
    description: 'View user password reset history and change timestamps',
  },
];

export const AUDIT_ONLY_SUPERADMIN_KEYS = [
  'audit:read',
  'audit:export',
  'audit.login.read',
  'audit.activity.read',
  'audit.roles.read',
  'audit.permissions.read',
  'audit.security.read',
  'audit.export',
];

export const PASSWORD_ONLY_SUPERADMIN_KEYS = [
  'users.password.reset',
  'users.password.force_reset',
  'users.sessions.revoke',
  'users.password.history',
];

export const SUPERADMIN_DELEGATED_ONLY_KEYS = [
  ...AUDIT_ONLY_SUPERADMIN_KEYS,
  ...PASSWORD_ONLY_SUPERADMIN_KEYS,
];

export const ALL_PERMISSION_KEYS = PERMISSION_CATALOG.map((p) => p.key);

export interface DefaultRoleDef {
  name: string;
  slug: string;
  workspaceScope: RoleWorkspaceScope;
  description: string;
  permissions: string[];
}

export const DEFAULT_ROLES: DefaultRoleDef[] = [
  {
    name: 'Super Admin',
    slug: 'super_admin',
    workspaceScope: 'platform',
    description: 'Platform Super Admin with full multi-tenant platform, billing, organization, and administration authority.',
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    name: 'Company Super Admin',
    slug: 'company_super_admin',
    workspaceScope: 'company',
    description: 'Full company-level administration, ERP operations, RBAC, and company audit access within assigned company only.',
    permissions: ALL_PERMISSION_KEYS.filter((k) => !PLATFORM_ONLY_SET.has(k)),
  },
  {
    name: 'Individual Owner',
    slug: 'individual_owner',
    workspaceScope: 'personal',
    description: 'Personal workspace owner with access strictly to personal income, expenses, budgets, and reports.',
    permissions: PERSONAL_SAFE_PERMISSION_KEYS,
  },
  {
    name: 'Admin',
    slug: 'admin',
    workspaceScope: 'company',
    description: 'Organization administrator with control over assigned organization (audit history requires Super Admin delegation).',
    permissions: ALL_PERMISSION_KEYS.filter(
      (k) =>
        ![
          'organizations:create',
          'organizations:delete',
          'subscriptions:manage',
          'subscriptions:update',
          ...SUPERADMIN_DELEGATED_ONLY_KEYS,
        ].includes(k)
    ),
  },
  {
    name: 'Finance Manager',
    slug: 'finance_manager',
    workspaceScope: 'company',
    description: 'Manages financial operations, approvals, vendor payments, budgets, and reports.',
    permissions: [
      'dashboard:read', 'dashboard:export',
      'expenses:create', 'expenses:read', 'expenses:update', 'expenses:approve', 'expenses:reject', 'expenses:export', 'expenses:manage',
      'vendors:create', 'vendors:read', 'vendors:update', 'vendors:export', 'vendors:read_bank',
      'employees:read',
      'payroll:read', 'payroll:approve', 'payroll:reject', 'payroll:export',
      'payments:create', 'payments:read', 'payments:update', 'payments:approve', 'payments:reject', 'payments:export', 'payments:manage',
      'invoices:create', 'invoices:read', 'invoices:update', 'invoices:approve', 'invoices:reject', 'invoices:export', 'invoices:manage',
      'income:create', 'income:read', 'income:update', 'income:export',
      'tax:read', 'tax:export', 'tax:manage',
      'accounting:create', 'accounting:read', 'accounting:export', 'accounting:manage',
      'automation:create', 'automation:read', 'automation:update', 'automation:delete', 'automation:manage',
      'budgets:create', 'budgets:read', 'budgets:update', 'budgets:delete', 'budgets:export', 'budgets:manage',
      'reports:read', 'reports:export',
      'approvals:read', 'approvals:approve', 'approvals:reject',
      'settings:read',
    ],
  },
  {
    name: 'Accountant',
    slug: 'accountant',
    workspaceScope: 'company',
    description: 'Records financial transactions, GST/TDS tax filings, invoices, and reconciliations.',
    permissions: [
      'dashboard:read',
      'expenses:create', 'expenses:read', 'expenses:update', 'expenses:export',
      'vendors:create', 'vendors:read', 'vendors:update', 'vendors:export',
      'invoices:create', 'invoices:read', 'invoices:update', 'invoices:export',
      'payments:create', 'payments:read', 'payments:update', 'payments:export',
      'income:create', 'income:read', 'income:update', 'income:export',
      'tax:create', 'tax:read', 'tax:update', 'tax:export', 'tax:manage',
      'accounting:create', 'accounting:read', 'accounting:export',
      'budgets:read',
      'reports:read', 'reports:export',
      'approvals:read',
    ],
  },
  {
    name: 'HR / Payroll Manager',
    slug: 'hr_payroll_manager',
    workspaceScope: 'company',
    description: 'Manages employees, salary structures, payroll runs, and payroll reports.',
    permissions: [
      'dashboard:read',
      'employees:create', 'employees:read', 'employees:update', 'employees:delete', 'employees:export', 'employees:manage', 'employees:read_bank',
      'payroll:create', 'payroll:read', 'payroll:update', 'payroll:export', 'payroll:manage',
      'expenses:read',
      'payments:read',
      'reports:read', 'reports:export',
      'approvals:read',
    ],
  },
  {
    name: 'Employee',
    slug: 'employee',
    workspaceScope: 'company',
    description: 'Submits personal expense reimbursement requests and views own records.',
    permissions: [
      'dashboard:read',
      'expenses:create', 'expenses:read', 'expenses:update',
      'approvals:read',
      'payroll:read',
    ],
  },
  {
    name: 'Viewer / Auditor',
    slug: 'viewer_auditor',
    workspaceScope: 'company',
    description: 'Read-only access to permitted financial records and reports (audit logs require explicit delegation).',
    permissions: [
      'dashboard:read',
      'expenses:read',
      'vendors:read',
      'employees:read',
      'payroll:read',
      'payments:read',
      'invoices:read',
      'income:read',
      'tax:read',
      'accounting:read',
      'budgets:read',
      'reports:read',
      'approvals:read',
    ],
  },
];
