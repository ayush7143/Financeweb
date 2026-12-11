import crypto from 'crypto';
import axios from 'axios';
import mongoose from 'mongoose';
import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import passport from 'passport';
import { z } from 'zod';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import {
  User,
  Organization,
  UserMembership,
  UserSession,
  LoginHistory,
} from '../../models';
import { authenticate, asyncHandler } from '../../middleware/auth';
import { uploadBrandImageMemory } from '../../middleware/upload';
import { removeOwnerImageAssets, saveOwnerImageAsset } from '../media/media.service';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, ForbiddenError, UnauthorizedError, NotFoundError } from '../../utils/errors';
import { resolveUserAccess } from '../rbac/rbac.service';
import { recordAuditLog } from '../audit/audit.service';
import { sendResetEmail } from '../../services/email.service';
import { resolveWorkspaceSubscription } from '../subscriptions/subscription.service';
import {
  provisionCompanyWorkspace,
  provisionPersonalWorkspace,
} from './workspaceProvisioning';

const router = Router();

function parseUserAgent(ua?: string): { browser: string; device: string } {
  if (!ua) return { browser: 'Unknown', device: 'Unknown' };
  let browser = 'Other';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/') && !ua.includes('Edg/')) browser = 'Chrome';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Safari';

  const device = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'Mobile / Tablet' : 'Desktop';
  return { browser, device };
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(user: { _id: unknown; email: string; isSuperAdmin: boolean }): string {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

async function createSessionTokens(
  user: { _id: unknown; email: string; isSuperAdmin: boolean },
  req: Request
): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
  const accessToken = signAccessToken(user);
  const refreshToken = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000);

  const session = await UserSession.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip || req.socket?.remoteAddress,
    expiresAt,
  });

  return { accessToken, refreshToken, sessionId: session._id.toString() };
}

function setRefreshCookie(res: Response, refreshToken: string): void {
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: env.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
  });
}

function assertCookieCsrfOrigin(req: Request): void {
  if (env.NODE_ENV === 'test' || req.body?.refreshToken) return;
  const origin = req.headers.origin || req.headers.referer;
  if (origin && !origin.startsWith(env.FRONTEND_URL)) {
    throw new UnauthorizedError('Cross-site request blocked');
  }
}

async function buildUserPayload(userId: string, preferredOrgId?: string | null) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  let memberships = await UserMembership.find({ userId: user._id, status: 'active' })
    .populate(
      'organizationId',
      'name slug workspaceType ownerUserId status defaultCurrency gstin logoUrl subscription planId'
    )
    .populate('roleIds', 'name slug workspaceScope permissions');

  let organizations: Array<{
    organization: unknown;
    roles: unknown[];
    department?: string;
    isDefault: boolean;
  }> = memberships
    .filter((m) => {
      if (!m.organizationId) return false;
      const orgDoc = m.organizationId as unknown as {
        workspaceType?: string;
        ownerUserId?: { equals?: (id: unknown) => boolean; toString?: () => string } | null;
      };
      if (orgDoc.workspaceType === 'personal') {
        return Boolean(orgDoc.ownerUserId && String(orgDoc.ownerUserId) === user._id.toString());
      }
      return true;
    })
    .map((m) => ({
      organization: m.organizationId,
      roles: m.roleIds,
      department: m.department,
      isDefault: m.isDefault,
    }));

  if (user.isSuperAdmin) {
    const allOrgs = await Organization.find({
      $or: [{ workspaceType: { $ne: 'personal' } }, { ownerUserId: user._id }],
    }).select('name slug workspaceType ownerUserId status defaultCurrency gstin logoUrl subscription planId');
    organizations = allOrgs.map((org, idx) => ({
      organization: org,
      roles: [],
      department: undefined,
      isDefault: idx === 0,
    }));
  }

  const verifiedPreferredOrgId =
    preferredOrgId &&
    organizations.some(
      (o) =>
        (o.organization as { _id?: unknown } | undefined)?._id?.toString() ===
        preferredOrgId.trim()
    )
      ? preferredOrgId.trim()
      : null;

  const activeOrgId =
    verifiedPreferredOrgId ||
    (organizations.find((o) => o.isDefault)?.organization as { _id?: unknown } | undefined)?._id?.toString() ||
    (organizations[0]?.organization as { _id?: unknown } | undefined)?._id?.toString() ||
    null;

  const activeEntry = organizations.find(
    (o) => (o.organization as { _id?: unknown } | undefined)?._id?.toString() === activeOrgId
  );
  const activeWorkspaceType =
    ((activeEntry?.organization as { workspaceType?: string } | undefined)?.workspaceType as
      | 'company'
      | 'personal'
      | undefined) || (user.isSuperAdmin ? 'company' : null);

  const needsWorkspaceOnboarding =
    !user.isSuperAdmin && (!user.onboardingCompleted || organizations.length === 0);

  const access = await resolveUserAccess(user._id, activeOrgId);
  const activeOrgDoc = activeOrgId ? await Organization.findById(activeOrgId) : null;
  const subscription = activeOrgDoc ? await resolveWorkspaceSubscription(activeOrgDoc) : null;

  return {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      primaryAccountType: user.primaryAccountType,
      onboardingCompleted: user.onboardingCompleted,
      status: user.status,
      phoneNumber: user.phoneNumber,
      avatarUrl: user.profileImageUrl || user.avatarUrl,
      profileImageUrl: user.profileImageUrl || user.avatarUrl,
      authProvider: user.authProvider,
      lastLoginAt: user.lastLoginAt,
      mustChangePassword: Boolean(user.mustChangePassword),
      passwordUpdatedAt: user.passwordUpdatedAt || null,
      temporaryPasswordExpiresAt: user.temporaryPasswordExpiresAt || null,
      lastPasswordResetAt: user.lastPasswordResetAt || null,
    },
    activeOrganizationId: activeOrgId,
    activeWorkspaceType,
    needsWorkspaceOnboarding,
    subscription,
    organizations,
    access,
  };
}

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().max(max).optional()
  );

