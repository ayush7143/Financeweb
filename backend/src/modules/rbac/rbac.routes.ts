import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  Permission,
  Role,
  User,
  UserMembership,
  RoleAssignmentHistory,
} from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import {
  ALL_PERMISSION_KEYS,
  AUDIT_ONLY_SUPERADMIN_KEYS,
  PLATFORM_ONLY_PERMISSION_KEYS,
  SUPERADMIN_DELEGATED_ONLY_KEYS,
} from './rbac.catalog';
import { countActiveCompanySuperAdmins } from './rbac.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(
  authenticate,
  requireWorkspaceType('company', { allowPlatformAdminWithoutWorkspace: true })
);

function assertAssignablePermissions(req: Request, requestedPerms: string[]): void {
  const invalidPerms = requestedPerms.filter((p) => !ALL_PERMISSION_KEYS.includes(p));
  if (invalidPerms.length > 0) {
    throw new BadRequestError(`Unknown permissions: ${invalidPerms.join(', ')}`);
  }

  if (req.auth!.isSuperAdmin) return;

  const platformRestricted = requestedPerms.filter((p) =>
    PLATFORM_ONLY_PERMISSION_KEYS.includes(p)
  );
  if (platformRestricted.length > 0) {
    throw new ForbiddenError(
      `Only Platform Super Admin may grant platform-level permissions: ${platformRestricted.join(', ')}`
    );
  }

  const isCompanySuperAdmin = req.auth!.access.roleSlugs.includes('company_super_admin');
  if (!isCompanySuperAdmin) {
    // Ordinary org roles cannot delegate Super Admin-delegated permissions (audit/password mgmt)
    const restrictedPrivileged = requestedPerms.filter((p) =>
      SUPERADMIN_DELEGATED_ONLY_KEYS.includes(p)
    );
    if (restrictedPrivileged.length > 0) {
      throw new ForbiddenError('Only Super Admin may delegate audit or password management permissions');
    }
  }

  const callerPerms = new Set(req.auth!.access.permissions);
  const unauthorized = requestedPerms.filter((p) => !callerPerms.has(p));
  if (unauthorized.length > 0) {
    throw new ForbiddenError(`Cannot assign permissions beyond your own authority: ${unauthorized.join(', ')}`);
  }
}

router.get(
  '/permissions',
  requirePermission('roles:read', { allowWithoutOrg: true }),
  asyncHandler(async (_req: Request, res: Response) => {
    const permissions = await Permission.find().sort({ module: 1, key: 1 });
    sendSuccess(res, permissions);
  })
);

router.get(
  '/roles',
  requirePermission('roles:read', { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId;
    const filter = orgId
      ? { $or: [{ organizationId: null }, { organizationId: orgId }] }
      : { organizationId: null };

    const [roles, memberships] = await Promise.all([
      Role.find(filter)
        .populate('inheritsFrom', 'name slug')
        .sort({ isSystem: -1, name: 1 }),
      orgId
        ? UserMembership.find({ organizationId: orgId, status: 'active' }).select('roleIds')
        : UserMembership.find({ status: 'active' }).select('roleIds'),
    ]);

    const counts = new Map<string, number>();
    for (const m of memberships) {
      for (const rid of m.roleIds) {
        const key = rid.toString();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }

    const enriched = roles.map((r) => ({
      ...r.toJSON(),
      assignmentCount: counts.get(r._id.toString()) || 0,
    }));

    sendSuccess(res, enriched);
  })
);

const createRoleSchema = z.object({
  name: z.string().min(2).max(80).trim(),
  description: z.string().max(300).trim().optional(),
  workspaceScope: z.enum(['platform', 'company', 'personal', 'all']).optional(),
  inheritsFrom: z.string().optional().nullable(),
  permissions: z.array(z.string()).default([]),
});

router.post(
  '/roles',
  requirePermission('roles:create'),
  requireOrganization,
  validate({ body: createRoleSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    if (
      !req.auth!.isSuperAdmin &&
      req.body.workspaceScope &&
      req.body.workspaceScope !== 'company'
    ) {
      throw new ForbiddenError('Company administrators can only create company-scoped roles');
    }
    assertAssignablePermissions(req, req.body.permissions);

    if (req.body.inheritsFrom) {
      const parentRole = await Role.findById(req.body.inheritsFrom);
      if (!parentRole) throw new BadRequestError('Base inheritance role not found');
      if (
        parentRole.organizationId &&
        parentRole.organizationId.toString() !== orgId &&
        !req.auth!.isSuperAdmin
      ) {
        throw new ForbiddenError('Cannot inherit from a role belonging to another organization');
      }
      if (parentRole.slug === 'super_admin') {
        throw new ForbiddenError('Custom roles cannot inherit from Super Admin');
      }
      if (!req.auth!.isSuperAdmin) {
        assertAssignablePermissions(req, parentRole.permissions || []);
      }
    }

    const slug = req.body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    const existing = await Role.findOne({
      slug,
      $or: [{ organizationId: orgId }, { organizationId: null }],
    });
    if (existing) {
      throw new ConflictError(`Role with slug "${slug}" already exists`);
    }

    const role = await Role.create({
      name: req.body.name,
      slug,
      organizationId: orgId,
      workspaceScope: req.body.workspaceScope || 'company',
      isSystem: false,
      inheritsFrom: req.body.inheritsFrom || null,
      permissions: req.body.permissions,
      description: req.body.description,
      isActive: true,
    });

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      roleId: role._id,
      roleName: role.name,
      action: 'role_created',
      module: 'roles',
      previousRoles: [],
      newRoles: [role.slug],
      previousPermissions: [],
      newPermissions: role.permissions,
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'role_created',
      module: 'roles',
      recordId: role._id.toString(),
      recordRef: role.name,
      newValues: { permissions: role.permissions },
      req,
    });

    sendSuccess(res, role, 201);
  })
);

