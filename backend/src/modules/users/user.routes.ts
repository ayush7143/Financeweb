import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  User,
  UserMembership,
  Role,
  Organization,
  RoleAssignmentHistory,
  UserSession,
  LoginHistory,
  AuditLog,
} from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';
import { AUDIT_ONLY_SUPERADMIN_KEYS, PLATFORM_ONLY_PERMISSION_KEYS } from '../rbac/rbac.catalog';
import { countActiveCompanySuperAdmins } from '../rbac/rbac.service';
import { sendResetEmail } from '../../services/email.service';
import { resolveWorkspaceSubscription } from '../subscriptions/subscription.service';

const router = Router();
router.use(authenticate, requireWorkspaceType('company'), requireActiveSubscription);

router.get(
  '/',
  requirePermission('users:read'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const memberships = await UserMembership.find({ organizationId: orgId })
      .populate(
        'userId',
        'name email isSuperAdmin status phoneNumber authProvider lastLoginAt mustChangePassword passwordUpdatedAt temporaryPasswordExpiresAt lastPasswordResetAt createdAt'
      )
      .populate('roleIds', 'name slug')
      .sort({ createdAt: -1 });

    const data = memberships
      .filter((m) => m.userId)
      .map((m) => ({
        membershipId: m._id,
        user: m.userId,
        roles: m.roleIds,
        directPermissions: m.directPermissions,
        deniedPermissions: m.deniedPermissions,
        department: m.department,
        status: m.status,
      }));

    sendSuccess(res, data);
  })
);

router.get(
  '/stats',
  requirePermission('users:read'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const memberships = await UserMembership.find({ organizationId: orgId })
      .populate('userId', 'status authProvider createdAt')
      .populate('roleIds', 'slug name');

    const total = memberships.length;
    const active = memberships.filter((m) => m.status === 'active').length;
    const byRole: Record<string, number> = {};
    for (const m of memberships) {
      for (const r of m.roleIds as unknown as Array<{ name: string }>) {
        byRole[r.name] = (byRole[r.name] || 0) + 1;
      }
    }

    sendSuccess(res, { total, active, suspended: total - active, byRole });
  })
);

const createUserSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(8),
  roleIds: z.array(z.string()).min(1),
  department: z.string().max(80).trim().optional(),
  phoneNumber: z.string().max(30).trim().optional(),
});