const companyOnboardingFieldsSchema = z.object({
  organizationName: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z
      .string()
      .trim()
      .min(2, 'Company or organization name must be at least 2 characters')
      .max(120, 'Organization name must be at most 120 characters')
      .optional()
  ),
  businessEmail: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().toLowerCase().email('Please enter a valid business email').optional()
  ),
  contactPerson: optionalTrimmedString(100),
  phone: optionalTrimmedString(30),
  country: optionalTrimmedString(80),
  businessType: optionalTrimmedString(80),
  gstin: optionalTrimmedString(20),
  addressLine1: optionalTrimmedString(200),
  city: optionalTrimmedString(80),
  state: optionalTrimmedString(80),
  postalCode: optionalTrimmedString(20),
});

const registerSchema = companyOnboardingFieldsSchema
  .extend({
    accountType: z.enum(['individual', 'business']).optional(),
    name: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must be at most 100 characters'),
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please enter a valid email address'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must include an uppercase letter')
      .regex(/[a-z]/, 'Password must include a lowercase letter')
      .regex(/[0-9]/, 'Password must include a number'),
  })
  .superRefine((data, ctx) => {
    if (data.accountType === 'business' && !data.organizationName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['organizationName'],
        message: 'Company or organization name is required for business registration',
      });
    }
  });

// Public dual registration (Individual or Business/Company): NEVER accepts role or isSuperAdmin from client!
router.post(
  '/register',
  validate({ body: registerSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body;
    const resolvedAccountType: 'individual' | 'business' =
      body.accountType || (body.organizationName ? 'business' : 'individual');

    const existing = await User.findOne({ email: body.email });
    if (existing) {
      logger.warn('Registration blocked due to duplicate email', {
        path: req.originalUrl,
        emailDomain: body.email.split('@')[1] || 'unknown',
      });
      throw new ConflictError('An account with this email already exists');
    }

    const user = await User.create({
      name: body.name,
      email: body.email,
      password: body.password,
      phoneNumber: body.phone,
      authProvider: 'local',
      isSuperAdmin: false,
      primaryAccountType: resolvedAccountType,
      onboardingCompleted: true,
      status: 'active',
    });

    const provisionedOrg =
      resolvedAccountType === 'business'
        ? await provisionCompanyWorkspace(user, {
            organizationName: body.organizationName,
            businessEmail: body.businessEmail,
            contactPerson: body.contactPerson,
            phone: body.phone,
            country: body.country,
            businessType: body.businessType,
            gstin: body.gstin,
            addressLine1: body.addressLine1,
            city: body.city,
            state: body.state,
            postalCode: body.postalCode,
          })
        : await provisionPersonalWorkspace(user);

    const activeOrgId = provisionedOrg._id.toString();

    const tokens = await createSessionTokens(user, req);
    setRefreshCookie(res, tokens.refreshToken);

    const profile = await buildUserPayload(user._id.toString(), activeOrgId);
    const uaInfo = parseUserAgent(req.headers['user-agent']);

    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      assignedRole: profile.access.roleNames.join(', ') || 'Member',
      organizationId: activeOrgId,
      event: 'login_success',
      loginMethod: 'password',
      result: 'success',
      sessionId: tokens.sessionId,
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: activeOrgId,
      userId: user._id,
      userEmail: user.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'user_registered',
      module: 'auth',
      recordId: user._id.toString(),
      newValues: {
        accountType: resolvedAccountType,
        workspaceType: provisionedOrg.workspaceType,
        roleSlugs: profile.access.roleSlugs,
      },
      req,
    });

    sendSuccess(
      res,
      {
        ...profile,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
      201
    );
  })
);

