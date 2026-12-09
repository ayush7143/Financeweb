# FinCore Enterprise API Documentation (`/api/v1`)

All endpoints return a consistent JSON envelope:
- **Success**: `{ "success": true, "data": ..., "meta": { ... } }`
- **Error**: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

## Headers
- `Authorization: Bearer <accessToken>`
- `X-Organization-Id: <organizationId>` (selects active tenant workspace)
- `Idempotency-Key: <unique-key>` (supported on `POST /api/v1/payments`)

---

## Endpoints by Module

### Health
- `GET /api/v1/health` — Liveness probe
- `GET /api/v1/health/ready` — Readiness probe (verifies MongoDB connection)

### Auth & Sessions (`/api/v1/auth`)
- `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`
- `POST /forgot-password`, `POST /reset-password`
- `GET /me`, `PUT /profile`, `POST /change-password`
- `GET /sessions`, `DELETE /sessions/:sessionId`, `GET /login-history`
- `GET /google`, `GET /google/callback`

### Organizations & Users & RBAC
- `GET/POST /api/v1/organizations`, `GET/PUT/DELETE /api/v1/organizations/:id`, `PATCH /:id/status`, `PATCH /:id/subscription`
- `GET/POST /api/v1/users`, `GET /users/stats`, `PATCH /users/:userId/status`, `DELETE /users/:userId`
- `GET /api/v1/rbac/permissions`, `GET/POST /api/v1/rbac/roles`, `PUT/DELETE /rbac/roles/:roleId`, `PUT /rbac/assignments/:userId`, `GET /rbac/history`

### Vendors, Employees & Payroll
- `GET/POST /api/v1/vendors`, `GET/PUT/DELETE /vendors/:id`, `POST /vendors/:id/documents`
- `GET/POST /api/v1/employees`, `PUT/DELETE /employees/:id`
- `GET/POST /api/v1/payroll/runs`, `GET /payroll/my-payslips`, `GET /payroll/runs/:id`, `POST /payroll/runs/:id/approve`, `POST /payroll/runs/:id/disburse`

### Expenses, Invoices, Payments, Income & Tax
- `GET/POST /api/v1/expenses`, `GET/PUT/DELETE /expenses/:id`, `POST /expenses/:id/submit`, `POST /expenses/:id/approve`, `POST /expenses/:id/reject`, `POST /expenses/:id/attachments`
- `GET/POST /api/v1/invoices`, `GET/DELETE /invoices/:id`, `GET /invoices/:id/pdf`, `PATCH /invoices/:id/status`, `POST /invoices/:id/attachments`
- `GET/POST /api/v1/payments`, `PATCH /payments/:id/reconcile`, `PATCH /payments/:id/retry`, `POST /payments/webhook` (HMAC-SHA256 verified)
- `GET/POST /api/v1/income`, `PUT/DELETE /income/:id`
- `POST /api/v1/tax/calculate`, `GET /api/v1/tax/summary`

### Double-Entry Accounting & Automation
- `GET/POST /api/v1/accounting/accounts`
- `GET/POST /api/v1/accounting/journals`, `POST /accounting/journals/:id/reverse`
- `GET /api/v1/accounting/ledger`, `GET /api/v1/accounting/trial-balance`, `GET /api/v1/accounting/balance-sheet`
- `GET/POST /api/v1/automation/recurring`, `DELETE /automation/recurring/:id`, `POST /automation/run-due`

### Dashboard, Reports, Approvals, Budgets, Audit & Notifications
- `GET /api/v1/dashboard/summary`
- `GET /api/v1/reports/:reportType` & `GET /api/v1/reports/:reportType/export?format=xlsx|csv|pdf`
- `GET/POST /api/v1/budgets`, `PUT/DELETE /budgets/:id`
- `GET/POST /api/v1/approvals/workflows`, `PUT /approvals/workflows/:id`, `GET /approvals/requests`, `POST /approvals/requests/:id/decide`, `POST /approvals/escalate-overdue`
- `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/export`
- `GET /api/v1/notifications`, `GET/PUT /notifications/preferences`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`
