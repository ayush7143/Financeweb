import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { User, UserMembership, Organization, IOrganization, WorkspaceType } from '../models';
import { resolveUserAccess, EffectiveAccess } from '../modules/rbac/rbac.service';
import {
  resolveWorkspaceSubscription,
  ResolvedSubscriptionSummary,
} from '../modules/subscriptions/subscription.service';
import { UnauthorizedError, ForbiddenError, BadRequestError } from '../utils/errors';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  organizationId: string | null;
  workspaceType: WorkspaceType | null;
  ownerUserId: string | null;
  access: EffectiveAccess;
  subscription: ResolvedSubscriptionSummary | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  email: string;
  isSuperAdmin: boolean;
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let token: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (req.cookies?.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    throw new UnauthorizedError('Authentication token required');
  }

  let payload: AccessTokenPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired authentication token');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') {
    throw new UnauthorizedError('User account is inactive or no longer exists');
  }

  if (user.mustChangePassword) {
    const cleanPath = req.originalUrl.split('?')[0].replace(/\/+$/, '');
    const allowedWhileForcedReset = new Set([
      '/api/v1/auth/me',
      '/api/v1/auth/change-password',
      '/api/v1/auth/logout',
      '/api/v1/auth/refresh',
      '/api/v1/auth/sessions',
    ]);
    if (!allowedWhileForcedReset.has(cleanPath)) {
      throw new ForbiddenError(
        'Password change required before accessing workspace resources'
      );
    }
  }

  const requestedOrgId = (req.headers['x-organization-id'] as string | undefined)?.trim();
  let organizationId: string | null = null;
  let workspaceType: WorkspaceType | null = null;
  let ownerUserId: string | null = null;
  let activeOrgDoc: IOrganization | null = null;

  if (requestedOrgId) {
    if (!mongoose.isValidObjectId(requestedOrgId)) {
      throw new BadRequestError('Invalid X-Organization-Id header');
    }
    const org = await Organization.findById(requestedOrgId);
    if (!org) {
      throw new ForbiddenError('Organization does not exist');
    }
    if (org.status !== 'active' && !user.isSuperAdmin) {
      throw new ForbiddenError('Organization is suspended');
    }

    const resolvedType: WorkspaceType = org.workspaceType || 'company';
    if (resolvedType === 'personal') {
      if (!org.ownerUserId || !org.ownerUserId.equals(user._id)) {
        throw new ForbiddenError('Personal workspace is private to its owner');
      }
    }

    if (!user.isSuperAdmin) {
      const membership = await UserMembership.findOne({
        userId: user._id,
        organizationId: org._id,
        status: 'active',
      });
      if (!membership) {
        throw new ForbiddenError('You do not belong to the requested organization');
      }
    }
    organizationId = org._id.toString();
    workspaceType = resolvedType;
    ownerUserId = org.ownerUserId ? org.ownerUserId.toString() : null;
    activeOrgDoc = org;
  } else {
    const defaultMembership =
      (await UserMembership.findOne({ userId: user._id, isDefault: true, status: 'active' })) ||
      (await UserMembership.findOne({ userId: user._id, status: 'active' }));

    if (defaultMembership) {
      const org = await Organization.findById(defaultMembership.organizationId);
      if (org) {
        const resolvedType: WorkspaceType = org.workspaceType || 'company';
        const isPersonalOwned =
          resolvedType !== 'personal' || (org.ownerUserId && org.ownerUserId.equals(user._id));
        if (isPersonalOwned && (org.status === 'active' || user.isSuperAdmin)) {
          organizationId = org._id.toString();
          workspaceType = resolvedType;
          ownerUserId = org.ownerUserId ? org.ownerUserId.toString() : null;
          activeOrgDoc = org;
        }
      }
    } else if (user.isSuperAdmin) {
      const firstOrg = await Organization.findOne({
        status: 'active',
        workspaceType: { $ne: 'personal' },
      });
      if (firstOrg) {
        organizationId = firstOrg._id.toString();
        workspaceType = firstOrg.workspaceType || 'company';
        ownerUserId = firstOrg.ownerUserId ? firstOrg.ownerUserId.toString() : null;
        activeOrgDoc = firstOrg;
      }
    }
  }

  const [access, subscription] = await Promise.all([
    resolveUserAccess(user._id, organizationId),
    activeOrgDoc ? resolveWorkspaceSubscription(activeOrgDoc) : Promise.resolve(null),
  ]);

  req.auth = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    isSuperAdmin: user.isSuperAdmin,
    organizationId,
    workspaceType,
    ownerUserId,
    access,
    subscription,
  };

  next();
});

export function requireOrganization(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(new UnauthorizedError());
  }
  if (!req.auth.organizationId) {
    return next(new BadRequestError('Active organization context is required'));
  }
  next();
}

/**
 * Subscription Expiry Policy Enforcement:
 * - Preserves read-only access (GET / HEAD) to historical financial records even when expired/suspended.
 * - Blocks new business mutations (POST / PUT / PATCH / DELETE) when workspace subscription is expired or suspended.
 * - Platform Super Admin retains override capability to restore or manage subscriptions.
 */
export function requireActiveSubscription(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(new UnauthorizedError());
  }
  if (req.auth.isSuperAdmin) {
    return next();
  }
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  if (req.auth.subscription?.isWriteBlocked) {
    return next(
      new ForbiddenError(
        `Workspace subscription is ${req.auth.subscription.effectiveStatus}. Historical financial records remain read-only; please renew your plan or contact support.`
      )
    );
  }
  next();
}

export function requireWorkspaceType(
  allowed: WorkspaceType | WorkspaceType[],
  options: { allowPlatformAdminWithoutWorkspace?: boolean } = {}
) {
  const allowedTypes = Array.isArray(allowed) ? allowed : [allowed];

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }

    if (!req.auth.organizationId || !req.auth.workspaceType) {
      if (options.allowPlatformAdminWithoutWorkspace && req.auth.isSuperAdmin) {
        return next();
      }
      return next(new ForbiddenError('Active workspace context is required'));
    }

    if (req.auth.workspaceType === 'personal' && req.auth.ownerUserId !== req.auth.userId) {
      return next(new ForbiddenError('Personal workspace access denied for non-owner'));
    }

    if (!allowedTypes.includes(req.auth.workspaceType)) {
      return next(
        new ForbiddenError(
          `Access denied: this module requires a ${allowedTypes.join(' or ')} workspace`
        )
      );
    }

    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(new UnauthorizedError());
  }
  if (!req.auth.isSuperAdmin) {
    return next(new ForbiddenError('Super Admin privileges required'));
  }
  next();
}

/**
 * Requires the authenticated user to hold at least one of the listed permission keys
 * (or Super Admin status). Also verifies organization context unless `allowWithoutOrg` is true.
 */
export function requirePermission(
  required: string | string[],
  options: { allowWithoutOrg?: boolean; requireAll?: boolean } = {}
) {
  const keys = Array.isArray(required) ? required : [required];

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }

    if (!options.allowWithoutOrg && !req.auth.organizationId && !req.auth.isSuperAdmin) {
      return next(new ForbiddenError('No active organization membership found'));
    }

    if (req.auth.isSuperAdmin) {
      return next();
    }

    const granted = new Set(req.auth.access.permissions);
    const hasAccess = options.requireAll
      ? keys.every((k) => granted.has(k))
      : keys.some((k) => granted.has(k));

    if (!hasAccess) {
      return next(
        new ForbiddenError(`Missing required permission: ${keys.join(' or ')}`)
      );
    }

    next();
  };
}