const workspaceOnboardingSchema = companyOnboardingFieldsSchema
  .extend({
    accountType: z.enum(['individual', 'business']),
  })
  .superRefine((data, ctx) => {
    if (data.accountType === 'business' && !data.organizationName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['organizationName'],
        message: 'Company or organization name is required',
      });
    }
  });

// Workspace onboarding for authenticated OAuth or workspace-less users
router.post(
  '/onboarding/workspace',
  authenticate,
  validate({ body: workspaceOnboardingSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (req.auth!.isSuperAdmin) {
      throw new BadRequestError('Platform Super Admin accounts do not use customer onboarding');
    }

    const user = await User.findById(req.auth!.userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedError('Active account required');
    }

    const existingMembershipCount = await UserMembership.countDocuments({
      userId: user._id,
      status: 'active',
    });
    if (user.onboardingCompleted && existingMembershipCount > 0) {
      throw new ConflictError('Workspace onboarding is already completed for this account');
    }

    const body = req.body;
    const provisionedOrg =
      body.accountType === 'business'
        ? await provisionCompanyWorkspace(user, {
            organizationName: body.organizationName,
            businessEmail: body.businessEmail,
            contactPerson: body.contactPerson,
            phone: body.phone,
            country: body.country,
            businessType: body.businessType,
            gstin: body.gstin,
            addressLine1: body.addressLine1,
            city: body.city,
            state: body.state,
            postalCode: body.postalCode,
          })
        : await provisionPersonalWorkspace(user, { throwIfExists: true });

    user.primaryAccountType = body.accountType;
    user.onboardingCompleted = true;
    await user.save();

    const activeOrgId = provisionedOrg._id.toString();
    const profile = await buildUserPayload(user._id.toString(), activeOrgId);

    await recordAuditLog({
      organizationId: activeOrgId,
      userId: user._id,
      userEmail: user.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'workspace_onboarded',
      module: 'auth',
      recordId: provisionedOrg._id.toString(),
      recordRef: provisionedOrg.name,
      newValues: {
        accountType: body.accountType,
        workspaceType: provisionedOrg.workspaceType,
        roleSlugs: profile.access.roleSlugs,
      },
      req,
    });

    sendSuccess(res, profile, 201);
  })
);

const loginSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1),
});