router.post(
  '/roles/:roleId/duplicate',
  requirePermission('roles:create'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const source = await Role.findById(req.params.roleId);
    if (!source) throw new NotFoundError('Source role not found');
    if (
      source.organizationId &&
      source.organizationId.toString() !== orgId &&
      !req.auth!.isSuperAdmin
    ) {
      throw new ForbiddenError('Cannot duplicate a role from another organization');
    }
    if (source.slug === 'super_admin' && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Only Super Admin may duplicate the Super Admin role');
    }
    if (
      !req.auth!.isSuperAdmin &&
      (source.workspaceScope === 'platform' ||
        source.workspaceScope === 'personal' ||
        source.slug === 'individual_owner')
    ) {
      throw new ForbiddenError('Company administrators can only duplicate company-scoped roles');
    }

    const requestedName =
      typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
        ? req.body.name.trim()
        : `${source.name} Copy`;

    let baseSlug = requestedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    let slug = baseSlug;
    let suffix = 2;
    while (
      await Role.findOne({
        slug,
        $or: [{ organizationId: orgId }, { organizationId: null }],
      })
    ) {
      slug = `${baseSlug}_${suffix++}`;
    }

    const permsToCopy = req.auth!.isSuperAdmin
      ? [...source.permissions]
      : source.permissions.filter(
          (p) => !SUPERADMIN_DELEGATED_ONLY_KEYS.includes(p) && req.auth!.access.permissions.includes(p)
        );

    const duplicated = await Role.create({
      name: requestedName,
      slug,
      organizationId: orgId,
      workspaceScope: source.workspaceScope === 'personal' ? 'company' : source.workspaceScope || 'company',
      isSystem: false,
      inheritsFrom: source.inheritsFrom && source.slug !== 'super_admin' ? source.inheritsFrom : null,
      permissions: permsToCopy,
      description: source.description ? `Cloned from ${source.name}: ${source.description}` : `Cloned from ${source.name}`,
      isActive: true,
    });

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      roleId: duplicated._id,
      roleName: duplicated.name,
      action: 'role_duplicated',
      module: 'roles',
      previousRoles: [source.slug],
      newRoles: [duplicated.slug],
      previousPermissions: [],
      newPermissions: duplicated.permissions,
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      reason: `Duplicated from role ${source.name}`,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'role_duplicated',
      module: 'roles',
      recordId: duplicated._id.toString(),
      recordRef: duplicated.name,
      newValues: { sourceRole: source.name, permissions: duplicated.permissions },
      req,
    });

    sendSuccess(res, duplicated, 201);
  })
);