router.post(
  '/',
  requirePermission('users:create'),
  requireOrganization,
  validate({ body: createUserSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const org = await Organization.findById(orgId);
    if (!org) throw new NotFoundError('Organization not found');

    const resolvedSub = await resolveWorkspaceSubscription(org);
    const currentMemberCount = await UserMembership.countDocuments({ organizationId: orgId });
    if (currentMemberCount >= resolvedSub.effectiveLimits.maxUsers) {
      throw new ForbiddenError('Organization user seat limit reached for current subscription plan');
    }

    const roles = await Role.find({
      _id: { $in: req.body.roleIds },
      $or: [{ organizationId: null }, { organizationId: orgId }],
    });
    if (roles.length !== req.body.roleIds.length) {
      throw new BadRequestError('One or more roles are invalid for this organization');
    }

    // Prevent non-SuperAdmin from assigning super_admin, platform/personal roles, or unauthorized permissions
    if (!req.auth!.isSuperAdmin && roles.some((r) => r.slug === 'super_admin')) {
      throw new ForbiddenError('Only Super Admins can assign the Super Admin role');
    }
    if (roles.some((r) => r.workspaceScope === 'platform' || r.workspaceScope === 'personal' || r.slug === 'individual_owner')) {
      throw new ForbiddenError('Only company-scoped roles can be assigned inside a company organization');
    }
    if (
      !req.auth!.isSuperAdmin &&
      roles.some((r) => r.slug === 'company_super_admin') &&
      !req.auth!.access.roleSlugs.includes('company_super_admin')
    ) {
      throw new ForbiddenError('Only Platform Super Admin or a Company Super Admin may assign Company Super Admin');
    }
    if (!req.auth!.isSuperAdmin) {
      const callerPerms = new Set(req.auth!.access.permissions);
      const hasUnauthorized = roles.some((r) =>
        (r.permissions || []).some(
          (p) => PLATFORM_ONLY_PERMISSION_KEYS.includes(p) || !callerPerms.has(p)
        )
      );
      if (hasUnauthorized) {
        throw new ForbiddenError('Cannot assign roles containing permissions beyond your authority');
      }
      if (!req.auth!.access.roleSlugs.includes('company_super_admin')) {
        const hasAuditPerms = roles.some((r) =>
          (r.permissions || []).some((p) => AUDIT_ONLY_SUPERADMIN_KEYS.includes(p))
        );
        if (hasAuditPerms) {
          throw new ForbiddenError('Only Super Admin may assign roles with audit history access');
        }
      }
    }

    let user = await User.findOne({ email: req.body.email });
    if (user) {
      const existingMembership = await UserMembership.findOne({
        userId: user._id,
        organizationId: orgId,
      });
      if (existingMembership) {
        throw new ConflictError('User is already a member of this organization');
      }
    } else {
      user = await User.create({
        name: req.body.name,
        email: req.body.email,
        password: req.body.password,
        phoneNumber: req.body.phoneNumber,
        authProvider: 'local',
        isSuperAdmin: false,
        status: 'active',
      });
    }

    const membership = await UserMembership.create({
      userId: user._id,
      organizationId: orgId,
      roleIds: roles.map((r) => r._id),
      department: req.body.department,
      isDefault: true,
      status: 'active',
      assignedBy: req.auth!.userId,
    });

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      targetUserId: user._id,
      targetUserName: user.name,
      targetUserEmail: user.email,
      action: 'assigned',
      module: 'users',
      previousRoles: [],
      newRoles: roles.map((r) => r.slug),
      previousPermissions: [],
      newPermissions: [],
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      reason: 'Initial user creation',
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'user_created',
      module: 'users',
      recordId: user._id.toString(),
      recordRef: user.email,
      newValues: { email: user.email, roles: roles.map((r) => r.slug) },
      req,
    });

    sendSuccess(
      res,
      {
        membershipId: membership._id,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          status: user.status,
          phoneNumber: user.phoneNumber,
        },
        roles,
        department: membership.department,
      },
      201
    );
  })
);

router.put(
  '/:userId',
  requirePermission('users:update'),
  requireOrganization,
  validate({
    body: z.object({
      name: z.string().min(2).max(100).trim().optional(),
      phoneNumber: z.string().max(30).trim().optional(),
      department: z.string().max(80).trim().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) throw new NotFoundError('User not found');
    if (targetUser.isSuperAdmin && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Only Super Admin can edit a Super Admin account');
    }

    const membership = await UserMembership.findOne({ userId: targetUser._id, organizationId: orgId });
    if (!membership) throw new NotFoundError('User membership not found');

    const prev = { name: targetUser.name, phoneNumber: targetUser.phoneNumber, department: membership.department };
    if (req.body.name !== undefined) targetUser.name = req.body.name;
    if (req.body.phoneNumber !== undefined) targetUser.phoneNumber = req.body.phoneNumber;
    await targetUser.save();

    if (req.body.department !== undefined) {
      membership.department = req.body.department;
      await membership.save();
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'user_updated',
      module: 'users',
      recordId: targetUser._id.toString(),
      recordRef: targetUser.email,
      previousValues: prev,
      newValues: { name: targetUser.name, phoneNumber: targetUser.phoneNumber, department: membership.department },
      req,
    });

    sendSuccess(res, { user: targetUser, membership });
  })
);