router.post(
  '/login',
  validate({ body: loginSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+password');
    const uaInfo = parseUserAgent(req.headers['user-agent']);

    if (user && user.lockUntil && user.lockUntil > new Date()) {
      await LoginHistory.create({
        userId: user._id,
        userName: user.name,
        email,
        event: 'login_failed',
        loginMethod: 'password',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Account temporarily locked due to repeated failed attempts',
      });
      throw new UnauthorizedError(
        `Account temporarily locked. Try again after ${user.lockUntil.toISOString()}`
      );
    }

    if (!user || !(await user.comparePassword(password))) {
      if (user) {
        user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
        if (user.failedLoginAttempts >= 5) {
          user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
          await recordAuditLog({
            userId: user._id,
            userEmail: user.email,
            action: 'account_locked',
            module: 'auth',
            recordId: user._id.toString(),
            req,
          });
        }
        await user.save();
      }
      await LoginHistory.create({
        userId: user?._id,
        userName: user?.name,
        email,
        event: 'login_failed',
        loginMethod: 'password',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Invalid credentials',
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= new Date()) {
      await LoginHistory.create({
        userId: user._id,
        userName: user.name,
        email,
        event: 'login_failed',
        loginMethod: 'password',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Temporary password expired',
      });
      throw new UnauthorizedError(
        'Your temporary password has expired. Please request a new reset from your administrator.'
      );
    }

    if (user.status !== 'active') {
      await LoginHistory.create({
        userId: user._id,
        userName: user.name,
        email,
        event: 'login_failed',
        loginMethod: 'password',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: `Account status: ${user.status}`,
      });
      throw new UnauthorizedError('Account is suspended or inactive');
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastLoginAt = new Date();
    await user.save();

    const tokens = await createSessionTokens(user, req);
    setRefreshCookie(res, tokens.refreshToken);

    const profile = await buildUserPayload(user._id.toString());

    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      assignedRole: profile.access.roleNames.join(', ') || (user.isSuperAdmin ? 'Super Admin' : 'Member'),
      organizationId: profile.activeOrganizationId,
      event: 'login_success',
      loginMethod: 'password',
      result: 'success',
      sessionId: tokens.sessionId,
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: profile.activeOrganizationId,
      userId: user._id,
      userEmail: user.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'user_login',
      module: 'auth',
      recordId: user._id.toString(),
      req,
    });

    sendSuccess(res, {
      ...profile,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    assertCookieCsrfOrigin(req);
    const incomingToken = req.body?.refreshToken || req.cookies?.refreshToken;
    if (!incomingToken || typeof incomingToken !== 'string') {
      throw new UnauthorizedError('Refresh token required');
    }

    const session = await UserSession.findOne({
      tokenHash: hashToken(incomingToken),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      throw new UnauthorizedError('Invalid or expired refresh session');
    }

    const user = await User.findById(session.userId);
    if (!user || user.status !== 'active') {
      throw new UnauthorizedError('User is inactive');
    }

    // Rotate refresh token: revoke old session and issue a fresh one
    session.revokedAt = new Date();
    await session.save();

    const tokens = await createSessionTokens(user, req);
    setRefreshCookie(res, tokens.refreshToken);

    const requestedOrgId = (req.headers['x-organization-id'] as string | undefined) || null;
    const profile = await buildUserPayload(user._id.toString(), requestedOrgId);
    const uaInfo = parseUserAgent(req.headers['user-agent']);

    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      assignedRole: profile.access.roleNames.join(', ') || (user.isSuperAdmin ? 'Super Admin' : 'Member'),
      organizationId: profile.activeOrganizationId,
      event: 'token_refresh',
      loginMethod: 'refresh_token',
      result: 'success',
      sessionId: tokens.sessionId,
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    sendSuccess(res, {
      ...profile,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req: Request, res: Response) => {
    assertCookieCsrfOrigin(req);
    const incomingToken = req.body?.refreshToken || req.cookies?.refreshToken;
    let userId: string | null = null;
    let userName: string | undefined;
    let email = 'unknown';

    if (incomingToken && typeof incomingToken === 'string') {
      const session = await UserSession.findOneAndUpdate(
        { tokenHash: hashToken(incomingToken), revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { new: true }
      );
      if (session) {
        userId = session.userId.toString();
        const u = await User.findById(userId);
        if (u) {
          email = u.email;
          userName = u.name;
        }
      }
    }

    res.clearCookie('refreshToken');

    if (userId) {
      const uaInfo = parseUserAgent(req.headers['user-agent']);
      await LoginHistory.create({
        userId,
        userName,
        email,
        event: 'logout',
        loginMethod: 'system',
        result: 'success',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
      });
      await recordAuditLog({
        userId,
        userEmail: email,
        action: 'user_logout',
        module: 'auth',
        recordId: userId,
        req,
      });
    }

    sendSuccess(res, { message: 'Logged out successfully' });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const profile = await buildUserPayload(req.auth!.userId, req.auth!.organizationId);
    sendSuccess(res, profile);
  })
);

const switchWorkspaceSchema = z.object({
  organizationId: z.string({ required_error: 'Workspace organizationId is required' }).trim().min(1),
  setDefault: z.boolean().optional(),
});

// Server-verified workspace switching (validates ownership/membership and resolves fresh RBAC + subscription)
router.post(
  '/switch-workspace',
  authenticate,
  validate({ body: switchWorkspaceSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { organizationId, setDefault } = req.body as {
      organizationId: string;
      setDefault?: boolean;
    };

    if (!mongoose.isValidObjectId(organizationId)) {
      throw new BadRequestError('Invalid workspace identifier');
    }

    const org = await Organization.findById(organizationId);
    if (!org) {
      throw new ForbiddenError('Target workspace does not exist');
    }

    const wsType = org.workspaceType || 'company';
    if (wsType === 'personal') {
      if (!org.ownerUserId || !org.ownerUserId.equals(req.auth!.userId)) {
        throw new ForbiddenError('Personal workspace is private to its owner');
      }
    }

    if (org.status !== 'active' && !req.auth!.isSuperAdmin) {
      throw new ForbiddenError('Target workspace is currently suspended');
    }

    let targetMembership = null;
    if (!req.auth!.isSuperAdmin || wsType === 'personal') {
      targetMembership = await UserMembership.findOne({
        userId: req.auth!.userId,
        organizationId: org._id,
        status: 'active',
      });
      if (!targetMembership) {
        throw new ForbiddenError('You do not belong to the requested workspace');
      }
    }

    if (setDefault && targetMembership) {
      await UserMembership.updateMany(
        { userId: req.auth!.userId, _id: { $ne: targetMembership._id }, isDefault: true },
        { $set: { isDefault: false } }
      );
      if (!targetMembership.isDefault) {
        targetMembership.isDefault = true;
        await targetMembership.save();
      }
    }

    const profile = await buildUserPayload(req.auth!.userId, org._id.toString());

    await recordAuditLog({
      organizationId: org._id,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'workspace_switched',
      module: 'auth',
      recordId: org._id.toString(),
      recordRef: org.name,
      previousValues: { organizationId: req.auth!.organizationId || null },
      newValues: {
        organizationId: org._id.toString(),
        workspaceType: wsType,
        roleSlugs: profile.access.roleSlugs,
      },
      req,
    });

    sendSuccess(res, profile);
  })
);

router.put(
  '/profile',
  authenticate,
  validate({
    body: z.object({
      name: z.string().min(2).max(100).trim().optional(),
      phoneNumber: z.string().max(30).trim().optional(),
      avatarUrl: z.string().url().optional().or(z.literal('')),
      profileImageUrl: z.string().url().optional().or(z.literal('')),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.auth!.userId);
    if (!user) throw new NotFoundError('User not found');

    const prev = {
      name: user.name,
      phoneNumber: user.phoneNumber,
      avatarUrl: user.avatarUrl,
      profileImageUrl: user.profileImageUrl,
    };
    if (req.body.name !== undefined) user.name = req.body.name;
    if (req.body.phoneNumber !== undefined) user.phoneNumber = req.body.phoneNumber;
    const incomingUrl =
      req.body.profileImageUrl !== undefined ? req.body.profileImageUrl : req.body.avatarUrl;
    if (incomingUrl !== undefined) {
      user.profileImageUrl = incomingUrl || undefined;
      user.avatarUrl = incomingUrl || undefined;
      if (!incomingUrl) {
        await removeOwnerImageAssets('user', user._id);
      }
    }
    await user.save();

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: user._id,
      userEmail: user.email,
      action: 'profile_updated',
      module: 'auth',
      recordId: user._id.toString(),
      previousValues: prev,
      newValues: {
        name: user.name,
        phoneNumber: user.phoneNumber,
        avatarUrl: user.avatarUrl,
        profileImageUrl: user.profileImageUrl,
      },
      req,
    });

    const profile = await buildUserPayload(user._id.toString(), req.auth!.organizationId);
    sendSuccess(res, profile);
  })
);

router.post(
  '/profile/photo',
  authenticate,
  uploadBrandImageMemory.single('photo'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Profile image file is required');
    }
    const user = await User.findById(req.auth!.userId);
    if (!user) throw new NotFoundError('User not found');

    const prevUrl = user.profileImageUrl || user.avatarUrl || null;
    const { url, asset } = await saveOwnerImageAsset({
      ownerType: 'user',
      ownerId: user._id,
      file: req.file,
      uploadedBy: user._id,
    });

    user.profileImageUrl = url;
    user.avatarUrl = url;
    await user.save();

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: user._id,
      userEmail: user.email,
      action: 'profile_photo_updated',
      module: 'auth',
      recordId: user._id.toString(),
      previousValues: { profileImageUrl: prevUrl },
      newValues: {
        profileImageUrl: url,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
      },
      req,
    });

    const profile = await buildUserPayload(user._id.toString(), req.auth!.organizationId);
    sendSuccess(res, profile);
  })
);

router.delete(
  '/profile/photo',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.auth!.userId);
    if (!user) throw new NotFoundError('User not found');

    const prevUrl = user.profileImageUrl || user.avatarUrl || null;
    await removeOwnerImageAssets('user', user._id);
    user.profileImageUrl = undefined;
    user.avatarUrl = undefined;
    await user.save();

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: user._id,
      userEmail: user.email,
      action: 'profile_photo_removed',
      module: 'auth',
      recordId: user._id.toString(),
      previousValues: { profileImageUrl: prevUrl },
      newValues: { profileImageUrl: null },
      req,
    });

    const profile = await buildUserPayload(user._id.toString(), req.auth!.organizationId);
    sendSuccess(res, profile);
  })
);