router.put(
  '/roles/:roleId',
  requirePermission('roles:update'),
  requireOrganization,
  validate({
    body: z.object({
      name: z.string().min(2).max(80).trim().optional(),
      description: z.string().max(300).trim().optional(),
      inheritsFrom: z.string().optional().nullable(),
      permissions: z.array(z.string()).optional(),
      isActive: z.boolean().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const role = await Role.findById(req.params.roleId);
    if (!role) throw new NotFoundError('Role not found');

    if (role.slug === 'super_admin' || role.slug === 'company_super_admin' || role.slug === 'individual_owner') {
      if (req.body.isActive === false) {
        throw new ForbiddenError('Core tier system roles cannot be deactivated');
      }
      if (req.body.permissions && !req.auth!.isSuperAdmin) {
        throw new ForbiddenError('System tier role permissions can only be adjusted by Platform Super Admin');
      }
      if (role.slug === 'super_admin' && req.body.permissions) {
        throw new ForbiddenError('Super Admin holds platform-wide authority and its permissions cannot be downgraded');
      }
    }

    if (role.isSystem && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('System default roles can only be modified by Super Admin');
    }
    if (role.organizationId && role.organizationId.toString() !== orgId && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Cannot modify role from another organization');
    }

    if (req.body.permissions) {
      assertAssignablePermissions(req, req.body.permissions);
    }

    if (req.body.inheritsFrom) {
      const parentRole = await Role.findById(req.body.inheritsFrom);
      if (!parentRole) throw new BadRequestError('Base inheritance role not found');
      if (
        parentRole.organizationId &&
        parentRole.organizationId.toString() !== orgId &&
        !req.auth!.isSuperAdmin
      ) {
        throw new ForbiddenError('Cannot inherit from a role belonging to another organization');
      }
      if (parentRole.slug === 'super_admin') {
        throw new ForbiddenError('Custom roles cannot inherit from Super Admin');
      }
      if (parentRole._id.toString() === role._id.toString()) {
        throw new BadRequestError('A role cannot inherit from itself');
      }
    }

    const prevPerms = [...role.permissions];
    if (req.body.name !== undefined) role.name = req.body.name;
    if (req.body.description !== undefined) role.description = req.body.description;
    if (req.body.inheritsFrom !== undefined) role.inheritsFrom = req.body.inheritsFrom;
    if (req.body.permissions !== undefined) role.permissions = req.body.permissions;
    if (req.body.isActive !== undefined) role.isActive = req.body.isActive;
    await role.save();

    const permsChanged = req.body.permissions !== undefined;
    const actionType = permsChanged ? 'permission_matrix_modified' : 'role_updated';

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      roleId: role._id,
      roleName: role.name,
      action: actionType,
      module: permsChanged ? 'permissions' : 'roles',
      previousRoles: [role.slug],
      newRoles: [role.slug],
      previousPermissions: prevPerms,
      newPermissions: role.permissions,
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: actionType,
      module: permsChanged ? 'permissions' : 'roles',
      recordId: role._id.toString(),
      recordRef: role.name,
      previousValues: { permissions: prevPerms },
      newValues: { permissions: role.permissions },
      req,
    });

    sendSuccess(res, role);
  })
);

router.delete(
  '/roles/:roleId',
  requirePermission('roles:delete'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const role = await Role.findById(req.params.roleId);
    if (!role) throw new NotFoundError('Role not found');
    if (role.isSystem || role.slug === 'super_admin') {
      throw new ForbiddenError('System default roles cannot be deleted');
    }
    if (role.organizationId?.toString() !== orgId && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Cannot delete role from another organization');
    }

    const inUseCount = await UserMembership.countDocuments({ roleIds: role._id });
    if (inUseCount > 0) {
      throw new ConflictError('Role is currently assigned to active users and cannot be deleted');
    }

    await role.deleteOne();

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      roleId: role._id,
      roleName: role.name,
      action: 'role_deleted',
      module: 'roles',
      previousRoles: [role.slug],
      newRoles: [],
      previousPermissions: role.permissions,
      newPermissions: [],
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'role_deleted',
      module: 'roles',
      recordId: role._id.toString(),
      recordRef: role.name,
      previousValues: { permissions: role.permissions },
      req,
    });

    sendSuccess(res, { message: 'Role deleted' });
  })
);

