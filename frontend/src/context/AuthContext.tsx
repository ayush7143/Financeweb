import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../api/services';
import {
  setAuthToken,
  setRefreshToken,
  setActiveOrganizationHeader,
  extractErrorMessage,
} from '../api/client';
import { saveRememberedAccount } from '../utils/rememberedAccounts';
import {
  AuthSessionData,
  EffectiveAccess,
  OrganizationSummary,
  RegisterPayload,
  ResolvedSubscriptionSummary,
  UserSummary,
  WorkspaceOnboardingPayload,
  WorkspaceType,
} from '../types';

const WORKSPACE_CACHE_PREFIXES = ['fincore.workspace.', 'fincore.cache.', 'fincore.dashboard.'];

export function clearWorkspaceSpecificCaches(): void {
  try {
    for (const store of [sessionStorage, localStorage]) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key && WORKSPACE_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => store.removeItem(k));
    }
  } catch {
    // ignore storage access issues
  }
}

interface AuthContextValue {
  user: UserSummary | null;
  organizations: AuthSessionData['organizations'];
  activeOrganizationId: string | null;
  activeOrganization: OrganizationSummary | null;
  activeWorkspaceType: WorkspaceType | null;
  subscription?: ResolvedSubscriptionSummary | null;
  needsWorkspaceOnboarding?: boolean;
  access: EffectiveAccess | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  completeWorkspaceOnboarding?: (payload: WorkspaceOnboardingPayload) => Promise<void>;
  loginWithAccessToken: (token: string, refreshToken?: string) => Promise<AuthSessionData | null>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string, setDefault?: boolean) => Promise<AuthSessionData | void>;
  refreshProfile: () => Promise<AuthSessionData | null>;
  hasPermission: (perm: string | string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const applySession = useCallback((data: AuthSessionData, rememberMe = false) => {
    if (rememberMe) {
      sessionStorage.setItem('rememberMe', 'true');
    } else {
      sessionStorage.removeItem('rememberMe');
    }
    if (data.accessToken) setAuthToken(data.accessToken, rememberMe);
    if (data.refreshToken) setRefreshToken(data.refreshToken, rememberMe);
    if (data.activeOrganizationId) {
      setActiveOrganizationHeader(data.activeOrganizationId);
    } else {
      setActiveOrganizationHeader(null);
    }
    setSession(data);
  }, []);

  const refreshProfile = useCallback(async (): Promise<AuthSessionData | null> => {
    try {
      const resp = await authService.me();
      const data = resp.data.data as AuthSessionData;
      if (data.activeOrganizationId) {
        setActiveOrganizationHeader(data.activeOrganizationId);
      } else {
        setActiveOrganizationHeader(null);
      }
      setSession(data);
      return data;
    } catch {
      setAuthToken(null);
      setRefreshToken(null);
      setSession(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      const token = sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken');
      if (token) {
        setAuthToken(token);
        await refreshProfile();
      }
      setIsLoading(false);
    };
    init();

    const onUnauthorized = () => {
      setSession(null);
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, [refreshProfile]);

  const login = async (email: string, password: string, rememberMe = false) => {
    try {
      const resp = await authService.login({ email, password });
      const data = resp.data.data as AuthSessionData;
      applySession(data, rememberMe);
      if (rememberMe && data?.user?.email) {
        saveRememberedAccount({
          email: data.user.email,
          name: data.user.name,
          profileImageUrl: data.user.profileImageUrl || data.user.avatarUrl,
          accountType: data.user.primaryAccountType,
        });
      }
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Invalid credentials'));
    }
  };

  const register = async (payload: RegisterPayload) => {
    try {
      const resp = await authService.register(payload);
      applySession(resp.data.data as AuthSessionData, false);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Registration failed'));
    }
  };

  const completeWorkspaceOnboarding = async (payload: WorkspaceOnboardingPayload) => {
    try {
      const resp = await authService.completeWorkspaceOnboarding(payload);
      applySession(resp.data.data as AuthSessionData, true);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to provision workspace'));
    }
  };

  const loginWithAccessToken = async (
    token: string,
    refreshToken?: string
  ): Promise<AuthSessionData | null> => {
    setAuthToken(token, true);
    if (refreshToken) setRefreshToken(refreshToken, true);
    const profile = await refreshProfile();
    if (profile?.user?.email) {
      saveRememberedAccount({
        email: profile.user.email,
        name: profile.user.name,
        profileImageUrl: profile.user.profileImageUrl || profile.user.avatarUrl,
        accountType: profile.user.primaryAccountType,
      });
    }
    return profile;
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch {
      // ignore
    } finally {
      setAuthToken(null);
      setRefreshToken(null);
      setActiveOrganizationHeader(null);
      clearWorkspaceSpecificCaches();
      sessionStorage.removeItem('rememberMe');
      setSession(null);
    }
  };

  const switchOrganization = async (orgId: string, setDefault = false): Promise<AuthSessionData> => {
    try {
      const resp = await authService.switchWorkspace({ organizationId: orgId, setDefault });
      const data = resp.data.data as AuthSessionData;
      clearWorkspaceSpecificCaches();
      setActiveOrganizationHeader(data.activeOrganizationId || null);
      setSession(data);
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to switch workspace'));
    }
  };

  const hasPermission = useCallback(
    (perm: string | string[]) => {
      if (!session?.access) return false;
      if (session.access.isSuperAdmin) return true;
      const list = Array.isArray(perm) ? perm : [perm];
      return list.some((p) => session.access.permissions.includes(p));
    },
    [session]
  );

  const activeOrganization =
    session?.organizations.find((o) => o.organization._id === session.activeOrganizationId)
      ?.organization || null;

  const activeWorkspaceType: WorkspaceType | null =
    session?.activeWorkspaceType ??
    activeOrganization?.workspaceType ??
    (activeOrganization ? 'company' : session?.user?.isSuperAdmin ? 'company' : null);

  return (
    <AuthContext.Provider
      value={{
        user: session?.user || null,
        organizations: session?.organizations || [],
        activeOrganizationId: session?.activeOrganizationId || null,
        activeOrganization,
        activeWorkspaceType,
        subscription: session?.subscription || null,
        needsWorkspaceOnboarding: Boolean(session?.needsWorkspaceOnboarding),
        access: session?.access || null,
        isAuthenticated: !!session?.user,
        isLoading,
        login,
        register,
        completeWorkspaceOnboarding,
        loginWithAccessToken,
        logout,
        switchOrganization,
        refreshProfile,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