router.post(
  '/change-password',
  authenticate,
  validate({
    body: z.object({
      currentPassword: z.string().optional(),
      newPassword: z
        .string()
        .min(8)
        .regex(/[A-Z]/, 'Must include uppercase letter')
        .regex(/[a-z]/, 'Must include lowercase letter')
        .regex(/[0-9]/, 'Must include number'),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.auth!.userId).select('+password');
    if (!user) throw new NotFoundError('User not found');

    if (user.password) {
      if (!req.body.currentPassword || !(await user.comparePassword(req.body.currentPassword))) {
        throw new UnauthorizedError('Current password is incorrect');
      }
    }

    user.password = req.body.newPassword;
    user.mustChangePassword = false;
    user.temporaryPasswordExpiresAt = null;
    user.passwordUpdatedAt = new Date();
    await user.save();

    // Revoke all other refresh sessions on password change while keeping caller's current session intact if supplied
    const incomingRefresh = req.cookies?.refreshToken;
    const revokeQuery: Record<string, unknown> = { userId: user._id, revokedAt: null };
    if (incomingRefresh && typeof incomingRefresh === 'string') {
      revokeQuery.tokenHash = { $ne: hashToken(incomingRefresh) };
    }
    await UserSession.updateMany(revokeQuery, { $set: { revokedAt: new Date() } });

    const uaInfo = parseUserAgent(req.headers['user-agent']);
    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      organizationId: req.auth!.organizationId,
      event: 'password_changed',
      loginMethod: 'system',
      result: 'success',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: user._id,
      userEmail: user.email,
      action: 'password_changed',
      module: 'auth',
      recordId: user._id.toString(),
      req,
    });

    sendSuccess(res, { message: 'Password updated successfully' });
  })
);

