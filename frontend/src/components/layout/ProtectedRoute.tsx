import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { AppBootLoader } from '../ui/Loaders';
import { ForbiddenPage } from '../ui/ErrorPages';
import { ForcedPasswordChangeScreen } from '../auth/ForcedPasswordChangeScreen';

export const ProtectedRoute: React.FC<{ permission?: string | string[] }> = ({ permission }) => {
  const { user, isAuthenticated, isLoading, hasPermission } = useAuth();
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

  if (permission && !hasPermission(permission)) {
    return <ForbiddenPage />;
  }

  return <Outlet />;
};

export const GuestRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <AppBootLoader />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
};
