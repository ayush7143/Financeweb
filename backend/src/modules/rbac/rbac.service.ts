import mongoose from 'mongoose';
import {
  Permission,
  Role,
  IRole,
  UserMembership,
  User,
  Organization,
  WorkspaceType,
} from '../../models';
import {
  PERMISSION_CATALOG,
  DEFAULT_ROLES,
  ALL_PERMISSION_KEYS,
  PLATFORM_ONLY_PERMISSION_KEYS,
  PERSONAL_SAFE_PERMISSION_KEYS,
} from './rbac.catalog';

export interface EffectiveAccess {
  isSuperAdmin: boolean;
  workspaceType: WorkspaceType | 'platform' | null;
  roleSlugs: string[];
  roleNames: string[];
  permissions: string[];
  department?: string;
  isOwnScopedOnly: boolean;
}

/**
 * Ensures the permission catalog and default system roles exist in MongoDB.
 */
export async function syncRbacCatalog(): Promise<void> {
  for (const perm of PERMISSION_CATALOG) {
    await Permission.updateOne(
      { key: perm.key },
      { $set: perm },
      { upsert: true }
    );
  }

  for (const roleDef of DEFAULT_ROLES) {
    await Role.updateOne(
      { slug: roleDef.slug, organizationId: null },
      {
        $set: {
          name: roleDef.name,
          slug: roleDef.slug,
          organizationId: null,
          workspaceScope: roleDef.workspaceScope,
          isSystem: true,
          description: roleDef.description,
          permissions: roleDef.permissions,
          isActive: true,
        },
      },
      { upsert: true }
    );
  }
}

async function collectRolePermissions(
  roleId: mongoose.Types.ObjectId,
  visited = new Set<string>()
): Promise<{ permissions: string[]; slugs: string[]; names: string[] }> {
  const idStr = roleId.toString();
  if (visited.has(idStr)) {
    return { permissions: [], slugs: [], names: [] };
  }
  visited.add(idStr);

  const role: IRole | null = await Role.findById(roleId);
  if (!role || !role.isActive) {
    return { permissions: [], slugs: [], names: [] };
  }

  // Never allow privilege escalation via inheriting from Super Admin into a custom role
  const isRootInheritance = visited.size === 1;
  if (!isRootInheritance && role.slug === 'super_admin') {
    return { permissions: [], slugs: [], names: [] };
  }

  const perms = new Set<string>(role.permissions || []);
  const slugs = [role.slug];
  const names = [role.name];

  if (role.inheritsFrom) {
    const parent = await collectRolePermissions(role.inheritsFrom, visited);
    parent.permissions.forEach((p) => perms.add(p));
  }

  return {
    permissions: Array.from(perms),
    slugs,
    names,
  };
}

const PLATFORM_ONLY_SET = new Set(PLATFORM_ONLY_PERMISSION_KEYS);
const PERSONAL_SAFE_SET = new Set(PERSONAL_SAFE_PERMISSION_KEYS);

/**
 * Resolves effective permissions for a user within a given workspace/organization,
 * enforcing three-level authorization (Platform Super Admin, Company Super Admin/roles, Individual Owner).
 */