router.post(
  '/forgot-password',
  validate({ body: z.object({ email: z.string().email().toLowerCase().trim() }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const { email } = req.body;
    const user = await User.findOne({ email }).select('+resetPasswordToken +resetPasswordExpires');

    if (user) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      user.resetPasswordToken = hashToken(rawToken);
      user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();

      try {
        await sendResetEmail(email, rawToken);
      } catch {
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        await user.save();
      }
    }

    sendSuccess(res, {
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  })
);

router.post(
  '/reset-password',
  validate({
    body: z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const tokenHash = hashToken(req.body.token);
    const user = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select('+resetPasswordToken +resetPasswordExpires');

    if (!user) {
      throw new BadRequestError('Invalid or expired password reset token');
    }

    user.password = req.body.newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.mustChangePassword = false;
    user.temporaryPasswordExpiresAt = null;
    user.passwordUpdatedAt = new Date();
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    await UserSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    const uaInfo = parseUserAgent(req.headers['user-agent']);
    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      event: 'password_reset',
      loginMethod: 'system',
      result: 'success',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });
    await recordAuditLog({
      userId: user._id,
      userEmail: user.email,
      action: 'password_reset',
      module: 'auth',
      recordId: user._id.toString(),
      req,
    });

    sendSuccess(res, { message: 'Password reset successful. Please sign in.' });
  })
);

router.get(
  '/sessions',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const sessions = await UserSession.find({
      userId: req.auth!.userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select('-tokenHash')
      .sort({ lastUsedAt: -1 });
    sendSuccess(res, sessions);
  })
);

