import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Receipt } from 'lucide-react';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorStateBanner } from '../components/ui/ErrorPages';
import { SubmitButton, ActionButton } from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import { AnimatedTabs, HoverSlideLink } from '../components/motion/MotionPrimitives';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { WorkspaceOnboardingPage } from '../pages/WorkspaceOnboardingPage';
import { AuthLayoutShell } from '../components/auth/AuthSplitLayout';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { extractErrorMessage } from '../api/client';
import { AxiosError } from 'axios';
import { AppShell } from '../components/layout/AppShell';
import { QuickActionsPalette } from '../components/layout/QuickActionsPalette';
import { ForcedPasswordChangeScreen } from '../components/auth/ForcedPasswordChangeScreen';
import { BulkExcelUploadPanel } from '../components/ui/BulkExcelUploadPanel';
import {
  IncomeVsExpensesTooltip,
  CategoryBreakdownTooltip,
  ProfitTrendTooltip,
  BudgetActualTooltip,
  PaymentStatusTooltip,
  formatCompactCurrency,
} from '../components/charts/ChartTooltip';
import {
  InteractiveDoughnutChart,
  computeOuterTooltipPlacement,
} from '../components/charts/InteractiveDoughnutChart';
import { ReportsPage } from '../pages/ReportsPage';
import { PublicLayout } from '../components/public/PublicLayout';
import { HomePage } from '../pages/public/HomePage';
import { FeaturesPage } from '../pages/public/FeaturesPage';
import { PricingPage } from '../pages/public/PricingPage';
import { AboutPage } from '../pages/public/AboutPage';
import { ContactPage } from '../pages/public/ContactPage';
import { PrivacyPolicyPage, TermsOfServicePage } from '../pages/public/LegalPages';
import { OrganizationsPage } from '../pages/OrganizationsPage';
import { DashboardPage } from '../pages/DashboardPage';
import { SettingsPage } from '../pages/SettingsPage';
import { AccountingPage } from '../pages/AccountingPage';
import { formatCurrency } from '../utils/format';
import {
  clearRememberedAccounts,
  getRememberedAccounts,
  isRememberedAccountsEnabled,
  saveRememberedAccount,
  setRememberedAccountsEnabled,
} from '../utils/rememberedAccounts';

const mockChangePassword = vi.fn().mockResolvedValue({ data: { data: { message: 'ok' } } });
const mockRefreshProfile = vi.fn().mockResolvedValue(undefined);
const mockShowToast = vi.fn();
const mockSwitchOrganization = vi.fn();
const mockLogout = vi.fn();
const mockLogin = vi.fn();
const mockRegister = vi.fn().mockResolvedValue(undefined);
const mockCompleteWorkspaceOnboarding = vi.fn().mockResolvedValue(undefined);
let mockActiveWorkspaceType: 'company' | 'personal' = 'company';
let mockIsSuperAdmin = false;
let mockProfileImageUrl: string | undefined = undefined;
let mockOrgLogoUrl: string | undefined = undefined;
const mockUploadProfilePhoto = vi.fn().mockResolvedValue({ data: { data: {} } });
const mockRemoveProfilePhoto = vi.fn().mockResolvedValue({ data: { data: {} } });
const mockUploadOrgLogo = vi.fn().mockResolvedValue({ data: { data: {} } });
const mockRemoveOrgLogo = vi.fn().mockResolvedValue({ data: { data: {} } });
let mockAuthOrgs: Array<{
  organization: {
    _id: string;
    name: string;
    slug: string;
    workspaceType: 'company' | 'personal';
    status: 'active' | 'suspended';
    defaultCurrency: string;
    logoUrl?: string;
  };
  roles: Array<{ _id: string; name: string; slug: string }>;
  isDefault: boolean;
}> = [];
const mockGetCurrentSub = vi.fn().mockResolvedValue({
  data: {
    data: {
      subscription: {
        planId: 'plan-1',
        planCode: 'individual_standard',
        planName: 'Individual Standard',
        planWorkspaceType: 'individual',
        orgWorkspaceType: 'personal',
        rawStatus: 'active',
        effectiveStatus: 'active',
        renewalStatus: 'active',
        isExpired: false,
        isExpiringSoon: false,
        isWriteBlocked: false,
        expiresAt: null,
        lastRenewedAt: null,
        daysRemaining: null,
        licenseKey: 'LIC-SET-1',
        planDefaults: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
        overrides: { maxUsers: null, maxEmployees: null, maxMonthlyTransactions: null, storageQuotaMb: null },
        effectiveLimits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
        enabledModules: [],
        features: [],
        rbacFeatures: { customRoles: false, auditLogs: false, multiStageApprovals: false, advancedReporting: false },
      },
      usage: { activeUsers: 1, totalMembers: 1, employees: 0, monthlyTransactions: 4 },
    },
  },
});
const mockOrgDirectory = vi.fn().mockResolvedValue({
  data: {
    data: [
      {
        _id: 'org-alpha',
        name: 'Alpha Fintech Corp',
        slug: 'alpha-fintech-11',
        workspaceType: 'company',
        status: 'active',
        defaultCurrency: 'INR',
        primaryContact: { name: 'Alpha Admin', email: 'alpha@fincore.dev' },
        memberCount: 4,
        totalMembers: 4,
        subscription: {
          planId: 'plan-ent',
          planCode: 'enterprise',
          planName: 'Business Enterprise',
          planWorkspaceType: 'business',
          orgWorkspaceType: 'company',
          rawStatus: 'active',
          effectiveStatus: 'active',
          renewalStatus: 'active',
          isExpired: false,
          isExpiringSoon: false,
          isWriteBlocked: false,
          expiresAt: '2027-01-01T00:00:00.000Z',
          lastRenewedAt: null,
          daysRemaining: 300,
          licenseKey: 'LIC-ALPHA',
          planDefaults: { maxUsers: 500, maxEmployees: 2000, maxMonthlyTransactions: null, storageQuotaMb: 51200 },
          overrides: { maxUsers: null, maxEmployees: null, maxMonthlyTransactions: null, storageQuotaMb: null },
          effectiveLimits: { maxUsers: 500, maxEmployees: 2000, maxMonthlyTransactions: null, storageQuotaMb: 51200 },
          enabledModules: ['dashboard', 'expenses'],
          features: [],
          rbacFeatures: { customRoles: true, auditLogs: true, multiStageApprovals: true, advancedReporting: true },
        },
      },
      {
        _id: 'org-personal',
        name: "Priya's Personal Finance",
        slug: 'priya-personal-22',
        workspaceType: 'personal',
        status: 'active',
        defaultCurrency: 'INR',
        primaryContact: { name: 'Priya', email: 'priya@gmail.com' },
        memberCount: 1,
        totalMembers: 1,
        subscription: {
          planId: 'plan-ind',
          planCode: 'individual_standard',
          planName: 'Individual Standard',
          planWorkspaceType: 'individual',
          orgWorkspaceType: 'personal',
          rawStatus: 'active',
          effectiveStatus: 'active',
          renewalStatus: 'active',
          isExpired: false,
          isExpiringSoon: false,
          isWriteBlocked: false,
          expiresAt: null,
          lastRenewedAt: null,
          daysRemaining: null,
          licenseKey: 'LIC-PRIYA',
          planDefaults: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
          overrides: { maxUsers: null, maxEmployees: null, maxMonthlyTransactions: null, storageQuotaMb: null },
          effectiveLimits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
          enabledModules: ['dashboard', 'expenses'],
          features: [],
          rbacFeatures: { customRoles: false, auditLogs: false, multiStageApprovals: false, advancedReporting: false },
        },
      },
    ],
    meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
  },
});
const mockOrgDetails = vi.fn().mockResolvedValue({
  data: {
    data: {
      workspace: {
        _id: 'org-personal',
        name: "Priya's Personal Finance",
        slug: 'priya-personal-22',
        workspaceType: 'personal',
        status: 'active',
        defaultCurrency: 'INR',
      },
      owner: {
        _id: 'u-priya',
        name: 'Priya',
        email: 'priya@gmail.com',
        status: 'active',
      },
      members: [
        {
          membershipId: 'm-1',
          userId: 'u-priya',
          name: 'Priya',
          email: 'priya@gmail.com',
          userStatus: 'active',
          membershipStatus: 'active',
          isDefault: true,
          roles: [{ _id: 'r1', name: 'Individual Owner', slug: 'individual_owner' }],
        },
      ],
      subscription: {
        planId: 'plan-ind',
        planCode: 'individual_standard',
        planName: 'Individual Standard',
        planWorkspaceType: 'individual',
        orgWorkspaceType: 'personal',
        rawStatus: 'active',
        effectiveStatus: 'active',
        renewalStatus: 'active',
        isExpired: false,
        isExpiringSoon: false,
        isWriteBlocked: false,
        expiresAt: null,
        lastRenewedAt: null,
        daysRemaining: null,
        licenseKey: 'LIC-PRIYA',
        planDefaults: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
        overrides: { maxUsers: null, maxEmployees: null, maxMonthlyTransactions: null, storageQuotaMb: null },
        effectiveLimits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
        enabledModules: [],
        features: [],
        rbacFeatures: { customRoles: false, auditLogs: false, multiStageApprovals: false, advancedReporting: false },
      },
      usage: { activeUsers: 1, totalMembers: 1, employees: 0, monthlyTransactions: 7 },
      companyCounts: null,
      privacyNotice: 'Personal financial transactions remain strictly private.',
      recentAdminAudit: [],
    },
  },
});
let mockOverridePermissions: string[] | null = null;
let mockIsAuthenticated = true;
const mockListPublicPlans = vi.fn().mockImplementation(async (workspaceType?: 'individual' | 'business') => {
  const allPlans = [
    {
      id: 'plan-ind',
      code: 'individual_standard',
      name: 'Personal Standard',
      workspaceType: 'individual',
      description: 'Personal expense tracking and budgets.',
      features: ['Personal Expense Tracking', 'Monthly Budgets'],
      enabledModules: ['dashboard', 'expenses', 'budgets'],
      limits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
      rbacFeatures: { customRoles: false, auditLogs: false, multiStageApprovals: false, advancedReporting: false },
      isDefault: true,
      sortOrder: 1,
      recommended: false,
      pricing: {
        currency: 'INR',
        price: null,
        monthlyPrice: null,
        yearlyPrice: null,
        billingPeriod: null,
        trialDays: null,
        isFree: false,
        isConfigured: false,
      },
    },
    {
      id: 'plan-growth',
      code: 'growth',
      name: 'Business Growth',
      workspaceType: 'business',
      description: 'Multi-user ERP with GST, payroll, and double-entry accounting.',
      features: ['Double-Entry Accounting', 'Payroll & GST'],
      enabledModules: ['dashboard', 'expenses', 'vendors', 'employees', 'payroll', 'invoices', 'payments', 'accounting'],
      limits: { maxUsers: 25, maxEmployees: 200, maxMonthlyTransactions: 10000, storageQuotaMb: 10240 },
      rbacFeatures: { customRoles: true, auditLogs: true, multiStageApprovals: true, advancedReporting: true },
      isDefault: false,
      sortOrder: 2,
      recommended: true,
      pricing: {
        currency: 'INR',
        price: 1999,
        monthlyPrice: 1999,
        yearlyPrice: 19990,
        billingPeriod: 'monthly',
        trialDays: 30,
        isFree: false,
        isConfigured: true,
      },
    },
  ];
  const filtered = workspaceType ? allPlans.filter((p) => p.workspaceType === workspaceType) : allPlans;
  return { data: { data: filtered } };
});
const mockOrgUpdateStatus = vi.fn().mockResolvedValue({ data: { data: {} } });
const mockHasPermission = (p: string | string[]) => {
  if (mockIsSuperAdmin) return true;
  const list = Array.isArray(p) ? p : [p];
  if (mockOverridePermissions !== null) {
    return list.some((k) => mockOverridePermissions!.includes(k));
  }
  return (
    list.includes('expenses:read') ||
    list.includes('expenses:create') ||
    list.includes('vendors:read') ||
    list.includes('vendors:create') ||
    list.includes('reports:read')
  );
};
const mockReportGet = vi.fn().mockResolvedValue({
  data: {
    data: {
      title: 'Profit & Loss Statement',
      summary: { totalIncome: 500000, totalExpenses: 220000, netProfit: 280000 },
      columns: ['Period', 'Income', 'Expenses', 'GST/Tax', 'Net Profit'],
      rows: [{ period: 'Jan', income: 500000, expenses: 220000, tax: 18000, netProfit: 280000 }],
    },
  },
});

