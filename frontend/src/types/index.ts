export interface UserSummary {
  id: string;
  name: string;
  email: string;
  isSuperAdmin: boolean;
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
  status: 'active' | 'suspended';
  defaultCurrency: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  fiscalYearStartMonth?: number;
  subscription?: {
    plan: 'starter' | 'growth' | 'enterprise';
    status: string;
    maxUsers: number;
    licenseKey: string;
    expiresAt?: string;
  };
}

export interface EffectiveAccess {
  isSuperAdmin: boolean;
  roleSlugs: string[];
  roleNames: string[];
  permissions: string[];
  department?: string;
  isOwnScopedOnly: boolean;
}

export interface AuthSessionData {
  user: UserSummary;
  activeOrganizationId: string | null;
  organizations: Array<{
    organization: OrganizationSummary;
    roles: Array<{ _id: string; name: string; slug: string }>;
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