router.post(
  '/sessions/revoke-others',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const incomingToken = req.body?.refreshToken || req.cookies?.refreshToken;
    const filter: Record<string, unknown> = {
      userId: req.auth!.userId,
      revokedAt: null,
    };
    if (incomingToken && typeof incomingToken === 'string') {
      filter.tokenHash = { $ne: hashToken(incomingToken) };
    }
    const result = await UserSession.updateMany(filter, { $set: { revokedAt: new Date() } });

    const uaInfo = parseUserAgent(req.headers['user-agent']);
    await LoginHistory.create({
      userId: req.auth!.userId,
      userName: req.auth!.name,
      email: req.auth!.email,
      organizationId: req.auth!.organizationId,
      event: 'sessions_revoked',
      loginMethod: 'system',
      result: 'success',
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'sessions_revoked_self',
      module: 'auth',
      recordId: req.auth!.userId,
      newValues: { revokedCount: result.modifiedCount },
      req,
    });

    sendSuccess(res, { revokedCount: result.modifiedCount, message: 'Other active sessions revoked' });
  })
);

router.delete(
  '/sessions/:sessionId',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const session = await UserSession.findOneAndUpdate(
      { _id: req.params.sessionId, userId: req.auth!.userId },
      { $set: { revokedAt: new Date() } },
      { new: true }
    );
    if (!session) throw new NotFoundError('Session not found');
    sendSuccess(res, { message: 'Session revoked' });
  })
);

router.get(
  '/login-history',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const history = await LoginHistory.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1 })
      .limit(50);
    sendSuccess(res, history);
  })
);

// Public auth configuration (never exposes secrets)
router.get('/config', (_req: Request, res: Response) => {
  sendSuccess(res, {
    googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    googleClientId: env.GOOGLE_CLIENT_ID || null,
  });
});

// Verified Google ID Token login (checks aud, iss, exp, email_verified, prevents duplicates & suspended users)
router.post(
  '/google/token',
  validate({ body: z.object({ idToken: z.string().min(20) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const uaInfo = parseUserAgent(req.headers['user-agent']);
    if (!env.GOOGLE_CLIENT_ID) {
      throw new BadRequestError('Google authentication is not configured on this server');
    }

    let tokenPayload: {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      aud?: string;
      iss?: string;
      exp?: string | number;
    };

    try {
      const resp = await axios.get('https://oauth2.googleapis.com/tokeninfo', {
        params: { id_token: req.body.idToken },
        timeout: 8000,
      });
      tokenPayload = resp.data;
    } catch {
      await LoginHistory.create({
        email: 'unknown',
        event: 'oauth_failed',
        loginMethod: 'google',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Invalid or expired Google ID token',
      });
      throw new UnauthorizedError('Invalid or expired Google ID token');
    }

    const validIssuers = new Set(['accounts.google.com', 'https://accounts.google.com']);
    const expMs = Number(tokenPayload.exp || 0) * 1000;
    const isEmailVerified = tokenPayload.email_verified === true || tokenPayload.email_verified === 'true';

    if (
      tokenPayload.aud !== env.GOOGLE_CLIENT_ID ||
      !tokenPayload.iss ||
      !validIssuers.has(tokenPayload.iss) ||
      !expMs ||
      expMs <= Date.now() ||
      !tokenPayload.email ||
      !isEmailVerified
    ) {
      await LoginHistory.create({
        email: tokenPayload.email || 'unknown',
        event: 'oauth_failed',
        loginMethod: 'google',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Google token audience, issuer, expiry, or email verification check failed',
      });
      throw new UnauthorizedError('Google token validation failed');
    }

    const email = tokenPayload.email.toLowerCase().trim();
    let user = await User.findOne({ $or: [{ googleId: tokenPayload.sub }, { email }] });

    if (user) {
      if (user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= new Date()) {
      await LoginHistory.create({
        userId: user._id,
        userName: user.name,
        email,
        event: 'login_failed',
        loginMethod: 'password',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: 'Temporary password expired',
      });
      throw new UnauthorizedError(
        'Your temporary password has expired. Please request a new reset from your administrator.'
      );
    }

    if (user.status !== 'active') {
        await LoginHistory.create({
          userId: user._id,
          userName: user.name,
          email: user.email,
          event: 'oauth_failed',
          loginMethod: 'google',
          result: 'failed',
          ipAddress: req.ip || req.socket?.remoteAddress,
          userAgent: req.headers['user-agent'],
          browser: uaInfo.browser,
          device: uaInfo.device,
          failureReason: `Account status: ${user.status}`,
        });
        throw new UnauthorizedError('Account is suspended or inactive');
      }
      if (!user.googleId && tokenPayload.sub) user.googleId = tokenPayload.sub;
      if (!user.avatarUrl && tokenPayload.picture) user.avatarUrl = tokenPayload.picture;
      user.lastLoginAt = new Date();
      await user.save();
    } else {
      user = await User.create({
        name: tokenPayload.name || email.split('@')[0],
        email,
        googleId: tokenPayload.sub,
        authProvider: 'google',
        isSuperAdmin: false,
        primaryAccountType: 'individual',
        onboardingCompleted: false,
        status: 'active',
        avatarUrl: tokenPayload.picture,
        lastLoginAt: new Date(),
      });
    }

    const tokens = await createSessionTokens(user, req);
    setRefreshCookie(res, tokens.refreshToken);
    const profile = await buildUserPayload(user._id.toString());

    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      assignedRole: profile.access.roleNames.join(', ') || (user.isSuperAdmin ? 'Super Admin' : 'Member'),
      organizationId: profile.activeOrganizationId,
      event: 'oauth_success',
      loginMethod: 'google',
      result: 'success',
      sessionId: tokens.sessionId,
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: profile.activeOrganizationId,
      userId: user._id,
      userEmail: user.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'user_oauth_login',
      module: 'auth',
      recordId: user._id.toString(),
      req,
    });

    sendSuccess(res, {
      ...profile,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  })
);

// Google OAuth redirect routes
router.get('/google', (req: Request, res: Response, next) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    res.redirect(`${env.FRONTEND_URL}/login?error=google_not_configured`);
    return;
  }
  passport.authenticate('google', { scope: ['profile', 'email'], session: false })(req, res, next);
});

