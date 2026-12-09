import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { AppBootLoader } from '../ui/Loaders';
import { ForbiddenPage } from '../ui/ErrorPages';
import { ForcedPasswordChangeScreen } from '../auth/ForcedPasswordChangeScreen';

import { WorkspaceType } from '../../types';

export const ProtectedRoute: React.FC<{
  permission?: string | string[];
  workspace?: WorkspaceType;
  allowOnboarding?: boolean;
}> = ({ permission, workspace, allowOnboarding = false }) => {
  const {
    user,
    activeWorkspaceType,
    activeOrganization,
    needsWorkspaceOnboarding,
    isAuthenticated,
    isLoading,
    hasPermission,
  } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AppBootLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user?.mustChangePassword) {
    return <ForcedPasswordChangeScreen />;
  }

  if (needsWorkspaceOnboarding && !allowOnboarding) {
    return <Navigate to="/onboarding/workspace" replace />;
  }

  if (allowOnboarding && !needsWorkspaceOnboarding) {
    return <Navigate to="/" replace />;
  }

  const currentWorkspace: WorkspaceType =
    activeWorkspaceType || activeOrganization?.workspaceType || 'company';

  if (workspace && currentWorkspace !== workspace) {
    return <ForbiddenPage />;
  }

  if (permission && !hasPermission(permission)) {
    return <ForbiddenPage />;
  }

  return <Outlet />;
};

export const GuestRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading, needsWorkspaceOnboarding } = useAuth();
  if (isLoading) return <AppBootLoader />;
  if (isAuthenticated) {
    return <Navigate to={needsWorkspaceOnboarding ? '/onboarding/workspace' : '/'} replace />;
  }
  return <>{children}</>;
};
