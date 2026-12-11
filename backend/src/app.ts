import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import passport from 'passport';
import path from 'path';
import { env } from './config/env';
import { logger } from './config/logger';
import { configurePassport } from './config/passport';
import { errorHandler } from './middleware/errorHandler';
import { authenticate } from './middleware/auth';
import { getUploadDir } from './middleware/upload';
import { NotFoundError } from './utils/errors';

import authRoutes from './modules/auth/auth.routes';
import organizationRoutes from './modules/organizations/organization.routes';
import userRoutes from './modules/users/user.routes';
import rbacRoutes from './modules/rbac/rbac.routes';
import vendorRoutes from './modules/vendors/vendor.routes';
import employeeRoutes from './modules/employees/employee.routes';
import payrollRoutes from './modules/payroll/payroll.routes';
import expenseRoutes from './modules/expenses/expense.routes';
import invoiceRoutes from './modules/invoices/invoice.routes';
import paymentRoutes from './modules/payments/payment.routes';
import incomeRoutes from './modules/income/income.routes';
import taxRoutes from './modules/tax/tax.routes';
import budgetRoutes from './modules/budgets/budget.routes';
import approvalRoutes from './modules/approvals/approval.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import reportRoutes from './modules/reports/report.routes';
import auditRoutes from './modules/audit/audit.routes';
import notificationRoutes from './modules/notifications/notification.routes';
import settingsRoutes from './modules/settings/settings.routes';
import excelRoutes from './modules/excel/excel.routes';
import aiRoutes from './modules/ai/ai.routes';
import accountingRoutes from './modules/accounting/accounting.routes';
import automationRoutes from './modules/automation/automation.routes';
import subscriptionRoutes from './modules/subscriptions/subscription.routes';
import mediaRoutes from './modules/media/media.routes';
import mongoose from 'mongoose';
import { ForbiddenError } from './utils/errors';

function sanitizeObject(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeObject);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k.includes('.')) {
        continue;
      }
      clean[k] = sanitizeObject(v);
    }
    return clean;
  }
  return value;
}

function mongoSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query) as Request['query'];
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeObject(req.params) as Request['params'];
  }
  next();
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  const allowedOrigins = env.FRONTEND_URL.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.length <= 1 ? env.FRONTEND_URL : allowedOrigins,
      credentials: true,
    })
  );

  if (env.NODE_ENV !== 'test') {
    app.use(
      morgan('combined', {
        stream: { write: (msg) => logger.info(msg.trim()) },
      })
    );
  }

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());
  app.use(mongoSanitizeMiddleware);

  configurePassport();
  app.use(passport.initialize());

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 10000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 1000 : 40,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 1000 : 25,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api/v1', apiLimiter);
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth/forgot-password', passwordResetLimiter);
  app.use('/api/v1/auth/reset-password', passwordResetLimiter);
  app.use('/api/v1/auth/change-password', passwordResetLimiter);
  app.use('/api/v1/users/:userId/password-reset', passwordResetLimiter);
  app.use('/api/v1/users/:userId/force-password-reset', passwordResetLimiter);

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      data: { service: 'FinCore Enterprise API', status: 'running', apiBase: '/api/v1' },
    });
  });

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  app.get('/api/v1', (_req, res) => {
    res.json({
      success: true,
      data: { status: 'ready', version: '2.0.0', health: '/api/v1/health' },
    });
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({ success: true, data: { status: 'healthy', version: '2.0.0' } });
  });

  app.get('/api/v1/health/ready', async (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    if (!dbReady) {
      res.status(503).json({ success: false, data: { status: 'not_ready', db: 'disconnected' } });
      return;
    }
    res.json({ success: true, data: { status: 'ready', db: 'connected' } });
  });

  // Protected & tenant-isolated file downloads
  app.get('/uploads/:filename', authenticate, (req, res, next) => {
    const safeFile = path.basename(String(req.params.filename));
    const [fileOrgId] = safeFile.split('__');
    if (
      !req.auth!.isSuperAdmin &&
      fileOrgId &&
      fileOrgId !== 'global' &&
      fileOrgId !== req.auth!.organizationId
    ) {
      next(new ForbiddenError('Cannot access attachment from another organization'));
      return;
    }
    const fullPath = path.join(getUploadDir(), safeFile);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath, (err) => {
      if (err) next(new NotFoundError('Attachment not found'));
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/organizations', organizationRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/rbac', rbacRoutes);
  app.use('/api/v1/vendors', vendorRoutes);
  app.use('/api/v1/employees', employeeRoutes);
  app.use('/api/v1/payroll', payrollRoutes);
  app.use('/api/v1/expenses', expenseRoutes);
  app.use('/api/v1/invoices', invoiceRoutes);
  app.use('/api/v1/payments', paymentRoutes);
  app.use('/api/v1/income', incomeRoutes);
  app.use('/api/v1/tax', taxRoutes);
  app.use('/api/v1/budgets', budgetRoutes);
  app.use('/api/v1/approvals', approvalRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/settings', settingsRoutes);
  app.use('/api/v1/excel', excelRoutes);
  app.use('/api/v1/ai', aiRoutes);
  app.use('/api/v1/accounting', accountingRoutes);
  app.use('/api/v1/automation', automationRoutes);
  app.use('/api/v1/subscriptions', subscriptionRoutes);
  app.use('/api/v1/media', mediaRoutes);

  app.use((_req, _res, next) => {
    next(new NotFoundError('API endpoint not found'));
  });

  app.use(errorHandler);
  return app;
}