router.get('/google/callback', (req: Request, res: Response, next) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    res.redirect(`${env.FRONTEND_URL}/login?error=google_not_configured`);
    return;
  }
  passport.authenticate('google', { session: false }, async (err: Error | null, user: { _id: unknown; name: string; email: string; isSuperAdmin: boolean } | false) => {
    const uaInfo = parseUserAgent(req.headers['user-agent']);
    if (err || !user) {
      await LoginHistory.create({
        email: 'oauth-unknown',
        event: 'oauth_failed',
        loginMethod: 'google',
        result: 'failed',
        ipAddress: req.ip || req.socket?.remoteAddress,
        userAgent: req.headers['user-agent'],
        browser: uaInfo.browser,
        device: uaInfo.device,
        failureReason: err?.message || 'Google authentication failed',
      }).catch(() => {});
      const code = err?.message?.toLowerCase().includes('suspended') ? 'account_suspended' : 'oauth_failed';
      res.redirect(`${env.FRONTEND_URL}/login?error=${code}`);
      return;
    }

    const tokens = await createSessionTokens(user, req);
    setRefreshCookie(res, tokens.refreshToken);
    const profile = await buildUserPayload(String(user._id));

    await LoginHistory.create({
      userId: user._id,
      userName: user.name,
      email: user.email,
      assignedRole: profile.access.roleNames.join(', ') || (user.isSuperAdmin ? 'Super Admin' : 'Member'),
      organizationId: profile.activeOrganizationId,
      event: 'oauth_success',
      loginMethod: 'google',
      result: 'success',
      sessionId: tokens.sessionId,
      ipAddress: req.ip || req.socket?.remoteAddress,
      userAgent: req.headers['user-agent'],
      browser: uaInfo.browser,
      device: uaInfo.device,
    });

    await recordAuditLog({
      organizationId: profile.activeOrganizationId,
      userId: String(user._id),
      userEmail: user.email,
      userRole: profile.access.roleSlugs.join(','),
      action: 'user_oauth_login',
      module: 'auth',
      recordId: String(user._id),
      req,
    });

    res.redirect(
      `${env.FRONTEND_URL}/auth-success#token=${encodeURIComponent(tokens.accessToken)}&refresh=${encodeURIComponent(tokens.refreshToken)}`
    );
  })(req, res, next);
});

export default router;