router.patch(
  '/:userId/status',
  requirePermission('users:manage'),
  requireOrganization,
  validate({ body: z.object({ status: z.enum(['active', 'suspended']) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    if (req.params.userId === req.auth!.userId) {
      throw new BadRequestError('Cannot suspend your own account');
    }
    const orgId = req.auth!.organizationId!;
    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) throw new NotFoundError('User not found');
    if (targetUser.isSuperAdmin && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Only Super Admin can change status of a Super Admin');
    }
    if (targetUser.isSuperAdmin && req.body.status === 'suspended') {
      const activeSuperAdmins = await User.countDocuments({ isSuperAdmin: true, status: 'active' });
      if (activeSuperAdmins <= 1) {
        throw new BadRequestError('Cannot suspend the last active Super Admin account');
      }
    }

    const membership = await UserMembership.findOne({
      userId: req.params.userId,
      organizationId: orgId,
    }).populate('roleIds', 'slug');
    if (!membership) throw new NotFoundError('User membership not found');

    if (req.body.status === 'suspended') {
      const csaState = await countActiveCompanySuperAdmins(orgId);
      if (csaState.holderUserIds.has(targetUser._id.toString()) && csaState.total <= 1) {
        throw new BadRequestError('Cannot suspend the last active Company Super Admin in this organization');
      }
    }

    const prevStatus = membership.status;
    membership.status = req.body.status;
    await membership.save();

    if (req.auth!.isSuperAdmin) {
      targetUser.status = req.body.status;
      await targetUser.save();
    }

    if (req.body.status === 'suspended') {
      await UserSession.updateMany({ userId: targetUser._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
      await LoginHistory.create({
        userId: targetUser._id,
        userName: targetUser.name,
        email: targetUser.email,
        organizationId: orgId,
        event: 'account_suspended',
        loginMethod: 'system',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        failureReason: `Suspended by ${req.auth!.email}`,
      });
    }

    const roleSlugs = (membership.roleIds as unknown as Array<{ slug: string }>).map((r) => r.slug);
    const action = req.body.status === 'active' ? 'user_activated' : 'user_deactivated';

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      targetUserId: targetUser._id,
      targetUserName: targetUser.name,
      targetUserEmail: targetUser.email,
      action,
      module: 'users',
      previousRoles: roleSlugs,
      newRoles: roleSlugs,
      previousPermissions: [],
      newPermissions: [],
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      reason: `User account ${req.body.status}`,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'user_status_changed',
      module: 'users',
      recordId: String(req.params.userId),
      recordRef: targetUser.email,
      previousValues: { status: prevStatus },
      newValues: { status: membership.status },
      req,
    });

    sendSuccess(res, membership);
  })
);

router.delete(
  '/:userId',
  requirePermission('users:delete'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    if (req.params.userId === req.auth!.userId) {
      throw new BadRequestError('Cannot remove your own account');
    }
    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) throw new NotFoundError('User not found');
    if (targetUser.isSuperAdmin) {
      if (!req.auth!.isSuperAdmin) {
        throw new ForbiddenError('Cannot remove a Super Admin user');
      }
      const activeSuperAdmins = await User.countDocuments({ isSuperAdmin: true, status: 'active' });
      if (activeSuperAdmins <= 1) {
        throw new BadRequestError('Cannot remove the last active Super Admin account');
      }
    }

    const orgId = req.auth!.organizationId!;
    const csaState = await countActiveCompanySuperAdmins(orgId);
    if (csaState.holderUserIds.has(targetUser._id.toString()) && csaState.total <= 1) {
      throw new BadRequestError('Cannot remove the last active Company Super Admin from this organization');
    }

    const deleted = await UserMembership.findOneAndDelete({
      userId: req.params.userId,
      organizationId: orgId,
    });
    if (!deleted) throw new NotFoundError('User membership not found in organization');

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      targetUserId: targetUser._id,
      targetUserName: targetUser.name,
      targetUserEmail: targetUser.email,
      action: 'revoked',
      module: 'users',
      previousRoles: [],
      newRoles: [],
      previousPermissions: [],
      newPermissions: [],
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      reason: 'Removed from organization',
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'user_removed_from_org',
      module: 'users',
      recordId: String(req.params.userId),
      recordRef: targetUser.email,
      req,
    });

    sendSuccess(res, { message: 'User removed from organization' });
  })
);

function generateSecureTempPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const pick = (charset: string) => charset[crypto.randomInt(0, charset.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

async function resolveManageableUser(req: Request, userId: string, orgId: string) {
  const targetUser = await User.findById(userId).select('+resetPasswordToken +resetPasswordExpires');
  if (!targetUser) throw new NotFoundError('User not found');
  if (targetUser.isSuperAdmin && !req.auth!.isSuperAdmin) {
    throw new ForbiddenError('Only Super Admin can manage security credentials for a Super Admin');
  }
  if (!req.auth!.isSuperAdmin) {
    const membership = await UserMembership.findOne({ userId: targetUser._id, organizationId: orgId });
    if (!membership) throw new NotFoundError('User membership not found in organization');
  }
  return targetUser;
}

router.post(
  '/:userId/password-reset',
  requirePermission('users.password.reset'),
  requireOrganization,
  validate({
    body: z.object({
      mode: z.enum(['reset_link', 'temporary_password']).default('reset_link'),
      expiresInHours: z.number().int().min(1).max(72).default(24),
      forceChangeOnNextLogin: z.boolean().default(true),
      revokeSessions: z.boolean().default(true),
      reason: z.string().max(300).trim().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await resolveManageableUser(req, String(req.params.userId), orgId);
    const { mode, expiresInHours, forceChangeOnNextLogin, revokeSessions, reason } = req.body;

    let temporaryPassword: string | undefined;
    let emailSent = false;
    let expiresAt: Date;

    if (mode === 'temporary_password') {
      temporaryPassword = generateSecureTempPassword(14);
      expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);
      targetUser.password = temporaryPassword;
      targetUser.mustChangePassword = true;
      targetUser.temporaryPasswordExpiresAt = expiresAt;
      targetUser.resetPasswordToken = undefined;
      targetUser.resetPasswordExpires = undefined;
      targetUser.failedLoginAttempts = 0;
      targetUser.lockUntil = null;
    } else {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      expiresAt = new Date(Date.now() + Math.min(expiresInHours, 24) * 60 * 60 * 1000);
      targetUser.resetPasswordToken = tokenHash;
      targetUser.resetPasswordExpires = expiresAt;
      targetUser.mustChangePassword = Boolean(forceChangeOnNextLogin);
      try {
        emailSent = await sendResetEmail(targetUser.email, rawToken);
      } catch {
        emailSent = false;
      }
    }

    targetUser.lastPasswordResetBy = req.auth!.userId as unknown as typeof targetUser.lastPasswordResetBy;
    targetUser.lastPasswordResetAt = new Date();
    await targetUser.save();

    let sessionsRevoked = 0;
    if (revokeSessions) {
      const rev = await UserSession.updateMany(
        { userId: targetUser._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      sessionsRevoked = rev.modifiedCount || 0;
    }

    await LoginHistory.create({
      userId: targetUser._id,
      userName: targetUser.name,
      email: targetUser.email,
      organizationId: orgId,
      event: 'admin_password_reset',
      loginMethod: 'system',
      result: 'success',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      failureReason: reason || `Mode: ${mode} initiated by ${req.auth!.email}`,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: mode === 'temporary_password' ? 'admin_temp_password_generated' : 'admin_password_reset_initiated',
      module: 'users',
      recordId: targetUser._id.toString(),
      recordRef: targetUser.email,
      newValues: {
        mode,
        expiresAt,
        mustChangePassword: targetUser.mustChangePassword,
        sessionsRevoked,
        emailSent,
        reason: reason || null,
      },
      req,
    });

    sendSuccess(res, {
      mode,
      emailSent,
      expiresAt,
      mustChangePassword: targetUser.mustChangePassword,
      sessionsRevoked,
      ...(temporaryPassword ? { temporaryPassword } : {}),
    });
  })
);

router.post(
  '/:userId/force-password-reset',
  requirePermission('users.password.force_reset'),
  requireOrganization,
  validate({
    body: z.object({
      required: z.boolean().default(true),
      revokeSessions: z.boolean().default(true),
      reason: z.string().max(300).trim().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await resolveManageableUser(req, String(req.params.userId), orgId);

    const prev = targetUser.mustChangePassword;
    targetUser.mustChangePassword = req.body.required;
    if (req.body.required) {
      targetUser.lastPasswordResetBy = req.auth!.userId as unknown as typeof targetUser.lastPasswordResetBy;
      targetUser.lastPasswordResetAt = new Date();
    }
    await targetUser.save();

    let sessionsRevoked = 0;
    if (req.body.required && req.body.revokeSessions) {
      const rev = await UserSession.updateMany(
        { userId: targetUser._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      sessionsRevoked = rev.modifiedCount || 0;
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'force_password_reset_set',
      module: 'users',
      recordId: targetUser._id.toString(),
      recordRef: targetUser.email,
      previousValues: { mustChangePassword: prev },
      newValues: { mustChangePassword: targetUser.mustChangePassword, sessionsRevoked, reason: req.body.reason || null },
      req,
    });

    sendSuccess(res, {
      userId: targetUser._id,
      mustChangePassword: targetUser.mustChangePassword,
      sessionsRevoked,
    });
  })
);

router.post(
  '/:userId/revoke-sessions',
  requirePermission('users.sessions.revoke'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await resolveManageableUser(req, String(req.params.userId), orgId);

    const rev = await UserSession.updateMany(
      { userId: targetUser._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    const revokedCount = rev.modifiedCount || 0;

    await LoginHistory.create({
      userId: targetUser._id,
      userName: targetUser.name,
      email: targetUser.email,
      organizationId: orgId,
      event: 'sessions_revoked',
      loginMethod: 'system',
      result: 'success',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      failureReason: `All sessions revoked by ${req.auth!.email}`,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'admin_sessions_revoked',
      module: 'users',
      recordId: targetUser._id.toString(),
      recordRef: targetUser.email,
      newValues: { revokedCount },
      req,
    });

    sendSuccess(res, { revokedCount });
  })
);

router.get(
  '/:userId/password-history',
  requirePermission('users.password.history'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await resolveManageableUser(req, String(req.params.userId), orgId);

    const [activeSessionCount, auditEvents, loginEvents] = await Promise.all([
      UserSession.countDocuments({
        userId: targetUser._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }),
      AuditLog.find({
        recordId: targetUser._id.toString(),
        action: {
          $in: [
            'admin_password_reset_initiated',
            'admin_temp_password_generated',
            'force_password_reset_set',
            'admin_sessions_revoked',
            'password_changed',
            'password_reset',
            'sessions_revoked_self',
          ],
        },
      })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      LoginHistory.find({
        userId: targetUser._id,
        event: { $in: ['password_reset', 'password_changed', 'admin_password_reset', 'sessions_revoked'] },
      })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
    ]);

    sendSuccess(res, {
      user: {
        id: targetUser._id,
        name: targetUser.name,
        email: targetUser.email,
        mustChangePassword: Boolean(targetUser.mustChangePassword),
        passwordUpdatedAt: targetUser.passwordUpdatedAt || null,
        temporaryPasswordExpiresAt: targetUser.temporaryPasswordExpiresAt || null,
        lastPasswordResetAt: targetUser.lastPasswordResetAt || null,
        activeSessionCount,
      },
      auditEvents,
      loginEvents,
    });
  })
);

export default router;
