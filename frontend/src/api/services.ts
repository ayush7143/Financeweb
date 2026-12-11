import { apiClient, getStoredRefreshToken } from './client';
import { RegisterPayload, WorkspaceOnboardingPayload } from '../types';

export const authService = {
  config: () => apiClient.get('/auth/config'),
  login: (payload: { email: string; password: string }) => apiClient.post('/auth/login', payload),
  googleToken: (idToken: string) => apiClient.post('/auth/google/token', { idToken }),
  register: (payload: RegisterPayload) => apiClient.post('/auth/register', payload),
  completeWorkspaceOnboarding: (payload: WorkspaceOnboardingPayload) =>
    apiClient.post('/auth/onboarding/workspace', payload),
  logout: () =>
    apiClient.post('/auth/logout', { refreshToken: getStoredRefreshToken() }),
  me: () => apiClient.get('/auth/me'),
  switchWorkspace: (payload: { organizationId: string; setDefault?: boolean }) =>
    apiClient.post('/auth/switch-workspace', payload),
  updateProfile: (payload: {
    name?: string;
    phoneNumber?: string;
    avatarUrl?: string;
    profileImageUrl?: string;
  }) => apiClient.put('/auth/profile', payload),
  uploadProfilePhoto: (file: File, onProgress?: (percent: number) => void) => {
    const fd = new FormData();
    fd.append('photo', file);
    return apiClient.post('/auth/profile/photo', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
        }
      },
    });
  },
  removeProfilePhoto: () => apiClient.delete('/auth/profile/photo'),
  changePassword: (payload: { currentPassword?: string; newPassword: string }) =>
    apiClient.post('/auth/change-password', payload),
  forgotPassword: (email: string) => apiClient.post('/auth/forgot-password', { email }),
  resetPassword: (payload: { token: string; newPassword: string }) =>
    apiClient.post('/auth/reset-password', payload),
  getSessions: () => apiClient.get('/auth/sessions'),
  revokeSession: (id: string) => apiClient.delete(`/auth/sessions/${id}`),
  revokeOtherSessions: () =>
    apiClient.post('/auth/sessions/revoke-others', { refreshToken: getStoredRefreshToken() }),
  getLoginHistory: () => apiClient.get('/auth/login-history'),
};

export const organizationService = {
  list: () => apiClient.get('/organizations'),
  platformOverview: () => apiClient.get('/organizations/platform/overview'),
  platformDirectory: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    workspaceType?: 'all' | 'company' | 'personal';
    status?: 'all' | 'active' | 'suspended';
    plan?: string;
    subscriptionStatus?: string;
    sortBy?: 'createdAt' | 'name' | 'status' | 'expiresAt';
    sortOrder?: 'asc' | 'desc';
  }) => apiClient.get('/organizations/platform/directory', { params }),
  details: (id: string) => apiClient.get(`/organizations/${id}/details`),
  create: (payload: Record<string, unknown>) => apiClient.post('/organizations', payload),
  get: (id: string) => apiClient.get(`/organizations/${id}`),
  update: (id: string, payload: Record<string, unknown>) =>
    apiClient.put(`/organizations/${id}`, payload),
  uploadLogo: (id: string, file: File, onProgress?: (percent: number) => void) => {
    const fd = new FormData();
    fd.append('logo', file);
    return apiClient.post(`/organizations/${id}/logo`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
        }
      },
    });
  },
  removeLogo: (id: string) => apiClient.delete(`/organizations/${id}/logo`),
  updateStatus: (
    id: string,
    payload: { status: 'active' | 'suspended'; reason: string; confirmName: string }
  ) => apiClient.patch(`/organizations/${id}/status`, payload),
  updateSubscription: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/organizations/${id}/subscription`, payload),
};

export const subscriptionService = {
  listPublicPlans: (workspaceType?: 'individual' | 'business') =>
    apiClient.get('/subscriptions/public/plans', {
      params: workspaceType ? { workspaceType } : undefined,
    }),
  listPlans: (params?: { workspaceType?: 'individual' | 'business'; includeInactive?: boolean }) =>
    apiClient.get('/subscriptions/plans', { params }),
  createPlan: (payload: Record<string, unknown>) =>
    apiClient.post('/subscriptions/plans', payload),
  updatePlan: (id: string, payload: Record<string, unknown>) =>
    apiClient.put(`/subscriptions/plans/${id}`, payload),
  updatePlanStatus: (
    id: string,
    payload: { isActive: boolean; replacementPlanId?: string; replacementPlanCode?: string }
  ) => apiClient.patch(`/subscriptions/plans/${id}/status`, payload),
  getCurrent: () => apiClient.get('/subscriptions/current'),
  getWorkspaceSubscription: (orgId: string) => apiClient.get(`/subscriptions/workspaces/${orgId}`),
  updateWorkspaceSubscription: (orgId: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/subscriptions/workspaces/${orgId}`, payload),
};