vi.mock('../api/services', () => ({
  authService: {
    config: vi.fn().mockResolvedValue({ data: { data: { googleEnabled: true } } }),
    changePassword: (...args: unknown[]) => mockChangePassword(...args),
    updateProfile: vi.fn().mockResolvedValue({ data: { data: {} } }),
    uploadProfilePhoto: (...args: unknown[]) => mockUploadProfilePhoto(...args),
    removeProfilePhoto: (...args: unknown[]) => mockRemoveProfilePhoto(...args),
    getSessions: vi.fn().mockResolvedValue({ data: { data: [] } }),
    getLoginHistory: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  notificationService: {
    list: vi.fn().mockResolvedValue({ data: { data: { notifications: [], unreadCount: 0 } } }),
    getPreferences: vi.fn().mockResolvedValue({ data: { data: {} } }),
    updatePreferences: vi.fn().mockResolvedValue({ data: { data: {} } }),
    markAllRead: vi.fn(),
  },
  dashboardService: {
    summary: vi.fn().mockResolvedValue({
      data: {
        data: {
          kpis: {
            totalExpenses: 25000,
            monthlyExpenses: 25000,
            yearlyExpenses: 25000,
            pendingApprovalsCount: 0,
            pendingApprovalsAmount: 0,
            approvedExpensesCount: 1,
            approvedExpensesAmount: 25000,
            rejectedExpensesCount: 0,
            rejectedExpensesAmount: 0,
            vendorPayments: 0,
            employeeReimbursements: 0,
            salaryExpenses: 0,
            totalIncome: 80000,
            netProfitLoss: 55000,
            outstandingPayables: 0,
            outstandingReceivables: 0,
          },
          cashFlow: { inflow: 80000, outflow: 25000, netCashFlow: 55000 },
          categoryBreakdown: [{ category: 'Groceries', amount: 25000 }],
          monthlyTrend: [{ name: 'May', income: 80000, expenses: 25000, netProfit: 55000 }],
          recentTransactions: [],
          pendingApprovalQueue: [],
        },
      },
    }),
  },
  budgetService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  invoiceService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  paymentService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  auditService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  aiService: {
    forecast: vi.fn().mockResolvedValue({ data: { data: { forecast: [] } } }),
    ask: vi.fn().mockResolvedValue({ data: { data: { answer: 'OK' } } }),
  },
  reportService: {
    get: (...args: unknown[]) => mockReportGet(...args),
    exportFile: vi.fn(),
  },
  organizationService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
    platformOverview: vi.fn().mockResolvedValue({
      data: {
        data: {
          totals: {
            totalWorkspaces: 2,
            activeWorkspaces: 2,
            suspendedWorkspaces: 0,
            companyWorkspaces: 1,
            personalWorkspaces: 1,
            activeMemberships: 5,
            activeSubscriptions: 2,
            trialSubscriptions: 0,
            expiringSoonSubscriptions: 0,
            expiredSubscriptions: 0,
            suspendedSubscriptions: 0,
          },
          planDistribution: [
            { planCode: 'enterprise', planName: 'Business Enterprise', workspaceType: 'business', count: 1 },
            { planCode: 'individual_standard', planName: 'Individual Standard', workspaceType: 'individual', count: 1 },
          ],
          growthTrend: [
            { month: '2026-07', label: 'Jul 26', company: 0, personal: 0, total: 0 },
            { month: '2026-08', label: 'Aug 26', company: 0, personal: 0, total: 0 },
            { month: '2026-09', label: 'Sep 26', company: 0, personal: 0, total: 0 },
            { month: '2026-10', label: 'Oct 26', company: 0, personal: 0, total: 0 },
            { month: '2026-11', label: 'Nov 26', company: 1, personal: 0, total: 1 },
            { month: '2026-12', label: 'Dec 26', company: 0, personal: 1, total: 1 },
          ],
        },
      },
    }),
    platformDirectory: (...args: unknown[]) => mockOrgDirectory(...args),
    details: (...args: unknown[]) => mockOrgDetails(...args),
    create: vi.fn().mockResolvedValue({ data: { data: {} } }),
    update: vi.fn().mockResolvedValue({ data: { data: {} } }),
    uploadLogo: (...args: unknown[]) => mockUploadOrgLogo(...args),
    removeLogo: (...args: unknown[]) => mockRemoveOrgLogo(...args),
    updateStatus: (...args: unknown[]) => mockOrgUpdateStatus(...args),
    updateSubscription: vi.fn().mockResolvedValue({ data: { data: {} } }),
  },
  subscriptionService: {
    listPublicPlans: (...args: unknown[]) => mockListPublicPlans(...(args as ['individual' | 'business' | undefined])),
    listPlans: vi.fn().mockResolvedValue({
      data: {
        data: [
          {
            _id: 'plan-ent',
            code: 'enterprise',
            name: 'Business Enterprise',
            workspaceType: 'business',
            features: [],
            enabledModules: [],
            limits: { maxUsers: 500, maxEmployees: 2000, maxMonthlyTransactions: null, storageQuotaMb: 51200 },
            rbacFeatures: { customRoles: true, auditLogs: true, multiStageApprovals: true, advancedReporting: true },
            isDefault: false,
            isActive: true,
            sortOrder: 5,
          },
          {
            _id: 'plan-ind',
            code: 'individual_standard',
            name: 'Individual Standard',
            workspaceType: 'individual',
            features: [],
            enabledModules: [],
            limits: { maxUsers: 1, maxEmployees: 0, maxMonthlyTransactions: 500, storageQuotaMb: 512 },
            rbacFeatures: { customRoles: false, auditLogs: false, multiStageApprovals: false, advancedReporting: false },
            isDefault: true,
            isActive: true,
            sortOrder: 1,
          },
        ],
      },
    }),
    updateWorkspaceSubscription: vi.fn().mockResolvedValue({ data: { data: {} } }),
    getCurrent: (...args: unknown[]) => mockGetCurrentSub(...args),
  },
  taxService: {
    summary: vi.fn().mockResolvedValue({
      data: {
        data: {
          inputTaxCredit: { cgst: 9000, sgst: 9000, igst: 0, total: 18000 },
          outputTax: { total: 36000 },
          netGstPayable: 18000,
          tdsDeductedTotal: 5000,
        },
      },
    }),
  },
  accountingService: {
    accounts: vi.fn().mockResolvedValue({
      data: { data: [{ _id: 'a1', code: '1010', name: 'Cash at Bank', type: 'Asset', isSystem: true }] },
    }),
    journals: vi.fn().mockResolvedValue({ data: { data: [] } }),
    ledger: vi.fn().mockResolvedValue({ data: { data: [] } }),
    trialBalance: vi.fn().mockResolvedValue({
      data: {
        data: {
          accounts: [],
          totals: { totalDebit: 0, totalCredit: 0, isBalanced: true },
        },
      },
    }),
    balanceSheet: vi.fn().mockResolvedValue({
      data: {
        data: {
          assets: [],
          liabilities: [],
          equity: [],
          totals: {
            totalAssets: 0,
            totalLiabilities: 0,
            totalEquity: 0,
            totalLiabilitiesAndEquity: 0,
            isBalanced: true,
          },
        },
      },
    }),
  },
  automationService: {
    list: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      name: 'Test User',
      email: 'test@fincore.dev',
      isSuperAdmin: mockIsSuperAdmin,
      profileImageUrl: mockProfileImageUrl,
      avatarUrl: mockProfileImageUrl,
    },
    organizations: mockAuthOrgs,
    activeOrganizationId: 'org-alpha',
    activeOrganization: {
      _id: 'org-alpha',
      name: 'Alpha Fintech Corp',
      slug: 'alpha-fintech-11',
      workspaceType: mockActiveWorkspaceType,
      status: 'active',
      defaultCurrency: 'INR',
      logoUrl: mockOrgLogoUrl,
    },
    activeWorkspaceType: mockActiveWorkspaceType,
    isAuthenticated: mockIsAuthenticated,
    isLoading: false,
    access: {
      isSuperAdmin: mockIsSuperAdmin,
      workspaceType: mockActiveWorkspaceType,
      roleNames: [mockIsSuperAdmin ? 'Platform Super Admin' : mockActiveWorkspaceType === 'personal' ? 'Individual Owner' : 'Employee'],
      permissions:
        mockOverridePermissions ?? [
          'expenses:read',
          'expenses:create',
          'vendors:read',
          'vendors:create',
          'reports:read',
        ],
    },
    switchOrganization: mockSwitchOrganization,
    refreshProfile: mockRefreshProfile,
    logout: mockLogout,
    login: mockLogin,
    register: mockRegister,
    completeWorkspaceOnboarding: mockCompleteWorkspaceOnboarding,
    hasPermission: mockHasPermission,
  }),
}));

