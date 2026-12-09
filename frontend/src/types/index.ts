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
  };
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
