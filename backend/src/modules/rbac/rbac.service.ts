import mongoose from 'mongoose';
import { Permission, Role, IRole, UserMembership, User } from '../../models';
import { PERMISSION_CATALOG, DEFAULT_ROLES, ALL_PERMISSION_KEYS } from './rbac.catalog';

export interface EffectiveAccess {
  isSuperAdmin: boolean;
  roleSlugs: string[];
  roleNames: string[];
  permissions: string[];
  department?: string;
  isOwnScopedOnly: boolean;
}

/**
 * Ensures the permission catalog and 7 default system roles exist in MongoDB.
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

/**
 * Resolves effective permissions for a user within a given organization,
 * supporting Super Admin bypass, multiple roles, role inheritance,
 * direct permission grants, and explicit denies.
 */
export async function resolveUserAccess(
  userId: string | mongoose.Types.ObjectId,
  organizationId?: string | mongoose.Types.ObjectId | null
): Promise<EffectiveAccess> {
  const user = await User.findById(userId);
  if (!user || user.status !== 'active') {
    return {
      isSuperAdmin: false,
      roleSlugs: [],
      roleNames: [],
      permissions: [],
      isOwnScopedOnly: true,
    };
  }

  if (user.isSuperAdmin) {
    return {
      isSuperAdmin: true,
      roleSlugs: ['super_admin'],
      roleNames: ['Super Admin'],
      permissions: ALL_PERMISSION_KEYS,
      isOwnScopedOnly: false,
    };
  }

  if (!organizationId) {
    return {
      isSuperAdmin: false,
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

  // Employees without elevated financial/admin roles are restricted to their own records
  const elevatedSlugs = new Set([
    'super_admin',
    'admin',
    'finance_manager',
    'accountant',
    'hr_payroll_manager',
    'viewer_auditor',
  ]);
  const hasElevatedRole = roleSlugs.some((s) => elevatedSlugs.has(s));

  return {
    isSuperAdmin: false,
    roleSlugs: Array.from(new Set(roleSlugs)),
    roleNames: Array.from(new Set(roleNames)),
    permissions: Array.from(permissionSet),
    department: membership.department,
    isOwnScopedOnly: !hasElevatedRole,
  };
}
