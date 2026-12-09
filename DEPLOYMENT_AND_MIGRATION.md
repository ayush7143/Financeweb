# FinCore Enterprise Finance Management System v2.0 — Deployment & Migration Guide

## 1. Architecture Overview

- **Backend**: TypeScript + Express + Mongoose (`Decimal128` + `decimal.js`) + Zod + Helmet + Rate Limiting + PDFKit + Winston.
- **Frontend**: TypeScript + React 18 + Vite + Tailwind CSS + Recharts + Lucide Icons + Vitest.
- **Legacy Baseline**: The original pre-rebuild codebase is preserved in git at commit `7987fc2`.

---

## 2. Environment Setup

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and configure:
- `DB_CONNECTION_STRING`: MongoDB URI (MongoDB Atlas or local replica set recommended for multi-document ACID transactions).
- `JWT_SECRET` & `JWT_REFRESH_SECRET`: Minimum 32-character cryptographically random strings.
- `FRONTEND_URL`: Frontend origin URL (e.g. `http://localhost:5173` in dev, `https://app.yourdomain.com` in production).
- `PAYMENT_WEBHOOK_SECRET`: Secret used to verify `x-webhook-signature` HMAC-SHA256 headers.

### Frontend (`frontend/.env`)
- `VITE_API_URL`: Backend API origin (leave empty in dev when using Vite proxy, or set `https://api.yourdomain.com` in production).

---

## 3. Running Locally

```bash
# 1. Backend
cd backend
npm install
npm run seed    # Seeds RBAC catalog, Demo Org, and 7 role demo accounts
npm run dev     # Starts API on http://localhost:5000

# 2. Frontend
cd frontend
npm install
npm run dev     # Starts UI on http://localhost:5173
```

### Seeded Accounts (Password: `Password123!`)
| Role | Email |
| :--- | :--- |
| Super Admin | `superadmin@fincore.dev` |
| Admin | `admin@fincore.dev` |
| Finance Manager | `finance@fincore.dev` |
| Accountant | `accountant@fincore.dev` |
| HR / Payroll Manager | `hr@fincore.dev` |
| Employee | `employee@fincore.dev` |
| Viewer / Auditor | `auditor@fincore.dev` |

---

## 4. Production Build & Verification

```bash
# Backend typecheck, build, and integration tests
cd backend
npm run typecheck
npm run build
npm test

# Frontend typecheck, production bundle, and unit tests
cd frontend
npm run typecheck
npm run build
npm test
```

---

## 5. Production Deployment (Vercel + Render + MongoDB)

### Frontend (Vercel)
- Connect the repository root or `frontend/` directory to Vercel (`npm run build`, output directory `dist`).
- Preserve [frontend/vercel.json](file:///e:/learning%20react/Financeweb/frontend/vercel.json) SPA rewrite rules.
- Configure `VITE_API_URL` in Vercel to point to your Render backend URL.

### Backend (Render)
- Root directory: `backend`
- Build command: `npm install && npm run build`
- Start command: `npm start` (`node dist/server.js`)
- Configure `DB_CONNECTION_STRING`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `PAYMENT_WEBHOOK_SECRET`, and `FRONTEND_URL` in Render environment variables.
- Verify health checks:
  - Liveness: `GET /api/v1/health`
  - Readiness (DB ping): `GET /api/v1/health/ready`

---

## 6. Backup, Recovery & Rollback Strategy

- **Automated Backups**: Schedule daily `mongodump` snapshots of the `financeweb` database and encrypted object storage sync of `backend/uploads/`.
  ```bash
  mongodump --uri="$DB_CONNECTION_STRING" --archive=backup-$(date +%F).gz --gzip
  ```
- **Recovery**: Restore via `mongorestore --uri="$DB_CONNECTION_STRING" --archive=backup-YYYY-MM-DD.gz --gzip --nsInclude="financeweb.*"`.
- **Application Rollback**: Keep git release tags (`7987fc2` for legacy baseline). To roll back a deployment, re-deploy the prior commit in Vercel/Render and restore the matching pre-migration `mongodump` snapshot if schema changes occurred.

---

## 7. Legacy Data Migration Notes

If migrating existing records from v1 collections (`employeeexpenses`, `salaryexpenses`, `vendorpayments`, `incomes`, `users`):
1. Create a target `Organization` document and run `npm run seed` (or `syncRbacCatalog()`) to initialize `permissions` and `roles`.
2. Map legacy `users` (`role: 'admin' | 'manager' | 'user'`) to `UserMembership` records pointing to `admin`, `finance_manager`, or `employee` roles.
3. Convert legacy `EmployeeExpense` and `VendorPayment` numeric amounts to `Decimal128` inside the unified `expenses` collection with `organizationId`, `baseCurrencyNetPayable`, `cgstAmount`/`sgstAmount`/`igstAmount`, and `approvalStatus`.
4. Migrate legacy `SalaryExpense` documents into `PayrollRun` + `SalaryRecord` documents and linked consolidated `Expense` entries (`expenseType: 'salary'`).
5. Rotate all legacy JWT secrets and remove any client-side `localStorage` tokens.