export async function resolveUserAccess(
  userId: string | mongoose.Types.ObjectId,
  organizationId?: string | mongoose.Types.ObjectId | null
): Promise<EffectiveAccess> {
  const user = await User.findById(userId);
  if (!user || user.status !== 'active') {
    return {
      isSuperAdmin: false,
      workspaceType: null,
      roleSlugs: [],
      roleNames: [],
      permissions: [],
      isOwnScopedOnly: true,
    };
  }

  const workspace = organizationId
    ? await Organization.findById(organizationId).select('workspaceType ownerUserId status')
    : null;
  const resolvedWorkspaceType: WorkspaceType = workspace?.workspaceType || 'company';

  if (user.isSuperAdmin) {
    return {
      isSuperAdmin: true,
      workspaceType: workspace ? resolvedWorkspaceType : 'platform',
      roleSlugs: ['super_admin'],
      roleNames: ['Super Admin'],
      permissions: ALL_PERMISSION_KEYS,
      isOwnScopedOnly: false,
    };
  }

  if (!organizationId || !workspace) {
    return {
      isSuperAdmin: false,
      workspaceType: null,
      roleSlugs: [],
      roleNames: [],
      permissions: [],
      isOwnScopedOnly: true,
    };
  }

  // Personal workspace privacy guard: only the verified owner may hold permissions in a personal workspace
  if (
    resolvedWorkspaceType === 'personal' &&
    (!workspace.ownerUserId || !workspace.ownerUserId.equals(user._id))
  ) {
    return {
      isSuperAdmin: false,
      workspaceType: 'personal',
      roleSlugs: [],
      roleNames: [],
      permissions: [],
      isOwnScopedOnly: true,
    };
  }

  const membership = await UserMembership.findOne({
    userId: user._id,
    organizationId,
    status: 'active',
  });

  if (!membership) {
    return {
      isSuperAdmin: false,
      workspaceType: resolvedWorkspaceType,
      roleSlugs: [],
      roleNames: [],
      permissions: [],
      isOwnScopedOnly: true,
    };
  }

  const permissionSet = new Set<string>();
  const roleSlugs: string[] = [];
  const roleNames: string[] = [];

  for (const roleId of membership.roleIds) {
    const resolved = await collectRolePermissions(roleId);
    resolved.permissions.forEach((p) => permissionSet.add(p));
    roleSlugs.push(...resolved.slugs);
    roleNames.push(...resolved.names);
  }

  for (const directPerm of membership.directPermissions || []) {
    permissionSet.add(directPerm);
  }
  for (const deniedPerm of membership.deniedPermissions || []) {
    permissionSet.delete(deniedPerm);
  }

  // Defense-in-depth scope clamping:
  // - Never grant platform-only keys to non-Platform-SuperAdmin users
  // - In personal workspaces, strip all company-only & platform-only permissions
  for (const permKey of Array.from(permissionSet)) {
    if (PLATFORM_ONLY_SET.has(permKey)) {
      permissionSet.delete(permKey);
    } else if (resolvedWorkspaceType === 'personal' && !PERSONAL_SAFE_SET.has(permKey)) {
      permissionSet.delete(permKey);
    }
  }

  // Employees without elevated financial/admin roles are restricted to their own records in company workspaces;
  // Verified personal workspace owners own their entire personal ledger cleanly.
  const elevatedSlugs = new Set([
    'super_admin',
    'company_super_admin',
    'admin',
    'finance_manager',
    'accountant',
    'hr_payroll_manager',
    'viewer_auditor',
  ]);
  const hasElevatedRole = roleSlugs.some((s) => elevatedSlugs.has(s));

  return {
    isSuperAdmin: false,
    workspaceType: resolvedWorkspaceType,
    roleSlugs: Array.from(new Set(roleSlugs)),
    roleNames: Array.from(new Set(roleNames)),
    permissions: Array.from(permissionSet),
    department: membership.department,
    isOwnScopedOnly: resolvedWorkspaceType === 'personal' ? false : !hasElevatedRole,
  };
}

/**
 * Ensures an organization never loses its last active Company Super Admin
 * (unless the organization actually has 0 Company Super Admins to begin with).
 */
export async function countActiveCompanySuperAdmins(
  organizationId: string | mongoose.Types.ObjectId
): Promise<{ total: number; holderUserIds: Set<string> }> {
  const csaRole = await Role.findOne({ slug: 'company_super_admin', organizationId: null }).select(
    '_id'
  );
  if (!csaRole) {
    return { total: 0, holderUserIds: new Set() };
  }

  const memberships = await UserMembership.find({
    organizationId,
    status: 'active',
    roleIds: csaRole._id,
  }).populate('userId', 'status');

  const activeHolderIds = new Set<string>();
  for (const m of memberships) {
    const u = m.userId as unknown as { _id?: mongoose.Types.ObjectId; status?: string } | null;
    if (u && u._id && u.status === 'active') {
      activeHolderIds.add(u._id.toString());
    }
  }

  return { total: activeHolderIds.size, holderUserIds: activeHolderIds };
}