export const userService = {
  list: () => apiClient.get('/users'),
  stats: () => apiClient.get('/users/stats'),
  create: (payload: Record<string, unknown>) => apiClient.post('/users', payload),
  update: (userId: string, payload: Record<string, unknown>) => apiClient.put(`/users/${userId}`, payload),
  updateStatus: (userId: string, status: 'active' | 'suspended') =>
    apiClient.patch(`/users/${userId}/status`, { status }),
  remove: (userId: string) => apiClient.delete(`/users/${userId}`),
  initiatePasswordReset: (
    userId: string,
    payload: {
      mode: 'reset_link' | 'temporary_password';
      expiresInHours?: number;
      forceChangeOnNextLogin?: boolean;
      revokeSessions?: boolean;
      reason?: string;
    }
  ) => apiClient.post(`/users/${userId}/password-reset`, payload),
  forcePasswordReset: (
    userId: string,
    payload: { required: boolean; revokeSessions?: boolean; reason?: string }
  ) => apiClient.post(`/users/${userId}/force-password-reset`, payload),
  revokeSessions: (userId: string) => apiClient.post(`/users/${userId}/revoke-sessions`),
  passwordHistory: (userId: string) => apiClient.get(`/users/${userId}/password-history`),
};

export const rbacService = {
  permissions: () => apiClient.get('/rbac/permissions'),
  roles: () => apiClient.get('/rbac/roles'),
  createRole: (payload: Record<string, unknown>) => apiClient.post('/rbac/roles', payload),
  duplicateRole: (roleId: string, payload?: { name?: string }) =>
    apiClient.post(`/rbac/roles/${roleId}/duplicate`, payload || {}),
  updateRole: (roleId: string, payload: Record<string, unknown>) =>
    apiClient.put(`/rbac/roles/${roleId}`, payload),
  deleteRole: (roleId: string) => apiClient.delete(`/rbac/roles/${roleId}`),
  assignments: () => apiClient.get('/rbac/assignments'),
  assignUserRoles: (userId: string, payload: Record<string, unknown>) =>
    apiClient.put(`/rbac/assignments/${userId}`, payload),
  history: (params?: Record<string, unknown>) => apiClient.get('/rbac/history', { params }),
};

export const dashboardService = {
  summary: (params?: Record<string, unknown>) => apiClient.get('/dashboard/summary', { params }),
};

export const expenseService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/expenses', { params }),
  get: (id: string) => apiClient.get(`/expenses/${id}`),
  create: (payload: Record<string, unknown>) => apiClient.post('/expenses', payload),
  update: (id: string, payload: Record<string, unknown>) => apiClient.put(`/expenses/${id}`, payload),
  submit: (id: string) => apiClient.post(`/expenses/${id}/submit`),
  approve: (id: string) => apiClient.post(`/expenses/${id}/approve`),
  reject: (id: string, reason: string) => apiClient.post(`/expenses/${id}/reject`, { reason }),
  delete: (id: string) => apiClient.delete(`/expenses/${id}`),
  uploadAttachments: (id: string, formData: FormData) =>
    apiClient.post(`/expenses/${id}/attachments`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
};

export const vendorService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/vendors', { params }),
  get: (id: string) => apiClient.get(`/vendors/${id}`),
  create: (payload: Record<string, unknown>) => apiClient.post('/vendors', payload),
  update: (id: string, payload: Record<string, unknown>) => apiClient.put(`/vendors/${id}`, payload),
  delete: (id: string) => apiClient.delete(`/vendors/${id}`),
  downloadTemplate: () => apiClient.get('/vendors/bulk-template', { responseType: 'blob' }),
  bulkUpload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiClient.post('/vendors/bulk-upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

export const employeeService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/employees', { params }),
  create: (payload: Record<string, unknown>) => apiClient.post('/employees', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    apiClient.put(`/employees/${id}`, payload),
  delete: (id: string) => apiClient.delete(`/employees/${id}`),
  downloadTemplate: () => apiClient.get('/employees/bulk-template', { responseType: 'blob' }),
  bulkUpload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiClient.post('/employees/bulk-upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};

export const payrollService = {
  listRuns: () => apiClient.get('/payroll/runs'),
  myPayslips: () => apiClient.get('/payroll/my-payslips'),
  getRun: (id: string) => apiClient.get(`/payroll/runs/${id}`),
  createRun: (payload: Record<string, unknown>) => apiClient.post('/payroll/runs', payload),
  approveRun: (id: string) => apiClient.post(`/payroll/runs/${id}/approve`),
  disburseRun: (id: string, payload: Record<string, unknown>) =>
    apiClient.post(`/payroll/runs/${id}/disburse`, payload),
};

export const invoiceService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/invoices', { params }),
  create: (payload: Record<string, unknown>) => apiClient.post('/invoices', payload),
  updateStatus: (id: string, status: string) => apiClient.patch(`/invoices/${id}/status`, { status }),
  delete: (id: string) => apiClient.delete(`/invoices/${id}`),
  downloadPdf: (id: string) => apiClient.get(`/invoices/${id}/pdf`, { responseType: 'blob' }),
};

export const paymentService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/payments', { params }),
  create: (payload: Record<string, unknown>, idempotencyKey?: string) =>
    apiClient.post('/payments', payload, {
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),
  reconcile: (id: string, reconciled: boolean) =>
    apiClient.patch(`/payments/${id}/reconcile`, { reconciled }),
  retry: (id: string) => apiClient.patch(`/payments/${id}/retry`),
};

export const incomeService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/income', { params }),
  create: (payload: Record<string, unknown>) => apiClient.post('/income', payload),
  update: (id: string, payload: Record<string, unknown>) => apiClient.put(`/income/${id}`, payload),
  delete: (id: string) => apiClient.delete(`/income/${id}`),
};

export const taxService = {
  calculate: (payload: Record<string, unknown>) => apiClient.post('/tax/calculate', payload),
  summary: (params?: Record<string, unknown>) => apiClient.get('/tax/summary', { params }),
};

export const budgetService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/budgets', { params }),
  create: (payload: Record<string, unknown>) => apiClient.post('/budgets', payload),
  update: (id: string, payload: Record<string, unknown>) => apiClient.put(`/budgets/${id}`, payload),
  delete: (id: string) => apiClient.delete(`/budgets/${id}`),
};