router.get(
  '/assignments',
  requirePermission('roles:read'),
  requireOrganization,
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const memberships = await UserMembership.find({ organizationId: orgId })
      .populate('userId', 'name email isSuperAdmin status lastLoginAt')
      .populate('roleIds', 'name slug permissions isSystem')
      .populate('assignedBy', 'name email')
      .populate('organizationId', 'name slug')
      .sort({ updatedAt: -1 });

    const data = memberships
      .filter((m) => m.userId)
      .map((m) => ({
        membershipId: m._id,
        user: m.userId,
        organization: m.organizationId,
        roles: m.roleIds,
        directPermissions: m.directPermissions || [],
        deniedPermissions: m.deniedPermissions || [],
        department: m.department,
        status: m.status,
        assignedBy: m.assignedBy || null,
        createdAt: (m as unknown as { createdAt: Date }).createdAt,
        updatedAt: (m as unknown as { updatedAt: Date }).updatedAt,
      }));

    sendSuccess(res, data);
  })
);

const assignSchema = z.object({
  roleIds: z.array(z.string()).min(1),
  directPermissions: z.array(z.string()).optional(),
  deniedPermissions: z.array(z.string()).optional(),
  department: z.string().max(80).trim().optional(),
  reason: z.string().max(300).trim().optional(),
});

router.put(
  '/assignments/:userId',
  requirePermission('roles:manage'),
  requireOrganization,
  validate({ body: assignSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) throw new NotFoundError('Target user not found');

    const membership = await UserMembership.findOne({
      userId: req.params.userId,
      organizationId: orgId,
    }).populate('roleIds', 'slug name permissions');

    if (!membership) throw new NotFoundError('User membership not found');

    if (targetUser.isSuperAdmin && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Only Super Admin may modify a Super Admin user');
    }

    const roles = await Role.find({
      _id: { $in: req.body.roleIds },
      $or: [{ organizationId: null }, { organizationId: orgId }],
    });
    if (roles.length !== req.body.roleIds.length) {
      throw new BadRequestError('Invalid role IDs supplied');
    }

    if (!req.auth!.isSuperAdmin && roles.some((r) => r.slug === 'super_admin')) {
      throw new ForbiddenError('Only Super Admins can assign the Super Admin role');
    }
    if (roles.some((r) => r.workspaceScope === 'platform' || r.workspaceScope === 'personal' || r.slug === 'individual_owner')) {
      throw new ForbiddenError('Platform or personal roles cannot be assigned inside a company membership');
    }
    if (
      !req.auth!.isSuperAdmin &&
      roles.some((r) => r.slug === 'company_super_admin') &&
      !req.auth!.access.roleSlugs.includes('company_super_admin')
    ) {
      throw new ForbiddenError('Only Platform Super Admin or a Company Super Admin may assign Company Super Admin');
    }

    const newRoleSlugs = roles.map((r) => r.slug);
    const prevRoles = (membership.roleIds as unknown as Array<{ slug: string }>).map((r) => r.slug);
    if (prevRoles.includes('company_super_admin') && !newRoleSlugs.includes('company_super_admin')) {
      const csaState = await countActiveCompanySuperAdmins(orgId);
      if (csaState.holderUserIds.has(targetUser._id.toString()) && csaState.total <= 1) {
        throw new BadRequestError('Cannot remove the last active Company Super Admin role in this organization');
      }
    }

    // Prevent non-SuperAdmins from escalating permissions via role assignment or directPermissions
    const combinedRolePerms = Array.from(new Set(roles.flatMap((r) => r.permissions || [])));
    const isCallerCompanySuperAdmin = req.auth!.access.roleSlugs.includes('company_super_admin');
    if (!req.auth!.isSuperAdmin) {
      if (
        !isCallerCompanySuperAdmin &&
        combinedRolePerms.some((p) => SUPERADMIN_DELEGATED_ONLY_KEYS.includes(p))
      ) {
        throw new ForbiddenError('Only Super Admin may assign roles containing audit or password management permissions');
      }
      assertAssignablePermissions(req, combinedRolePerms);
      if (req.body.directPermissions?.length) {
        assertAssignablePermissions(req, req.body.directPermissions);
      }
    }

    // Prevent non-SuperAdmin or any user from modifying their own role/permissions upward or locking out admin
    if (req.params.userId === req.auth!.userId && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Users cannot modify their own role or permissions');
    }

    const prevDirect = [...membership.directPermissions];

    membership.roleIds = roles.map((r) => r._id);
    if (req.body.directPermissions !== undefined) {
      membership.directPermissions = req.body.directPermissions;
    }
    if (req.body.deniedPermissions !== undefined) {
      membership.deniedPermissions = req.body.deniedPermissions;
    }
    if (req.body.department !== undefined) {
      membership.department = req.body.department;
    }
    membership.assignedBy = req.auth!.userId as unknown as typeof membership.assignedBy;
    await membership.save();

    const prevSet = new Set(prevDirect);
    const nextSet = new Set(membership.directPermissions);
    const grantedPerms = membership.directPermissions.filter((p) => !prevSet.has(p));
    const revokedPerms = prevDirect.filter((p) => !nextSet.has(p));
    const hasPrivilegedDelegationChange = [...grantedPerms, ...revokedPerms].some((p) =>
      SUPERADMIN_DELEGATED_ONLY_KEYS.includes(p)
    );
    const hasAuditDelegationChange = [...grantedPerms, ...revokedPerms].some((p) =>
      AUDIT_ONLY_SUPERADMIN_KEYS.includes(p)
    );

    const historyAction = hasPrivilegedDelegationChange
      ? 'admin_access_changed'
      : grantedPerms.length > 0 && revokedPerms.length === 0 && JSON.stringify(prevRoles) === JSON.stringify(newRoleSlugs)
        ? 'permission_granted'
        : revokedPerms.length > 0 && grantedPerms.length === 0 && JSON.stringify(prevRoles) === JSON.stringify(newRoleSlugs)
          ? 'permission_revoked'
          : 'assigned';

    await RoleAssignmentHistory.create({
      organizationId: orgId,
      targetUserId: membership.userId,
      targetUserName: targetUser.name,
      targetUserEmail: targetUser.email,
      action: historyAction,
      module: hasAuditDelegationChange ? 'audit' : 'roles',
      previousRoles: prevRoles,
      newRoles: newRoleSlugs,
      previousPermissions: prevDirect,
      newPermissions: membership.directPermissions,
      changedBy: req.auth!.userId,
      actingUserName: req.auth!.name,
      actingUserEmail: req.auth!.email,
      actingUserRole: req.auth!.access.roleNames.join(', ') || 'Admin',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      reason: req.body.reason,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: historyAction === 'admin_access_changed' ? 'audit_access_delegation_changed' : 'user_roles_updated',
      module: hasAuditDelegationChange ? 'audit' : 'roles',
      recordId: String(req.params.userId),
      recordRef: targetUser.email,
      previousValues: { roles: prevRoles, directPermissions: prevDirect },
      newValues: { roles: newRoleSlugs, directPermissions: membership.directPermissions },
      req,
    });

    sendSuccess(res, membership);
  })
);