import { PermissionGate } from '../components/ui/PermissionGate';

describe('Enterprise UI Components', () => {
  it('renders DataTable rows and filters dynamically by search', () => {
    const rows = [
      { _id: '1', ref: 'EXP-2026-0001', vendor: 'CloudScale' },
      { _id: '2', ref: 'EXP-2026-0002', vendor: 'Acme Travel' },
    ];
    render(
      <DataTable
        data={rows}
        columns={[
          { key: 'ref', header: 'Ref', sortable: true },
          { key: 'vendor', header: 'Vendor' },
        ]}
      />
    );

    expect(screen.getByText('CloudScale')).toBeInTheDocument();
    expect(screen.getByText('Acme Travel')).toBeInTheDocument();

    const search = screen.getByPlaceholderText('Search records...');
    fireEvent.change(search, { target: { value: 'CloudScale' } });

    expect(screen.getByText('CloudScale')).toBeInTheDocument();
    expect(screen.queryByText('Acme Travel')).not.toBeInTheDocument();
  });

  it('enforces RBAC PermissionGate visibility', () => {
    render(
      <div>
        <PermissionGate permission="expenses:read">
          <span>Visible Expenses</span>
        </PermissionGate>
        <PermissionGate permission="roles:manage">
          <span>Hidden Admin Action</span>
        </PermissionGate>
      </div>
    );

    expect(screen.getByText('Visible Expenses')).toBeInTheDocument();
    expect(screen.queryByText('Hidden Admin Action')).not.toBeInTheDocument();
  });

  it('renders StatusBadge and formats INR currency properly', () => {
    render(<StatusBadge status="Approved" />);
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(formatCurrency(125000, 'INR')).toContain('1,25,000.00');
  });

  it('renders EmptyState with CTA and ErrorStateBanner with retry', () => {
    const onCreate = vi.fn();
    const onRetry = vi.fn();
    render(
      <div>
        <EmptyState
          icon={Receipt}
          title="No expenses yet"
          description="Submit your first expense."
          actionLabel="Add Expense"
          onAction={onCreate}
        />
        <ErrorStateBanner message="Network timeout" onRetry={onRetry} />
      </div>
    );

    fireEvent.click(screen.getByText('Add Expense'));
    expect(onCreate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders DataTable skeleton when loading and custom EmptyState when empty', () => {
    const { rerender } = render(
      <DataTable
        data={[]}
        loading
        columns={[{ key: 'name', header: 'Name' }]}
      />
    );
    expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();

    rerender(
      <DataTable
        data={[]}
        loading={false}
        columns={[{ key: 'name', header: 'Name' }]}
        emptyTitle="Nothing here"
        emptyDescription="Add your first item."
      />
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('shows SubmitButton loading state and switches AnimatedTabs cleanly', () => {
    const onTab = vi.fn();
    render(
      <MotionConfig reducedMotion="always">
        <div>
          <SubmitButton loading label="Save Record" loadingLabel="Saving..." />
          <AnimatedTabs
            activeTab="one"
            onChange={onTab}
            tabs={[
              { id: 'one', label: 'Tab One' },
              { id: 'two', label: 'Tab Two' },
            ]}
          />
        </div>
      </MotionConfig>
    );

    const btn = screen.getByRole('button', { name: /Saving.../i });
    expect(btn).toBeDisabled();

    fireEvent.click(screen.getByText('Tab Two'));
    expect(onTab).toHaveBeenCalledWith('two');
  });

  it('retains input focus inside Modal across re-renders with inline onClose handlers', () => {
    vi.useFakeTimers();
    const ModalFormHarness: React.FC = () => {
      const [val, setVal] = React.useState('');
      const [open, setOpen] = React.useState(true);
      return (
        <Modal open={open} onClose={() => setOpen(false)} title="Test Modal">
          <input
            aria-label="Vendor Name"
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
        </Modal>
      );
    };

    render(
      <MotionConfig reducedMotion="always">
        <ModalFormHarness />
      </MotionConfig>
    );

    act(() => {
      vi.advanceTimersByTime(30);
    });

    const input = screen.getByLabelText('Vendor Name') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: 'CloudScale' } });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: 'CloudScale Technologies' } });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('CloudScale Technologies');
    vi.useRealTimers();
  });

  it('renders modern split-screen LoginPage with animated auth inputs, retains typing focus, toggles password visibility, and shows Google sign-in button', () => {
    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <LoginPage />
        </MotionConfig>
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    const emailShell = emailInput.closest('.auth-input-shell');
    expect(emailShell).toBeTruthy();
    expect(emailShell?.getAttribute('data-focused')).toBe('false');

    emailInput.focus();
    fireEvent.focus(emailInput);
    expect(emailShell?.getAttribute('data-focused')).toBe('true');

    for (const nextVal of ['a', 'aa', 'aarav@fincore.dev']) {
      fireEvent.change(emailInput, { target: { value: nextVal } });
      expect(document.activeElement).toBe(emailInput);
    }
    expect(emailShell?.getAttribute('data-filled')).toBe('true');

    const pwdInput = screen.getByPlaceholderText('••••••••') as HTMLInputElement;
    expect(pwdInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(pwdInput.type).toBe('text');

    expect(screen.getByRole('button', { name: /Google/i })).toBeInTheDocument();
  });

  it('renders AppShell simplified navigation, expands Finance submenu when permitted, and hides unauthorized Administration/Accounting items', () => {
    mockOverridePermissions = [
      'expenses:read',
      'expenses:create',
      'vendors:read',
      'vendors:create',
      'reports:read',
      'budgets:read',
      'income:read',
      'accounting:read',
    ];
    try {
      render(
        <MemoryRouter initialEntries={['/accounting?tab=balance-sheet']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );

      // Finance & Budgets dropdown is visible, auto-expanded on /accounting?tab=balance-sheet, and highlights Transactions & Journals
      expect(screen.getByRole('button', { name: /^Finance & Budgets$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Budgets & Income' })).toBeInTheDocument();
      const ledgerNavLink = screen.getByRole('link', { name: 'Transactions & Journals' });
      expect(ledgerNavLink).toBeInTheDocument();
      expect(ledgerNavLink).toHaveAttribute('href', '/accounting?tab=journals');
      expect(ledgerNavLink.className).toContain('bg-emerald-600');

      // Separate top-level Accounting tab & redundant entity/report submenus are removed
      expect(screen.queryByRole('button', { name: /^Accounting$/i })).not.toBeInTheDocument();
      expect(screen.queryByText('All Expenses')).not.toBeInTheDocument();
      expect(screen.queryByText('All Vendors')).not.toBeInTheDocument();

      // Flattened direct links are present for permitted modules
      expect(screen.getByRole('link', { name: /^Expenses$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Vendors$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Reports$/i })).toBeInTheDocument();

      // Unauthorized Administration / Security Audit / Login History items are hidden
      expect(screen.queryByText('Administration')).not.toBeInTheDocument();
      expect(screen.queryByText('Audit & Security Logs')).not.toBeInTheDocument();

      // Sidebar collapse/expand toggle persists preference
      const collapseBtn = screen.getByRole('button', { name: /Collapse sidebar/i });
      fireEvent.click(collapseBtn);
      expect(screen.getByRole('button', { name: /Expand sidebar/i })).toBeInTheDocument();
    } finally {
      mockOverridePermissions = null;
    }
  });

  it('filters QuickActionsPalette dynamically by user RBAC permissions and search query', () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <QuickActionsPalette open onClose={onClose} />
        </MotionConfig>
      </MemoryRouter>
    );

    // Permitted action is visible
    expect(screen.getByText('Add Expense')).toBeInTheDocument();
    // Unauthorized admin/accounting actions are filtered out
    expect(screen.queryByText('Add User')).not.toBeInTheDocument();
    expect(screen.queryByText('View Audit History')).not.toBeInTheDocument();

    const search = screen.getByLabelText('Search quick actions');
    fireEvent.change(search, { target: { value: 'Security' } });
    expect(screen.getByText('Security & Password Settings')).toBeInTheDocument();
    expect(screen.queryByText('Add Expense')).not.toBeInTheDocument();
  });

  it('enforces password strength rules on ForcedPasswordChangeScreen', async () => {
    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <ForcedPasswordChangeScreen />
        </MotionConfig>
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole('button', { name: /Update Password & Continue/i });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('Enter your temporary or current password'), {
      target: { value: 'TempPass1!' },
    });
    fireEvent.change(screen.getByPlaceholderText('Choose a strong permanent password'), {
      target: { value: 'StrongNew99!' },
    });
    fireEvent.change(screen.getByPlaceholderText('Re-enter your new password'), {
      target: { value: 'StrongNew99!' },
    });

    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockChangePassword).toHaveBeenCalledWith({
      currentPassword: 'TempPass1!',
      newPassword: 'StrongNew99!',
    });
  });

  it('handles BulkExcelUploadPanel file selection, upload trigger, and summary rendering', async () => {
    const onDownload = vi.fn();
    const onUpload = vi.fn().mockResolvedValue({
      data: {
        data: {
          totalRows: 3,
          importedCount: 2,
          skippedCount: 1,
          failedCount: 0,
          errors: [{ row: 3, label: 'Dup Row', reason: 'Duplicate entry', type: 'duplicate' }],
        },
      },
    });
    const onSuccess = vi.fn();

    const { container } = render(
      <BulkExcelUploadPanel
        entityLabel="Vendors"
        templateFilename="vendors_import_template.xlsx"
        expectedColumns={[{ name: 'Company Name', required: true }, { name: 'GSTIN' }]}
        onDownloadTemplate={onDownload}
        onUpload={onUpload}
        onSuccess={onSuccess}
      />
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const mockFile = new File(['dummy xlsx'], 'vendors.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    const uploadBtn = screen.getByRole('button', { name: /Upload & Import Vendors/i });
    expect(uploadBtn).not.toBeDisabled();
    fireEvent.click(uploadBtn);

    await act(async () => {
      await Promise.resolve();
    });

    expect(onUpload).toHaveBeenCalledWith(mockFile);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Duplicates Skipped/i)).toBeInTheDocument();
    expect(screen.getByText(/Duplicate entry/i)).toBeInTheDocument();
  });

  it('renders custom enterprise chart tooltips with Indian currency, percentages, and overrun badges', () => {
    expect(formatCompactCurrency(250000, 'INR')).toBe('₹2.5L');

    render(
      <div>
        <IncomeVsExpensesTooltip
          active
          label="Mar"
          currency="INR"
          payload={[{ dataKey: 'income', value: 150000, payload: { income: 150000, expenses: 90000 } }]}
        />
        <CategoryBreakdownTooltip
          active
          currency="INR"
          totalExpenses={100000}
          payload={[{ name: 'Cloud Hosting', value: 25000, color: '#059669' }]}
        />
        <ProfitTrendTooltip
          active
          label="Apr"
          currency="INR"
          payload={[{ payload: { income: 200000, expenses: 120000, netProfit: 80000 } }]}
        />
        <BudgetActualTooltip
          active
          currency="INR"
          payload={[{ payload: { name: 'Marketing Q1', category: 'Marketing', allocatedAmount: 50000, actualAmount: 65000 } }]}
        />
        <PaymentStatusTooltip
          active
          currency="INR"
          totalCount={10}
          totalAmount={500000}
          payload={[{ name: 'Completed', value: 7, payload: { name: 'Completed', value: 7, amount: 350000, color: '#059669' } }]}
        />
      </div>
    );

    expect(screen.getByText('Net Difference')).toBeInTheDocument();
    expect(screen.getByText('Cloud Hosting')).toBeInTheDocument();
    expect(screen.getByText('25.0%')).toBeInTheDocument();
    expect(screen.getByText(/Over by/i)).toBeInTheDocument();
    expect(screen.getByText('130.0%')).toBeInTheDocument();
    expect(screen.getByText('7 (70.0%)')).toBeInTheDocument();
  });

  it('renders ReportsPage quick tabs, formatted report data, and triggers tab switches cleanly', async () => {
    render(
      <MemoryRouter initialEntries={['/reports?report=profit-loss']}>
        <MotionConfig reducedMotion="always">
          <ReportsPage />
        </MotionConfig>
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('Profit & Loss Statement')).toBeInTheDocument();
    expect(mockReportGet).toHaveBeenCalledWith('profit-loss', expect.any(Object));

    fireEvent.click(screen.getByRole('tab', { name: 'Expense Summary' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockReportGet).toHaveBeenCalledWith('expense-summary', expect.any(Object));
  });

  it('positions doughnut tooltips strictly outside the ring across left, right, edge-clamped, and mobile viewports', () => {
    const desktopViewport = { width: 1440, height: 900 };
    const tooltipSize = { width: 248, height: 136 };
    const outerRadius = 82;

    // Centered container on desktop: right-side segment (15 deg) goes strictly right of ring
    const centerRect = { left: 560, top: 260, width: 320, height: 220 };
    const cxCenter = centerRect.left + centerRect.width / 2;
    const rightPos = computeOuterTooltipPlacement({
      containerRect: centerRect,
      outerRadius,
      midAngle: 15,
      tooltipSize,
      viewport: desktopViewport,
    });
    expect(rightPos.mode).toBe('floating');
    expect(rightPos.placement).toBe('right');
    expect(rightPos.x).toBeGreaterThanOrEqual(cxCenter + outerRadius + 16);

    // Left-side segment (180 deg) goes strictly left of ring
    const leftPos = computeOuterTooltipPlacement({
      containerRect: centerRect,
      outerRadius,
      midAngle: 180,
      tooltipSize,
      viewport: desktopViewport,
    });
    expect(leftPos.mode).toBe('floating');
    expect(leftPos.placement).toBe('left');
    expect(leftPos.x + tooltipSize.width).toBeLessThanOrEqual(cxCenter - outerRadius - 16);

    // Right-column dashboard card near viewport right edge: hovering right segment flips away from edge without touching ring
    const rightColRect = { left: 1060, top: 260, width: 340, height: 220 };
    const cyRightCol = rightColRect.top + rightColRect.height / 2;
    const cxRightCol = rightColRect.left + rightColRect.width / 2;
    const clampedPos = computeOuterTooltipPlacement({
      containerRect: rightColRect,
      outerRadius,
      midAngle: 330,
      tooltipSize,
      viewport: { width: 1440, height: 900 },
    });
    expect(clampedPos.mode).toBe('floating');
    expect(clampedPos.x + tooltipSize.width).toBeLessThanOrEqual(1440 - 12);
    // Verify non-intersection with ring bounding circle
    const ringLeft = cxRightCol - outerRadius;
    const ringRight = cxRightCol + outerRadius;
    const ringTop = cyRightCol - outerRadius;
    const ringBottom = cyRightCol + outerRadius;
    const overlapsRing =
      clampedPos.x + tooltipSize.width > ringLeft &&
      clampedPos.x < ringRight &&
      clampedPos.y + tooltipSize.height > ringTop &&
      clampedPos.y < ringBottom;
    expect(overlapsRing).toBe(false);

    // Mobile viewport (< 768px) switches to docked info card below chart
    const mobilePos = computeOuterTooltipPlacement({
      containerRect: { left: 16, top: 120, width: 340, height: 200 },
      outerRadius,
      midAngle: 45,
      tooltipSize,
      viewport: { width: 390, height: 844 },
    });
    expect(mobilePos.mode).toBe('docked');
  });

  it('renders InteractiveDoughnutChart for long categories & payment statuses and toggles tooltip on hover/focus/leave', async () => {
    const categorySegs = [
      {
        name: 'Enterprise Cloud Hosting & Infrastructure Services',
        value: 1450000,
        amount: 1450000,
        color: '#059669',
        tooltipSubtitle: 'Expense category share',
        tooltipRows: [
          { label: 'Category Spend', value: '₹14,50,000.00', emphasize: true },
          { label: 'Share of Total', value: '72.5%' },
        ],
        tooltipFooter: { label: 'Total Expenses', value: '₹20,00,000.00' },
        legendRightText: '72.5% • ₹14,50,000.00',
      },
      {
        name: 'Legal & Compliance Advisory',
        value: 550000,
        amount: 550000,
        color: '#2563eb',
        tooltipSubtitle: 'Expense category share',
        tooltipRows: [
          { label: 'Category Spend', value: '₹5,50,000.00', emphasize: true },
          { label: 'Share of Total', value: '27.5%' },
        ],
        tooltipFooter: { label: 'Total Expenses', value: '₹20,00,000.00' },
        legendRightText: '27.5% • ₹5,50,000.00',
      },
    ];

    render(
      <MotionConfig reducedMotion="always">
        <InteractiveDoughnutChart
          ariaLabel="Expense Category Breakdown Doughnut Chart"
          segments={categorySegs}
          centerLabel="Total Expenses"
          centerValue="₹20.0L"
        />
      </MotionConfig>
    );

    // Protected center label is visible
    expect(screen.getByText('Total Expenses')).toBeInTheDocument();
    expect(screen.getByText('₹20.0L')).toBeInTheDocument();

    // Hover / focus first and last segments via legend controls
    const firstBtn = screen.getByRole('button', {
      name: /Enterprise Cloud Hosting & Infrastructure Services/i,
    });
    fireEvent.mouseEnter(firstBtn);
    expect(screen.getByRole('status')).toHaveTextContent('₹14,50,000.00');
    expect(screen.getByRole('status')).toHaveTextContent('₹20,00,000.00');

    const lastBtn = screen.getByRole('button', { name: /Legal & Compliance Advisory/i });
    fireEvent.mouseEnter(lastBtn);
    expect(screen.getByRole('status')).toHaveTextContent('₹5,50,000.00');
    expect(screen.getByRole('status')).toHaveTextContent('27.5%');

    // Leaving hides the active tooltip cleanly
    fireEvent.mouseLeave(lastBtn);
    await waitFor(() => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  it('applies reusable hover-slide-text, hover-underline-ltr, and hover-nav-label classes cleanly across links, tables, and sidebar nav', () => {
    localStorage.removeItem('fincore.sidebar.collapsed');
    mockOverridePermissions = ['expenses:read', 'budgets:read', 'accounting:read', 'reports:read'];
    try {
      render(
        <MemoryRouter initialEntries={['/budgets']}>
          <MotionConfig reducedMotion="always">
            <div>
              <HoverSlideLink to="/reports">Open Reports</HoverSlideLink>
              <DataTable
                data={[{ _id: '1', ref: 'INV-001' }]}
                columns={[{ key: 'ref', header: 'Invoice Ref', sortable: true }]}
              />
              <AppShell />
            </div>
          </MotionConfig>
        </MemoryRouter>
      );

      const link = screen.getByRole('link', { name: /Open Reports/i });
      expect(link.className).toContain('hover-underline-ltr');
      expect(link.querySelector('.hover-slide-text')).toBeTruthy();

      const sortBtn = screen.getByRole('button', { name: /Invoice Ref/i });
      expect(sortBtn.querySelector('.hover-slide-text')).toBeTruthy();

      const nestedLabel = screen.getByText('Transactions & Journals');
      expect(nestedLabel.className).toContain('hover-nav-label');
    } finally {
      mockOverridePermissions = null;
    }
  });

  it('applies centre-outward btn-wave classes on SubmitButton and ActionButton while excluding hover slide when disabled', () => {
    render(
      <MotionConfig reducedMotion="always">
        <div>
          <SubmitButton label="Save Vendor" />
          <ActionButton variant="primary">Add Employee</ActionButton>
          <ActionButton variant="secondary">Export CSV</ActionButton>
          <ActionButton variant="danger" disabled>
            Suspended Delete
          </ActionButton>
        </div>
      </MotionConfig>
    );

    const submitBtn = screen.getByRole('button', { name: /Save Vendor/i });
    expect(submitBtn.className).toContain('btn-wave');
    expect(submitBtn.className).toContain('btn-wave-primary');

    const addEmpBtn = screen.getByRole('button', { name: /Add Employee/i });
    expect(addEmpBtn.className).toContain('btn-wave');
    expect(addEmpBtn.className).toContain('btn-wave-primary');

    const secBtn = screen.getByRole('button', { name: /Export CSV/i });
    expect(secBtn.className).toContain('btn-wave');
    expect(secBtn.className).toContain('btn-wave-secondary');

    const disBtn = screen.getByRole('button', { name: /Suspended Delete/i });
    expect(disBtn).toBeDisabled();
    expect(disBtn.querySelector('.hover-slide-text')).toBeNull();
  });

  it('extractErrorMessage surfaces field-level Zod validation details cleanly', () => {
    const axiosErr = new AxiosError('Request failed with status code 400');
    axiosErr.response = {
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: {} as never,
      data: {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Validation failed',
          details: {
            password: ['Password must include a lowercase letter'],
            email: ['Please enter a valid email address'],
          },
        },
      },
    };

    const msg = extractErrorMessage(axiosErr);
    expect(msg).toContain('password: Password must include a lowercase letter');
    expect(msg).toContain('email: Please enter a valid email address');
  });

  it('RegisterPage supports Individual (no company fields) and Business registration with client validation and error rendering', async () => {
    mockRegister.mockClear();

    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <RegisterPage />
        </MotionConfig>
      </MemoryRouter>
    );

    // Defaults to Individual mode without requiring company fields
    expect(screen.queryByLabelText(/Company \/ Organization Name/i)).toBeNull();

    // Weak password missing lowercase blocked with specific message
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: '  Meera Joshi  ' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'Meera@Personal.dev' } });
    fireEvent.change(screen.getByLabelText(/^Password/i, { selector: 'input' }), { target: { value: 'PASSWORD123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i, { selector: 'input' }), { target: { value: 'PASSWORD123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Personal Account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/lowercase letter/i);
    expect(mockRegister).not.toHaveBeenCalled();

    // Valid Individual submission omits company details cleanly
    fireEvent.change(screen.getByLabelText(/^Password/i, { selector: 'input' }), { target: { value: 'Password123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i, { selector: 'input' }), { target: { value: 'Password123' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create Personal Account/i }));
    });

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith({
        accountType: 'individual',
        name: 'Meera Joshi',
        email: 'meera@personal.dev',
        password: 'Password123',
      });
    });

    // Switch to Business / Company mode
    fireEvent.click(screen.getByRole('radio', { name: /Business \/ Company/i }));
    expect(screen.getByLabelText(/Company \/ Organization Name/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Company \/ Organization Name/i), { target: { value: '  Acme Ltd  ' } });
    fireEvent.change(screen.getByLabelText(/Business Email/i), { target: { value: 'ap@acme.dev' } });
    fireEvent.change(screen.getByLabelText(/GSTIN/i), { target: { value: '27aabcu9603r1zm' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create Company Workspace/i }));
    });

    await waitFor(() => {
      expect(mockRegister).toHaveBeenLastCalledWith(
        expect.objectContaining({
          accountType: 'business',
          name: 'Meera Joshi',
          email: 'meera@personal.dev',
          organizationName: 'Acme Ltd',
          businessEmail: 'ap@acme.dev',
          gstin: '27AABCU9603R1ZM',
          country: 'India',
        })
      );
    });

    // Backend duplicate email rejection surfaced cleanly
    mockRegister.mockRejectedValueOnce(new Error('An account with this email already exists'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create Company Workspace/i }));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists');
  });

  it('WorkspaceOnboardingPage allows authenticated OAuth users to select Individual or Business workspace', async () => {
    mockCompleteWorkspaceOnboarding.mockClear();

    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <WorkspaceOnboardingPage />
        </MotionConfig>
      </MemoryRouter>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Launch Personal Workspace/i }));
    });

    await waitFor(() => {
      expect(mockCompleteWorkspaceOnboarding).toHaveBeenCalledWith({
        accountType: 'individual',
      });
    });
  });

  it('hides company-only QuickActions and blocks company ProtectedRoute when in personal workspace mode', () => {
    mockActiveWorkspaceType = 'personal';
    try {
      render(
        <MemoryRouter initialEntries={['/vendors']}>
          <MotionConfig reducedMotion="always">
            <div>
              <ProtectedRoute permission="vendors:read" workspace="company" />
              <QuickActionsPalette open={true} onClose={vi.fn()} />
            </div>
          </MotionConfig>
        </MemoryRouter>
      );

      expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
      expect(screen.getByText('Add Expense')).toBeInTheDocument();
      expect(screen.getByText('Financial Reports')).toBeInTheDocument();
      expect(screen.queryByText('Add Vendor')).toBeNull();
      expect(screen.queryByText('Add User')).toBeNull();
    } finally {
      mockActiveWorkspaceType = 'company';
    }
  });

  it('transitions smoothly between LoginPage and RegisterPage inside persistent AuthLayoutShell and Individual/Business tabs', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <MotionConfig reducedMotion="always">
          <Routes>
            <Route element={<AuthLayoutShell />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
          </Routes>
        </MotionConfig>
      </MemoryRouter>
    );

    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    const createAccountTab = screen.getByRole('tab', { name: /Create Account/i });
    await act(async () => {
      fireEvent.click(createAccountTab);
    });

    await waitFor(() => {
      expect(screen.getByText('Get Started with FinCore')).toBeInTheDocument();
    });
    expect(screen.getByText('Personal Plan')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Business \/ Company/i }));
    expect(screen.getByText('30-Day Trial')).toBeInTheDocument();
    expect(screen.getByLabelText(/Company \/ Organization Name/i)).toBeInTheDocument();

    const signInTab = screen.getByRole('tab', { name: /Sign In/i });
    await act(async () => {
      fireEvent.click(signInTab);
    });

    await waitFor(() => {
      expect(screen.getByText('Welcome back')).toBeInTheDocument();
    });
  });

  it('renders Platform Organizations Console for Platform Super Admin with details privacy & safeguarded suspension, while isolating non-SuperAdmin', async () => {
    mockIsSuperAdmin = true;
    mockOrgUpdateStatus.mockClear();
    const { unmount } = render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <OrganizationsPage />
        </MotionConfig>
      </MemoryRouter>
    );
    try {

      expect(await screen.findByText('Platform Organizations Console')).toBeInTheDocument();
      expect(screen.getByText('Subscription Plan Distribution')).toBeInTheDocument();
      expect(screen.getAllByText('Alpha Fintech Corp').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("Priya's Personal Finance").length).toBeGreaterThanOrEqual(1);

      // Open Personal Workspace Details Drawer and verify privacy notice
      const detailButtons = screen.getAllByRole('button', { name: /Details/i });
      await act(async () => {
        fireEvent.click(detailButtons[1]);
      });
      expect(
        await screen.findByText(/Personal financial transactions remain strictly private/i)
      ).toBeInTheDocument();

      // Open safeguarded Suspend dialog for Alpha Fintech Corp
      const suspendButtons = screen.getAllByRole('button', { name: /^Suspend$/i });
      await act(async () => {
        fireEvent.click(suspendButtons[0]);
      });
      expect(await screen.findByText('Confirm Workspace Suspension')).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: /Confirm Suspend/i });
      expect(confirmBtn).toBeDisabled();

      fireEvent.change(screen.getByPlaceholderText(/Non-payment review/i), {
        target: { value: 'Compliance audit hold' },
      });
      fireEvent.change(screen.getByPlaceholderText('Alpha Fintech Corp'), {
        target: { value: 'Alpha Fintech Corp' },
      });
      expect(confirmBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(confirmBtn);
      });
      expect(mockOrgUpdateStatus).toHaveBeenCalledWith('org-alpha', {
        status: 'suspended',
        reason: 'Compliance audit hold',
        confirmName: 'Alpha Fintech Corp',
      });
    } finally {
      mockIsSuperAdmin = false;
      unmount();
    }

    // Non-SuperAdmin sees only active company profile, never platform controls
    render(
      <MemoryRouter>
        <MotionConfig reducedMotion="always">
          <OrganizationsPage />
        </MotionConfig>
      </MemoryRouter>
    );
    expect(await screen.findByText('Organization Profile')).toBeInTheDocument();
    expect(screen.queryByText('Platform Organizations Console')).toBeNull();
    expect(screen.queryByRole('button', { name: /Create Organization/i })).toBeNull();
  });

  it('supports grouped WorkspaceSwitcher with redirect, Personal vs Company Dashboard views, and workspace-isolated Settings', async () => {
    mockAuthOrgs = [
      {
        organization: {
          _id: 'org-personal-1',
          name: "Riya's Personal Finance",
          slug: 'riya-personal',
          workspaceType: 'personal',
          status: 'active',
          defaultCurrency: 'INR',
        },
        roles: [{ _id: 'r-ind', name: 'Individual Owner', slug: 'individual_owner' }],
        isDefault: false,
      },
      {
        organization: {
          _id: 'org-alpha',
          name: 'Alpha Fintech Corp',
          slug: 'alpha-fintech-11',
          workspaceType: 'company',
          status: 'active',
          defaultCurrency: 'INR',
        },
        roles: [{ _id: 'r-csa', name: 'Company Super Admin', slug: 'company_super_admin' }],
        isDefault: true,
      },
    ];
    mockSwitchOrganization.mockResolvedValue({
      activeOrganizationId: 'org-personal-1',
      activeWorkspaceType: 'personal',
      organizations: mockAuthOrgs,
      access: {
        isSuperAdmin: false,
        roleNames: ['Individual Owner'],
        permissions: ['dashboard:read', 'expenses:read'],
      },
    });

    try {
      // 1. Grouped WorkspaceSwitcher in AppShell
      const shell = render(
        <MemoryRouter initialEntries={['/vendors']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );
      const switcherBtn = screen.getByRole('button', { name: /Switch workspace/i });
      fireEvent.click(switcherBtn);
      expect(await screen.findByText('Personal Workspace')).toBeInTheDocument();
      expect(screen.getByText('Company Workspaces')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('option', { name: /Riya's Personal Finance/i }));
      });
      expect(mockSwitchOrganization).toHaveBeenCalledWith('org-personal-1');
      shell.unmount();

      // 2. Personal Dashboard view vs Company Dashboard preservation
      mockActiveWorkspaceType = 'personal';
      const pDash = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <DashboardPage />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(await screen.findByText('Personal Finance Workspace')).toBeInTheDocument();
      expect(screen.getByText('Personal Income')).toBeInTheDocument();
      expect(screen.getByText('Net Savings')).toBeInTheDocument();
      expect(screen.getByText('Savings Rate')).toBeInTheDocument();
      expect(screen.queryByText('Accounts Payable')).toBeNull();
      pDash.unmount();

      // 3. Settings hides company settings in Personal mode
      const pSettings = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <SettingsPage />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(await screen.findByText('Individual Standard')).toBeInTheDocument();
      expect(screen.queryByText('Organization Financial Settings')).toBeNull();
      pSettings.unmount();

      // 4. Company Dashboard remains preserved
      mockActiveWorkspaceType = 'company';
      const cDash = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <DashboardPage />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(await screen.findByText('Accounts Payable')).toBeInTheDocument();
      expect(screen.getAllByText('Pending Approvals').length).toBeGreaterThanOrEqual(1);
      cDash.unmount();

      // 5. Workspace cache clearing & incompatible route redirect verification
      localStorage.setItem('accessToken', 'keep-jwt-token');
      localStorage.setItem('fincore.sidebar.collapsed', 'true');
      localStorage.setItem('fincore.workspace.alpha', 'stale-alpha-data');
      sessionStorage.setItem('fincore.cache.expenses', 'stale-expenses');
      const realAuthCtx = await vi.importActual<typeof import('../context/AuthContext')>(
        '../context/AuthContext'
      );
      realAuthCtx.clearWorkspaceSpecificCaches();

      expect(localStorage.getItem('accessToken')).toBe('keep-jwt-token');
      expect(localStorage.getItem('fincore.sidebar.collapsed')).toBe('true');
      expect(localStorage.getItem('fincore.workspace.alpha')).toBeNull();
      expect(sessionStorage.getItem('fincore.cache.expenses')).toBeNull();
      localStorage.removeItem('accessToken');
      localStorage.removeItem('fincore.sidebar.collapsed');

      const redirectShell = render(
        <MemoryRouter initialEntries={['/vendors']}>
          <MotionConfig reducedMotion="always">
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/" element={<div>Redirected To Workspace Home</div>} />
                <Route path="/vendors" element={<div>Company Vendors Page</div>} />
              </Route>
            </Routes>
          </MotionConfig>
        </MemoryRouter>
      );
      expect(screen.getByText('Company Vendors Page')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Switch workspace/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('option', { name: /Riya's Personal Finance/i }));
      });
      expect(await screen.findByText('Redirected To Workspace Home')).toBeInTheDocument();
      redirectShell.unmount();
    } finally {
      mockAuthOrgs = [];
      mockActiveWorkspaceType = 'company';
    }
  });

  it('enforces simplified role-based and workspace-isolated sidebar navigation across Super Admin, Accountant, Employee, Individual Owner, and Mobile drawer', async () => {
    localStorage.removeItem('fincore.sidebar.collapsed');
    try {
      // 1. Platform / Company Super Admin in company workspace:
      // Finance (2 sub-items), Administration (4 sub-items), flattened modules, no Accounting tab
      mockIsSuperAdmin = true;
      mockActiveWorkspaceType = 'company';
      const adminRender = render(
        <MemoryRouter initialEntries={['/roles?tab=history']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );

      expect(screen.queryByRole('button', { name: /^Accounting$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /^Accounting$/i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Finance & Budgets$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Budgets & Income' })).toBeInTheDocument();
      const ledgerLink = screen.getByRole('link', { name: 'Transactions & Journals' });
      expect(ledgerLink).toHaveAttribute('href', '/accounting?tab=journals');

      expect(screen.getByRole('button', { name: /^Administration$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'User Management' })).toBeInTheDocument();
      const rolesLink = screen.getByRole('link', { name: 'Roles & Permissions' });
      expect(rolesLink.className).toContain('bg-emerald-600');
      expect(screen.getByRole('link', { name: 'Organizations' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Audit & Security Logs' })).toBeInTheDocument();
      expect(screen.queryByText('Role Assignments')).not.toBeInTheDocument();
      expect(screen.queryByText('Login History')).not.toBeInTheDocument();

      // Open mobile drawer and verify consistent simplified items
      fireEvent.click(screen.getByRole('button', { name: /Open navigation menu/i }));
      expect(screen.getAllByText('Transactions & Journals').length).toBeGreaterThanOrEqual(2);
      adminRender.unmount();

      // 2. Accountant in company workspace: verify Finance & Budgets -> Transactions & Journals stays highlighted across all 6 accounting tabs
      mockIsSuperAdmin = false;
      mockOverridePermissions = [
        'dashboard:read',
        'budgets:read',
        'income:read',
        'accounting:read',
        'expenses:read',
        'vendors:read',
        'invoices:read',
        'payments:read',
        'reports:read',
        'approvals:read',
      ];
      for (const acctTab of ['journals', 'ledger', 'trial-balance', 'balance-sheet', 'accounts', 'automation']) {
        const acctTabRender = render(
          <MemoryRouter initialEntries={[`/accounting?tab=${acctTab}`]}>
            <MotionConfig reducedMotion="always">
              <AppShell />
            </MotionConfig>
          </MemoryRouter>
        );
        expect(screen.getByRole('link', { name: 'Transactions & Journals' }).className).toContain(
          'bg-emerald-600'
        );
        if (acctTab === 'journals') {
          expect(screen.getByRole('link', { name: /^Invoices$/i })).toBeInTheDocument();
          expect(screen.getByRole('link', { name: /^Payments$/i })).toBeInTheDocument();
          expect(screen.queryByText('Administration')).not.toBeInTheDocument();
          expect(screen.queryByText('Employees')).not.toBeInTheDocument();
          expect(screen.queryByText('Payroll')).not.toBeInTheDocument();
        }
        acctTabRender.unmount();
      }

      // 3. Employee in company workspace: Dashboard, Expenses, Payroll, Approvals, Settings only
      mockOverridePermissions = ['dashboard:read', 'expenses:read', 'payroll:read', 'approvals:read'];
      const empRender = render(
        <MemoryRouter initialEntries={['/expenses']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(screen.getByRole('link', { name: /^Dashboard$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Expenses$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Payroll$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Approvals$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Settings$/i })).toBeInTheDocument();
      expect(screen.queryByText('Finance & Budgets')).not.toBeInTheDocument();
      expect(screen.queryByText('Administration')).not.toBeInTheDocument();
      empRender.unmount();

      // 4. Individual Owner in Personal workspace: Finance & Budgets collapses to direct link (/budgets), zero company modules
      mockActiveWorkspaceType = 'personal';
      mockOverridePermissions = [
        'dashboard:read',
        'budgets:read',
        'income:read',
        'expenses:read',
        'reports:read',
      ];
      const personalRender = render(
        <MemoryRouter initialEntries={['/budgets']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );
      const personalFinanceLink = screen.getByRole('link', { name: /^Finance & Budgets$/i });
      expect(personalFinanceLink).toHaveAttribute('href', '/budgets');
      expect(screen.queryByRole('button', { name: /^Finance & Budgets$/i })).not.toBeInTheDocument();
      expect(screen.queryByText('Transactions & Journals')).not.toBeInTheDocument();
      expect(screen.queryByText('Vendors')).not.toBeInTheDocument();
      expect(screen.queryByText('Employees')).not.toBeInTheDocument();
      expect(screen.queryByText('Payroll')).not.toBeInTheDocument();
      expect(screen.queryByText('Invoices')).not.toBeInTheDocument();
      expect(screen.queryByText('Payments')).not.toBeInTheDocument();
      expect(screen.queryByText('Approvals')).not.toBeInTheDocument();
      expect(screen.queryByText('Administration')).not.toBeInTheDocument();
      personalRender.unmount();

      // 5. End-to-end route navigation: clicking Finance & Budgets -> Transactions & Journals opens AccountingPage with all 6 tabs and keeps sidebar highlighted across tab switches
      mockActiveWorkspaceType = 'company';
      mockOverridePermissions = ['dashboard:read', 'budgets:read', 'income:read', 'accounting:read'];
      const acctE2E = render(
        <MemoryRouter initialEntries={['/budgets']}>
          <MotionConfig reducedMotion="always">
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/budgets" element={<div>Budgets Route</div>} />
                <Route path="/accounting" element={<AccountingPage />} />
              </Route>
            </Routes>
          </MotionConfig>
        </MemoryRouter>
      );
      expect(screen.getByText('Budgets Route')).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: 'Transactions & Journals' }));
      });
      expect(await screen.findByText('Double-Entry Accounting & Automation')).toBeInTheDocument();
      for (const tabLabel of [
        'Journal Entries',
        'General Ledger',
        'Trial Balance',
        'Balance Sheet',
        'Chart of Accounts',
        'Recurring & Automation',
      ]) {
        const tabBtn = screen.getByRole('tab', { name: tabLabel });
        expect(tabBtn).toBeInTheDocument();
        await act(async () => {
          fireEvent.click(tabBtn);
        });
        expect(screen.getByRole('link', { name: 'Transactions & Journals' }).className).toContain(
          'bg-emerald-600'
        );
      }
      acctE2E.unmount();
    } finally {
      mockIsSuperAdmin = false;
      mockActiveWorkspaceType = 'company';
      mockOverridePermissions = null;
    }
  });

  it('supports responsive full-width Settings layout, Profile Picture & Company Logo upload/replace/remove/validation, and Header/Sidebar/Switcher branding', async () => {
    mockUploadProfilePhoto.mockClear();
    mockRemoveProfilePhoto.mockClear();
    mockUploadOrgLogo.mockClear();
    mockRemoveOrgLogo.mockClear();
    try {
      mockActiveWorkspaceType = 'company';
      mockOverridePermissions = [
        'dashboard:read',
        'expenses:read',
        'organizations:update',
        'settings:manage',
      ];
      mockProfileImageUrl = undefined;
      mockOrgLogoUrl = undefined;

      const s1 = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <SettingsPage />
          </MotionConfig>
        </MemoryRouter>
      );

      // Full-width responsive layout without restrictive max-w-4xl container
      expect(s1.container.firstElementChild?.className).not.toContain('max-w-4xl');
      expect(screen.getByText('Personal Profile Picture')).toBeInTheDocument();
      expect(screen.getByText('Company Logo')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Upload Photo/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Upload Logo/i })).toBeInTheDocument();

      // Reject oversized or unsupported files before calling upload API
      const photoInput = screen.getByLabelText('Upload profile photo') as HTMLInputElement;
      const logoInput = screen.getByLabelText('Upload company logo') as HTMLInputElement;

      const invalidSvg = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
      await act(async () => {
        fireEvent.change(photoInput, { target: { files: [invalidSvg] } });
      });
      expect(screen.getByRole('alert')).toHaveTextContent(/Unsupported format/i);
      expect(mockUploadProfilePhoto).not.toHaveBeenCalled();

      const oversizedPng = new File([new Uint8Array(2 * 1024 * 1024 + 64)], 'large.png', {
        type: 'image/png',
      });
      await act(async () => {
        fireEvent.change(logoInput, { target: { files: [oversizedPng] } });
      });
      expect(
        screen.getAllByRole('alert').some((el) => /2 MB or smaller/i.test(el.textContent || ''))
      ).toBe(true);
      expect(mockUploadOrgLogo).not.toHaveBeenCalled();

      // Valid PNG profile photo & company logo show preview before saving, then upload
      const validPhoto = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], 'me.png', {
        type: 'image/png',
      });
      await act(async () => {
        fireEvent.change(photoInput, { target: { files: [validPhoto] } });
      });
      const savePhotoBtn = await screen.findByRole('button', { name: /Save Photo/i });
      expect(screen.getByText('Preview')).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(savePhotoBtn);
      });
      expect(mockUploadProfilePhoto).toHaveBeenCalledTimes(1);

      const validLogo = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 4, 5, 6])], 'logo.png', {
        type: 'image/png',
      });
      await act(async () => {
        fireEvent.change(logoInput, { target: { files: [validLogo] } });
      });
      const saveLogoBtn = await screen.findByRole('button', { name: /Save Logo/i });
      await act(async () => {
        fireEvent.click(saveLogoBtn);
      });
      expect(mockUploadOrgLogo).toHaveBeenCalledWith('org-alpha', expect.any(File), expect.any(Function));
      s1.unmount();

      // Saved images show Change Photo / Remove Photo & Replace Logo / Remove Logo and appear in AppShell Header, Sidebar, and WorkspaceSwitcher
      mockProfileImageUrl = '/api/v1/media/11111111-1111-1111-1111-111111111111';
      mockOrgLogoUrl = '/api/v1/media/22222222-2222-2222-2222-222222222222';
      mockAuthOrgs = [
        {
          organization: {
            _id: 'org-alpha',
            name: 'Alpha Fintech Corp',
            slug: 'alpha-fintech-11',
            workspaceType: 'company',
            status: 'active',
            defaultCurrency: 'INR',
            logoUrl: mockOrgLogoUrl,
          },
          roles: [{ _id: 'r1', name: 'Company Super Admin', slug: 'company_super_admin' }],
          isDefault: true,
        },
      ];

      const s2 = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <SettingsPage />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(screen.getByRole('button', { name: /Change Photo/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Replace Logo/i })).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Remove Photo/i }));
      });
      expect(mockRemoveProfilePhoto).toHaveBeenCalledTimes(1);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Remove Logo/i }));
      });
      expect(mockRemoveOrgLogo).toHaveBeenCalledWith('org-alpha');
      s2.unmount();

      const shellRender = render(
        <MemoryRouter initialEntries={['/']}>
          <MotionConfig reducedMotion="always">
            <AppShell />
          </MotionConfig>
        </MemoryRouter>
      );
      const headerAndSidebarAvatars = screen.getAllByAltText('Test User profile photo');
      expect(headerAndSidebarAvatars.length).toBeGreaterThanOrEqual(2);
      expect(headerAndSidebarAvatars[0].getAttribute('src')).toContain(
        '/api/v1/media/11111111-1111-1111-1111-111111111111'
      );
      const switcherLogo = screen.getByAltText('Alpha Fintech Corp logo');
      expect(switcherLogo.getAttribute('src')).toContain(
        '/api/v1/media/22222222-2222-2222-2222-222222222222'
      );
      shellRender.unmount();
    } finally {
      mockProfileImageUrl = undefined;
      mockOrgLogoUrl = undefined;
      mockAuthOrgs = [];
      mockActiveWorkspaceType = 'company';
      mockOverridePermissions = null;
    }
  });

  it('provides an independent FinCore AccountSelector without triggering on email focus, preserves browser autocomplete, never stores secrets or auto-logs in, and hides Dev Quick Fill unless opted in', async () => {
    clearRememberedAccounts();
    setRememberedAccountsEnabled(true);
    mockLogin.mockClear();
    mockLogin.mockResolvedValue(undefined);
    try {
      // 1. Default clean state: no Dev Quick Fill, proper autocomplete="username" & "current-password"
      const cleanRender = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <LoginPage />
          </MotionConfig>
        </MemoryRouter>
      );
      expect(screen.queryByText(/Dev Quick Fill/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Email Address/i)).toHaveAttribute('autocomplete', 'username');
      expect(screen.getByPlaceholderText('••••••••')).toHaveAttribute(
        'autocomplete',
        'current-password'
      );
      cleanRender.unmount();

      // 2. Security guarantee: rememberedAccounts never stores passwords or tokens
      saveRememberedAccount({
        email: 'Alice@FinCore.dev',
        name: 'Alice Finance',
        profileImageUrl: '/api/v1/media/11111111-1111-1111-1111-111111111111',
        accountType: 'business',
        // @ts-expect-error verify runtime stripping if extra sensitive props are ever passed
        password: 'SecretPassword123!',
        accessToken: 'jwt-secret',
      });
      saveRememberedAccount({
        email: 'bob@zynka.ai',
        name: 'Bob Personal',
        accountType: 'individual',
      });
      const rawStored = localStorage.getItem('fincore.auth.rememberedAccounts') || '';
      expect(rawStored).not.toContain('SecretPassword123!');
      expect(rawStored).not.toContain('jwt-secret');
      expect(getRememberedAccounts()).toHaveLength(2);

      const loginRender = render(
        <MemoryRouter>
          <MotionConfig reducedMotion="always">
            <LoginPage />
          </MotionConfig>
        </MemoryRouter>
      );

      // 3. Focusing the Email input NEVER triggers the custom AccountSelector dropdown
      const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
      emailInput.focus();
      fireEvent.focus(emailInput);
      expect(screen.queryByRole('listbox', { name: /Recently used accounts/i })).not.toBeInTheDocument();

      // 4. Dedicated "Choose Account" control opens floating panel with avatars, labels & keyboard nav
      const chooseBtn = screen.getByRole('button', { name: /Choose Account/i });
      fireEvent.click(chooseBtn);
      expect(screen.getByRole('listbox', { name: /Recently used accounts/i })).toBeInTheDocument();
      expect(screen.getByText('Business')).toBeInTheDocument();
      expect(screen.getByText('Personal')).toBeInTheDocument();

      // Escape key closes panel cleanly
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('listbox', { name: /Recently used accounts/i })).not.toBeInTheDocument();
      });

      // Re-open via Choose Account and select Alice -> populates email cleanly WITHOUT auto-login
      fireEvent.click(screen.getByRole('button', { name: /Choose Account/i }));
      fireEvent.click(screen.getByText('alice@fincore.dev'));
      await waitFor(() => {
        expect(screen.queryByRole('listbox', { name: /Recently used accounts/i })).not.toBeInTheDocument();
      });
      expect(emailInput.value).toBe('alice@fincore.dev');
      expect(mockLogin).not.toHaveBeenCalled();

      // Normal password entry & submit succeeds
      fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'Password123!' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));
      });
      expect(mockLogin).toHaveBeenCalledWith('alice@fincore.dev', 'Password123!', true);
      mockLogin.mockClear();

      // "Use another account" clears email without logging in
      fireEvent.click(screen.getByRole('button', { name: /Use another account/i }));
      expect(emailInput.value).toBe('');
      expect(mockLogin).not.toHaveBeenCalled();

      // Remove one remembered account & disable account memory clears storage
      fireEvent.click(screen.getByRole('button', { name: /Choose Account/i }));
      fireEvent.click(screen.getByRole('button', { name: /Remove bob@zynka\.ai from saved accounts/i }));
      expect(getRememberedAccounts()).toHaveLength(1);

      fireEvent.click(screen.getByRole('button', { name: /Disable account memory/i }));
      expect(isRememberedAccountsEnabled()).toBe(false);
      expect(getRememberedAccounts()).toHaveLength(0);
      expect(screen.getByText(/Saved accounts are disabled on this device/i)).toBeInTheDocument();

      loginRender.unmount();
    } finally {
      clearRememberedAccounts();
      setRememberedAccountsEnabled(true);
      mockLogin.mockReset();
    }
  });

  it('renders PublicLayout navigation, 5-column footer, mobile menu, and public pages without fabricated claims', async () => {
    mockIsAuthenticated = false;
    try {
      const publicRender = render(
        <MotionConfig reducedMotion="user">
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route
                path="/"
                element={
                  <PublicLayout>
                    <HomePage />
                  </PublicLayout>
                }
              />
              <Route
                path="/features"
                element={
                  <PublicLayout>
                    <FeaturesPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/about"
                element={
                  <PublicLayout>
                    <AboutPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/contact"
                element={
                  <PublicLayout>
                    <ContactPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/privacy"
                element={
                  <PublicLayout>
                    <PrivacyPolicyPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/terms"
                element={
                  <PublicLayout>
                    <TermsOfServicePage />
                  </PublicLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </MotionConfig>
      );

      // Header links & CTAs when signed out
      expect(screen.getAllByRole('link', { name: 'Home' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Features' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Pricing' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'About Us' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Contact Us' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Sign In' })[0]).toHaveAttribute('href', '/login');
      expect(screen.getAllByRole('link', { name: 'Get Started' })[0]).toHaveAttribute('href', '/register');

      // Home Hero, preview, benefits & copyright
      expect(
        screen.getByRole('heading', { name: /Manage Your Business Finances Smarter with Fincore ERP/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/Unified Financial Management/i)).toBeInTheDocument();
      expect(screen.getByText(/^How It Works$/i)).toBeInTheDocument();
      expect(screen.getByText(/© 2026 Fincore ERP\. All rights reserved\./i)).toBeInTheDocument();

      const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      // Switch hero preview mode between Company and Personal with smooth transition
      fireEvent.click(screen.getByRole('button', { name: /^Personal$/i }));
      await waitFor(() => {
        expect(screen.getByText(/Private Personal/i)).toBeInTheDocument();
      });

      // Toggle mobile menu drawer
      fireEvent.click(screen.getByRole('button', { name: /Open public menu/i }));
      expect(screen.getByRole('button', { name: /Close public menu/i })).toBeInTheDocument();

      // Navigate to Features page -> active modules & Coming Soon roadmap (triggers smooth scroll-to-top)
      fireEvent.click(screen.getAllByRole('link', { name: 'Features' })[0]);
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /What's Coming Next/i })).toBeInTheDocument();
      });
      expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
      scrollToSpy.mockRestore();
      expect(screen.getAllByText('Coming Soon').length).toBeGreaterThanOrEqual(6);
      expect(screen.getAllByText(/Double-Entry Accounting/i).length).toBeGreaterThanOrEqual(1);

      // Navigate to Legal Privacy Policy & verify transparent placeholder label
      fireEvent.click(screen.getByRole('link', { name: 'Privacy Policy' }));
      await waitFor(() => {
        expect(screen.getByText(/Placeholder Document Notice:/i)).toBeInTheDocument();
      });

      publicRender.unmount();

      // When authenticated, PublicLayout shows Open Dashboard instead of Sign In / Get Started
      mockIsAuthenticated = true;
      const authHeaderRender = render(
        <MotionConfig reducedMotion="user">
          <MemoryRouter initialEntries={['/about']}>
            <PublicLayout>
              <AboutPage />
            </PublicLayout>
          </MemoryRouter>
        </MotionConfig>
      );
      const header = screen.getByRole('banner');
      expect(within(header).getByRole('link', { name: /Open Dashboard/i })).toHaveAttribute('href', '/');
      expect(within(header).queryByRole('link', { name: 'Sign In' })).not.toBeInTheDocument();
      authHeaderRender.unmount();
    } finally {
      mockIsAuthenticated = true;
    }
  });

  it('renders PricingPage dynamically from public SubscriptionPlan API and preselects RegisterPage from plan CTA', async () => {
    mockIsAuthenticated = false;
    try {
      const pricingRender = render(
        <MotionConfig reducedMotion="user">
          <MemoryRouter initialEntries={['/pricing']}>
            <Routes>
              <Route
                path="/pricing"
                element={
                  <PublicLayout>
                    <PricingPage />
                  </PublicLayout>
                }
              />
              <Route element={<AuthLayoutShell />}>
                <Route path="/register" element={<RegisterPage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </MotionConfig>
      );

      // Default tab is Business
      await waitFor(() => {
        expect(screen.getAllByText('Business Growth').length).toBeGreaterThanOrEqual(1);
      });
      expect(mockListPublicPlans).toHaveBeenCalledWith('business');
      expect(screen.getByText('Recommended')).toBeInTheDocument();
      expect(screen.getByText('INR 1,999')).toBeInTheDocument();

      // Toggle billing cycle Monthly -> Yearly when DB metadata provides both
      fireEvent.click(screen.getByRole('button', { name: /^Yearly$/i }));
      expect(screen.getByText('INR 19,990')).toBeInTheDocument();

      // Switch to Personal tab -> re-fetches individual plans (unconfigured price renders Configured on Setup)
      fireEvent.click(screen.getByRole('tab', { name: /Personal/i }));
      await waitFor(() => {
        expect(screen.getAllByText('Personal Standard').length).toBeGreaterThanOrEqual(1);
      });
      expect(mockListPublicPlans).toHaveBeenCalledWith('individual');
      expect(screen.getByText('Configured on Setup')).toBeInTheDocument();

      // Switch back to Business and click plan CTA -> navigates to /register?accountType=business&plan=growth
      fireEvent.click(screen.getByRole('tab', { name: /Business/i }));
      await waitFor(() => {
        expect(screen.getAllByText('Business Growth').length).toBeGreaterThanOrEqual(1);
      });
      const planLinks = screen.getAllByRole('link', { name: /Start Subscription/i });
      const registerCta = planLinks.find(
        (el) => el.getAttribute('href') === '/register?accountType=business&plan=growth'
      );
      expect(registerCta).toBeDefined();

      fireEvent.click(registerCta!);
      await waitFor(() => {
        expect(screen.getByText(/Plan: growth/i)).toBeInTheDocument();
      });
      // Company/Organization field from business accountType preselection is visible
      expect(screen.getByPlaceholderText('finance@company.com')).toBeInTheDocument();

      pricingRender.unmount();
    } finally {
      mockIsAuthenticated = true;
    }
  });
});