export const approvalService = {
  listWorkflows: () => apiClient.get('/approvals/workflows'),
  createWorkflow: (payload: Record<string, unknown>) =>
    apiClient.post('/approvals/workflows', payload),
  listRequests: (params?: Record<string, unknown>) =>
    apiClient.get('/approvals/requests', { params }),
  decide: (id: string, payload: { decision: 'approve' | 'reject'; comment?: string }) =>
    apiClient.post(`/approvals/requests/${id}/decide`, payload),
};

export const reportService = {
  get: (reportType: string, params?: Record<string, unknown>) =>
    apiClient.get(`/reports/${reportType}`, { params }),
  exportFile: (reportType: string, format: 'csv' | 'xlsx' | 'pdf', params?: Record<string, unknown>) =>
    apiClient.get(`/reports/${reportType}/export`, {
      params: { ...params, format },
      responseType: 'blob',
    }),
};

export const auditService = {
  list: (params?: Record<string, unknown>) => apiClient.get('/audit-logs', { params }),
  loginHistory: (params?: Record<string, unknown>) =>
    apiClient.get('/audit-logs/login-history', { params }),
  userActivity: (params?: Record<string, unknown>) =>
    apiClient.get('/audit-logs/user-activity', { params }),
  exportCsv: () => apiClient.get('/audit-logs/export', { responseType: 'blob' }),
};

export const notificationService = {
  list: () => apiClient.get('/notifications'),
  getPreferences: () => apiClient.get('/notifications/preferences'),
  updatePreferences: (payload: Record<string, boolean>) =>
    apiClient.put('/notifications/preferences', payload),
  markRead: (id: string) => apiClient.patch(`/notifications/${id}/read`),
  markAllRead: () => apiClient.patch('/notifications/read-all'),
};

export const accountingService = {
  accounts: () => apiClient.get('/accounting/accounts'),
  createAccount: (payload: Record<string, unknown>) => apiClient.post('/accounting/accounts', payload),
  journals: (params?: Record<string, unknown>) => apiClient.get('/accounting/journals', { params }),
  postJournal: (payload: Record<string, unknown>) => apiClient.post('/accounting/journals', payload),
  reverseJournal: (id: string, reason: string) =>
    apiClient.post(`/accounting/journals/${id}/reverse`, { reason }),
  ledger: (params?: Record<string, unknown>) => apiClient.get('/accounting/ledger', { params }),
  trialBalance: (params?: Record<string, unknown>) =>
    apiClient.get('/accounting/trial-balance', { params }),
  balanceSheet: (params?: Record<string, unknown>) =>
    apiClient.get('/accounting/balance-sheet', { params }),
};

export const automationService = {
  listRecurring: () => apiClient.get('/automation/recurring'),
  createRecurring: (payload: Record<string, unknown>) =>
    apiClient.post('/automation/recurring', payload),
  deleteRecurring: (id: string) => apiClient.delete(`/automation/recurring/${id}`),
  runDue: () => apiClient.post('/automation/run-due'),
};

export const settingsService = {
  currencies: () => apiClient.get('/settings/currencies'),
  list: () => apiClient.get('/settings'),
  save: (payload: { scope: 'organization' | 'global'; key: string; value: unknown }) =>
    apiClient.put('/settings', payload),
};

export const aiService = {
  forecast: (months = 3) => apiClient.get('/ai/forecast', { params: { months } }),
  ask: (message: string) => apiClient.post('/ai/ask', { message }),
};

export const excelService = {
  upload: (formData: FormData) =>
    apiClient.post('/excel/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
};