router.get(
  '/history',
  requirePermission(['audit.roles.read', 'audit.permissions.read'], { allowWithoutOrg: true }),
  asyncHandler(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const filter: Record<string, unknown> = {};
    if (!req.auth!.isSuperAdmin) {
      if (!req.auth!.organizationId) {
        throw new ForbiddenError('Active organization context is required to view role history');
      }
      filter.organizationId = req.auth!.organizationId;
    } else if (req.query.organizationId) {
      filter.organizationId = req.query.organizationId;
    }

    if (req.query.action) filter.action = String(req.query.action);
    if (req.query.userId) filter.targetUserId = String(req.query.userId);
    if (req.query.roleId) filter.roleId = String(req.query.roleId);
    if (req.query.role) {
      const r = String(req.query.role).trim();
      filter.$or = [
        { previousRoles: { $regex: r, $options: 'i' } },
        { newRoles: { $regex: r, $options: 'i' } },
        { roleName: { $regex: r, $options: 'i' } },
      ];
    }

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

    if (req.query.search) {
      const s = String(req.query.search).trim();
      const searchCond = {
        $or: [
          { targetUserName: { $regex: s, $options: 'i' } },
          { targetUserEmail: { $regex: s, $options: 'i' } },
          { actingUserName: { $regex: s, $options: 'i' } },
          { actingUserEmail: { $regex: s, $options: 'i' } },
          { roleName: { $regex: s, $options: 'i' } },
          { action: { $regex: s, $options: 'i' } },
          { reason: { $regex: s, $options: 'i' } },
        ],
      };
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or as unknown[] }, searchCond];
        delete filter.$or;
      } else {
        Object.assign(filter, searchCond);
      }
    }

    const [history, total] = await Promise.all([
      RoleAssignmentHistory.find(filter)
        .populate('targetUserId', 'name email')
        .populate('changedBy', 'name email')
        .populate('organizationId', 'name slug')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      RoleAssignmentHistory.countDocuments(filter),
    ]);

    sendPaginated(res, history, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

export default router;
