export type WorkspaceType = 'company' | 'personal';
export type AccountType = 'individual' | 'business';

export interface CompanyOnboardingFields {
  organizationName: string;
  businessEmail?: string;
  contactPerson?: string;
  phone?: string;
  country?: string;
  businessType?: string;
  gstin?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

export interface RegisterPayload extends Partial<CompanyOnboardingFields> {
  accountType: AccountType;
  name: string;
  email: string;
  password: string;
}

export interface WorkspaceOnboardingPayload extends Partial<CompanyOnboardingFields> {
  accountType: AccountType;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  primaryAccountType?: 'individual' | 'business';
  onboardingCompleted?: boolean;
  status: 'active' | 'suspended' | 'invited';
  phoneNumber?: string;
  avatarUrl?: string;
  profileImageUrl?: string;
  authProvider?: 'local' | 'google';
  lastLoginAt?: string;
  mustChangePassword?: boolean;
  passwordUpdatedAt?: string | null;
  temporaryPasswordExpiresAt?: string | null;
  lastPasswordResetAt?: string | null;
}

export interface OrganizationSummary {
  _id: string;
  name: string;
  slug: string;
  workspaceType?: WorkspaceType;
  ownerUserId?: string | null;
  planId?: string | null;
  status: 'active' | 'suspended';
  defaultCurrency: string;
  logoUrl?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  fiscalYearStartMonth?: number;
  subscription?: {
    plan: string;
    status: string;
    maxUsers: number;
    licenseKey: string;
    expiresAt?: string;
    customLimits?: {
      maxUsers?: number | null;
      maxEmployees?: number | null;
      maxMonthlyTransactions?: number | null;
      storageQuotaMb?: number | null;
    };
    lastRenewedAt?: string;
    notes?: string;
  };
}

export interface SubscriptionLimits {
  maxUsers: number;
  maxEmployees: number;
  maxMonthlyTransactions: number | null;
  storageQuotaMb: number;
}

export interface PublicPlanPricingSummary {
  isConfigured: boolean;
  isFree: boolean;
  currency: string | null;
  price: number | null;
  monthlyPrice: number | null;
  yearlyPrice: number | null;
  billingPeriod: 'monthly' | 'yearly' | null;
}

export interface PublicSubscriptionPlanSummary {
  id: string;
  code: string;
  name: string;
  workspaceType: AccountType;
  description: string;
  features: string[];
  enabledModules: string[];
  limits: SubscriptionLimits;
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  isDefault: boolean;
  recommended: boolean;
  sortOrder: number;
  pricing: PublicPlanPricingSummary;
}

export interface SubscriptionPlanSummary {
  _id: string;
  code: string;
  name: string;
  workspaceType: AccountType;
  description?: string;
  features: string[];
  enabledModules: string[];
  limits: SubscriptionLimits;
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  metadata?: Record<string, unknown>;
}

export interface ResolvedSubscriptionSummary {
  planId: string | null;
  planCode: string;
  planName: string;
  planWorkspaceType: AccountType;
  orgWorkspaceType: WorkspaceType;
  rawStatus: 'active' | 'trial' | 'suspended' | 'expired';
  effectiveStatus: 'active' | 'trial' | 'suspended' | 'expired';
  renewalStatus: 'active' | 'trial' | 'expiring_soon' | 'expired' | 'suspended';
  isExpired: boolean;
  isExpiringSoon: boolean;
  isWriteBlocked: boolean;
  expiresAt: string | null;
  lastRenewedAt: string | null;
  daysRemaining: number | null;
  licenseKey: string;
  planDefaults: SubscriptionLimits;
  overrides: {
    maxUsers: number | null;
    maxEmployees: number | null;
    maxMonthlyTransactions: number | null;
    storageQuotaMb: number | null;
  };
  effectiveLimits: SubscriptionLimits;
  enabledModules: string[];
  features: string[];
  rbacFeatures: {
    customRoles: boolean;
    auditLogs: boolean;
    multiStageApprovals: boolean;
    advancedReporting: boolean;
  };
  notes?: string | null;
}

export interface WorkspaceUsageSummary {
  activeUsers: number;
  totalMembers: number;
  employees: number;
  monthlyTransactions: number;
}

export interface PlatformOverviewResponse {
  totals: {
    totalWorkspaces: number;
    activeWorkspaces: number;
    suspendedWorkspaces: number;
    companyWorkspaces: number;
    personalWorkspaces: number;
    activeMemberships: number;
    activeSubscriptions: number;
    trialSubscriptions: number;
    expiringSoonSubscriptions: number;
    expiredSubscriptions: number;
    suspendedSubscriptions: number;
  };
  planDistribution: Array<{
    planCode: string;
    planName: string;
    workspaceType: string;
    count: number;
  }>;
  growthTrend: Array<{
    month: string;
    label: string;
    company: number;
    personal: number;
    total: number;
  }>;
}

export interface PlatformDirectoryItem {
  _id: string;
  name: string;
  slug: string;
  workspaceType: WorkspaceType;
  status: 'active' | 'suspended';
  defaultCurrency: string;
  logoUrl?: string;
  gstin?: string;
  businessType?: string;
  createdAt?: string;
  primaryContact: {
    name: string;
    email: string;
  };
  memberCount: number;
  totalMembers: number;
  subscription: ResolvedSubscriptionSummary;
}

export interface OrganizationDetailsResponse {
  workspace: OrganizationSummary & {
    email?: string;
    contactPerson?: string;
    phone?: string;
    businessType?: string;
    createdAt?: string;
  };
  owner: {
    _id: string;
    name: string;
    email: string;
    status: string;
    primaryAccountType?: string;
    authProvider?: string;
    lastLoginAt?: string | null;
  } | null;
  members: Array<{
    membershipId: string;
    userId: string;
    name: string;
    email: string;
    userStatus: string;
    authProvider?: string;
    lastLoginAt?: string | null;
    membershipStatus: string;
    department?: string;
    isDefault: boolean;
    roles: Array<{ _id: string; name: string; slug: string }>;
  }>;
  subscription: ResolvedSubscriptionSummary;
  usage: WorkspaceUsageSummary;
  companyCounts: {
    vendors: number;
    invoices: number;
    payrollRuns: number;
  } | null;
  privacyNotice: string | null;
  recentAdminAudit: Array<{
    _id: string;
    action: string;
    module: string;
    userEmail?: string;
    recordRef?: string;
    previousValues?: Record<string, unknown>;
    newValues?: Record<string, unknown>;
    createdAt: string;
  }>;
}

export interface EffectiveAccess {
  isSuperAdmin: boolean;
  workspaceType?: WorkspaceType | 'platform' | null;
  roleSlugs: string[];
  roleNames: string[];
  permissions: string[];
  department?: string;
  isOwnScopedOnly: boolean;
}

export interface AuthSessionData {
  user: UserSummary;
  activeOrganizationId: string | null;
  activeWorkspaceType?: WorkspaceType | null;
  needsWorkspaceOnboarding?: boolean;
  subscription?: ResolvedSubscriptionSummary | null;
  organizations: Array<{
    organization: OrganizationSummary;
    roles: Array<{ _id: string; name: string; slug: string; workspaceScope?: string }>;
    department?: string;
    isDefault: boolean;
  }>;
  access: EffectiveAccess;
  accessToken?: string;
  refreshToken?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
