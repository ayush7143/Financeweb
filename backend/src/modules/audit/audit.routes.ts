import { Router, Request, Response } from 'express';
import { AuditLog, LoginHistory } from '../../models';
import { authenticate, asyncHandler, requirePermission } from '../../middleware/auth';
import { sendPaginated } from '../../utils/apiResponse';
import { recordAuditLog } from './audit.service';

const router = Router();
router.use(authenticate);

function applyDateRange(req: Request, filter: Record<string, unknown>) {
  if (req.query.startDate || req.query.endDate) {
    const range: Record<string, Date> = {};
    if (req.query.startDate) range.$gte = new Date(String(req.query.startDate));
    if (req.query.endDate) {
      const end = new Date(String(req.query.endDate));
      end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
    filter.createdAt = range;
  }
}

router.get(
  '/',
  requirePermission(['audit.security.read', 'audit.activity.read', 'audit:read'], { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter: Record<string, unknown> = {};
    if (!req.auth!.isSuperAdmin) {
      filter.organizationId = req.auth!.organizationId;
    } else if (req.query.organizationId) {
      filter.organizationId = req.query.organizationId;
    }

    if (req.query.module) filter.module = req.query.module;
    if (req.query.action) filter.action = { $regex: String(req.query.action), $options: 'i' };
    if (req.query.userEmail) filter.userEmail = { $regex: String(req.query.userEmail), $options: 'i' };
    if (req.query.userId) filter.userId = String(req.query.userId);
    if (req.query.search) {
      const s = String(req.query.search).trim();
      filter.$or = [
        { userEmail: { $regex: s, $options: 'i' } },
        { action: { $regex: s, $options: 'i' } },
        { module: { $regex: s, $options: 'i' } },
        { recordRef: { $regex: s, $options: 'i' } },
      ];
    }
    applyDateRange(req, filter);

    const [items, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      AuditLog.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

router.get(
  '/login-history',
  requirePermission('audit.login.read', { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter: Record<string, unknown> = {};
    if (!req.auth!.isSuperAdmin) {
      filter.organizationId = req.auth!.organizationId;
    } else if (req.query.organizationId) {
      filter.organizationId = req.query.organizationId;
    }

    if (req.query.event) filter.event = String(req.query.event);
    if (req.query.loginMethod) filter.loginMethod = String(req.query.loginMethod);
    if (req.query.result) filter.result = String(req.query.result);
    if (req.query.userId) filter.userId = String(req.query.userId);
    if (req.query.search) {
      const s = String(req.query.search).trim();
      filter.$or = [
        { email: { $regex: s, $options: 'i' } },
        { userName: { $regex: s, $options: 'i' } },
        { assignedRole: { $regex: s, $options: 'i' } },
        { ipAddress: { $regex: s, $options: 'i' } },
        { failureReason: { $regex: s, $options: 'i' } },
      ];
    }
    applyDateRange(req, filter);

    const [items, total] = await Promise.all([
      LoginHistory.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      LoginHistory.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

router.get(
  '/user-activity',
  requirePermission(['audit.activity.read', 'audit.security.read'], { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter: Record<string, unknown> = {};
    if (!req.auth!.isSuperAdmin) {
      filter.organizationId = req.auth!.organizationId;
    } else if (req.query.organizationId) {
      filter.organizationId = req.query.organizationId;
    }

    if (req.query.module) filter.module = String(req.query.module);
    if (req.query.userId) filter.userId = String(req.query.userId);
    if (req.query.action) filter.action = { $regex: String(req.query.action), $options: 'i' };
    if (req.query.search) {
      const s = String(req.query.search).trim();
      filter.$or = [
        { userEmail: { $regex: s, $options: 'i' } },
        { action: { $regex: s, $options: 'i' } },
        { recordRef: { $regex: s, $options: 'i' } },
        { module: { $regex: s, $options: 'i' } },
      ];
    }
    applyDateRange(req, filter);

    const [items, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('userId', 'name email')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      AuditLog.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

router.get(
  '/export',
  requirePermission(['audit.export', 'audit:export'], { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = req.auth!.isSuperAdmin
      ? {}
      : { organizationId: req.auth!.organizationId };

    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(1000);

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'audit_logs_exported',
      module: 'audit',
      req,
    });

    const header = 'Timestamp,User,Role,Module,Action,RecordRef,IP\n';
    const lines = logs.map((l) =>
      [
        l.createdAt.toISOString(),
        l.userEmail || '',
        l.userRole || '',
        l.module,
        l.action,
        l.recordRef || l.recordId || '',
        l.metadata?.ip || '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=audit-logs.csv');
    res.send(header + lines.join('\n'));
  })
);

export default router;
