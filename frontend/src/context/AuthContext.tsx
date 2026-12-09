import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authService } from '../api/services';
import {
  setAuthToken,
  setRefreshToken,
  setActiveOrganizationHeader,
  extractErrorMessage,
} from '../api/client';
import {
  AuthSessionData,
  EffectiveAccess,
  OrganizationSummary,
  UserSummary,
  WorkspaceType,
} from '../types';

interface AuthContextValue {
  user: UserSummary | null;
  organizations: AuthSessionData['organizations'];
  activeOrganizationId: string | null;
  activeOrganization: OrganizationSummary | null;
  activeWorkspaceType: WorkspaceType | null;
  access: EffectiveAccess | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    organizationName?: string;
  }) => Promise<void>;
  loginWithAccessToken: (token: string, refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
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

  const refreshProfile = useCallback(async () => {
    try {
      const resp = await authService.me();
      const data = resp.data.data as AuthSessionData;
      if (data.activeOrganizationId) {
        setActiveOrganizationHeader(data.activeOrganizationId);
      } else {
        setActiveOrganizationHeader(null);
      }
      setSession(data);
    } catch {
      setAuthToken(null);
      setRefreshToken(null);
      setSession(null);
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
      applySession(resp.data.data as AuthSessionData, rememberMe);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Invalid credentials'));
    }
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    organizationName?: string;
  }) => {
    try {
      const resp = await authService.register(payload);
      applySession(resp.data.data as AuthSessionData, false);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Registration failed'));
    }
  };

  const loginWithAccessToken = async (token: string, refreshToken?: string) => {
    setAuthToken(token, true);
    if (refreshToken) setRefreshToken(refreshToken, true);
    await refreshProfile();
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
      sessionStorage.removeItem('rememberMe');
      setSession(null);
    }
  };

  const switchOrganization = async (orgId: string) => {
    setActiveOrganizationHeader(orgId);
    await refreshProfile();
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
        access: session?.access || null,
        isAuthenticated: !!session?.user,
        isLoading,
        login,
        register,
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
