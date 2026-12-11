import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Outlet, useLocation, useOutlet } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AppShell } from './components/layout/AppShell';
import { AuthLayoutShell } from './components/auth/AuthSplitLayout';
import { ProtectedRoute, GuestRoute } from './components/layout/ProtectedRoute';
import { PublicLayout } from './components/public/PublicLayout';
import { AppBootLoader, DashboardSkeleton } from './components/ui/Loaders';
import { AppErrorBoundary, NotFoundPage } from './components/ui/ErrorPages';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

const WorkspaceOnboardingPage = lazy(() =>
  import('./pages/WorkspaceOnboardingPage').then((m) => ({ default: m.WorkspaceOnboardingPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/AuthRecoveryPages').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/AuthRecoveryPages').then((m) => ({ default: m.ResetPasswordPage }))
);
const AuthSuccessPage = lazy(() =>
  import('./pages/AuthRecoveryPages').then((m) => ({ default: m.AuthSuccessPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ExpensesPage = lazy(() =>
  import('./pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage }))
);
const VendorsPage = lazy(() =>
  import('./pages/VendorsPage').then((m) => ({ default: m.VendorsPage }))
);
const EmployeesPage = lazy(() =>
  import('./pages/EmployeesPage').then((m) => ({ default: m.EmployeesPage }))
);
const PayrollPage = lazy(() =>
  import('./pages/PayrollPage').then((m) => ({ default: m.PayrollPage }))
);
const PaymentsPage = lazy(() =>
  import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage }))
);
const InvoicesPage = lazy(() =>
  import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage }))
);
const AccountingPage = lazy(() =>
  import('./pages/AccountingPage').then((m) => ({ default: m.AccountingPage }))
);
const BudgetsIncomePage = lazy(() =>
  import('./pages/BudgetsIncomePage').then((m) => ({ default: m.BudgetsIncomePage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const ApprovalsPage = lazy(() =>
  import('./pages/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const RolesPage = lazy(() => import('./pages/RolesPage').then((m) => ({ default: m.RolesPage })));
const OrganizationsPage = lazy(() =>
  import('./pages/OrganizationsPage').then((m) => ({ default: m.OrganizationsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const HomePage = lazy(() =>
  import('./pages/public/HomePage').then((m) => ({ default: m.HomePage }))
);
const FeaturesPage = lazy(() =>
  import('./pages/public/FeaturesPage').then((m) => ({ default: m.FeaturesPage }))
);
const PricingPage = lazy(() =>
  import('./pages/public/PricingPage').then((m) => ({ default: m.PricingPage }))
);
const AboutPage = lazy(() =>
  import('./pages/public/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ContactPage = lazy(() =>
  import('./pages/public/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/public/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsOfServicePage = lazy(() =>
  import('./pages/public/LegalPages').then((m) => ({ default: m.TermsOfServicePage }))
);

const ConditionalPublicShell: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  const outlet = useOutlet();

  if (location.pathname === '/' && (isLoading || isAuthenticated)) {
    return outlet;
  }
  return <PublicLayout>{outlet}</PublicLayout>;
};

const RootHomeEntry: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return <AppBootLoader />;
  }
  if (!isAuthenticated) {
    return <HomePage />;
  }
  return <Outlet />;
};

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <AppErrorBoundary>
        <BrowserRouter>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider>
                <Suspense
                  fallback={
                    <div className="min-h-screen p-8 bg-slate-50 dark:bg-slate-950">
                      <DashboardSkeleton />
                    </div>
                  }
                >
              <Routes>
                <Route element={<AuthLayoutShell />}>
                  <Route
                    path="/login"
                    element={
                      <GuestRoute>
                        <LoginPage />
                      </GuestRoute>
                    }
                  />
                  <Route
                    path="/register"
                    element={
                      <GuestRoute>
                        <RegisterPage />
                      </GuestRoute>
                    }
                  />
                  <Route
                    path="/forgot-password"
                    element={
                      <GuestRoute>
                        <ForgotPasswordPage />
                      </GuestRoute>
                    }
                  />
                  <Route
                    path="/reset-password"
                    element={
                      <GuestRoute>
                        <ResetPasswordPage />
                      </GuestRoute>
                    }
                  />
                  <Route element={<ProtectedRoute allowOnboarding />}>
                    <Route path="/onboarding/workspace" element={<WorkspaceOnboardingPage />} />
                  </Route>
                </Route>
                <Route path="/auth-success" element={<AuthSuccessPage />} />

                {/* Public Website Routes & Root Entry (shared PublicLayout for smooth transitions) */}
                <Route element={<ConditionalPublicShell />}>
                  <Route path="/" element={<RootHomeEntry />}>
                    <Route element={<ProtectedRoute />}>
                      <Route element={<AppShell />}>
                        <Route element={<ProtectedRoute permission="dashboard:read" />}>
                          <Route index element={<DashboardPage />} />
                        </Route>
                      </Route>
                    </Route>
                  </Route>
                  <Route path="/features" element={<FeaturesPage />} />
                  <Route path="/pricing" element={<PricingPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/contact" element={<ContactPage />} />
                  <Route path="/privacy" element={<PrivacyPolicyPage />} />
                  <Route path="/terms" element={<TermsOfServicePage />} />
                </Route>

                <Route element={<ProtectedRoute />}>
                  <Route element={<AppShell />}>
                    <Route element={<ProtectedRoute permission="expenses:read" />}>
                      <Route path="expenses" element={<ExpensesPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="vendors:read" workspace="company" />}>
                      <Route path="vendors" element={<VendorsPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="employees:read" workspace="company" />}>
                      <Route path="employees" element={<EmployeesPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="payroll:read" workspace="company" />}>
                      <Route path="payroll" element={<PayrollPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="payments:read" workspace="company" />}>
                      <Route path="payments" element={<PaymentsPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="invoices:read" workspace="company" />}>
                      <Route path="invoices" element={<InvoicesPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="accounting:read" workspace="company" />}>
                      <Route path="accounting" element={<AccountingPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission={['budgets:read', 'income:read']} />}>
                      <Route path="budgets" element={<BudgetsIncomePage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="reports:read" />}>
                      <Route path="reports" element={<ReportsPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="approvals:read" workspace="company" />}>
                      <Route path="approvals" element={<ApprovalsPage />} />
                    </Route>
                    <Route
                      element={
                        <ProtectedRoute
                          workspace="company"
                          permission={[
                            'audit.security.read',
                            'audit.login.read',
                            'audit.activity.read',
                            'audit:read',
                          ]}
                        />
                      }
                    >
                      <Route path="audit-logs" element={<AuditLogsPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="users:read" workspace="company" />}>
                      <Route path="users" element={<UsersPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="roles:read" workspace="company" />}>
                      <Route path="roles" element={<RolesPage />} />
                    </Route>
                    <Route element={<ProtectedRoute permission="organizations:read" workspace="company" />}>
                      <Route path="organizations" element={<OrganizationsPage />} />
                    </Route>
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
      </AppErrorBoundary>
    </MotionConfig>
  );
};

export default App;
