import crypto from 'crypto';
import {
  Organization,
  Role,
  SubscriptionPlan,
  UserMembership,
  IOrganization,
  IUser,
} from '../../models';
import { ConflictError } from '../../utils/errors';
import { ensureDefaultWorkflows } from '../approvals/approval.service';

export interface CompanyProvisionInput {
  organizationName: string;
  businessEmail?: string;
  contactPerson?: string;
  phone?: string;
  country?: string;
  businessType?: string;
  gstin?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

function makeUniqueSlug(baseName: string, fallbackPrefix = 'workspace'): string {
  const baseSlug =
    baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallbackPrefix;
  return `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
}

export async function provisionPersonalWorkspace(
  user: IUser,
  options: { throwIfExists?: boolean } = {}
): Promise<IOrganization> {
  const existingPersonal = await Organization.findOne({
    workspaceType: 'personal',
    ownerUserId: user._id,
  });

  if (existingPersonal) {
    if (options.throwIfExists) {
      throw new ConflictError('Personal workspace already exists for this account');
    }
    return existingPersonal;
  }

  const [individualRole, individualPlan, activeMembershipsCount] = await Promise.all([
    Role.findOne({ slug: 'individual_owner', organizationId: null }),
    SubscriptionPlan.findOne({ workspaceType: 'individual', isDefault: true, isActive: true }).then(
      (p) => p || SubscriptionPlan.findOne({ code: 'individual_standard', isActive: true })
    ),
    UserMembership.countDocuments({ userId: user._id, status: 'active' }),
  ]);

  const workspaceName = `${user.name.trim()}'s Personal Finance`;
  const org = await Organization.create({
    name: workspaceName,
    slug: makeUniqueSlug(`${user.name}-personal`, 'personal'),
    workspaceType: 'personal',
    ownerUserId: user._id,
    status: 'active',
    email: user.email,
    defaultCurrency: 'INR',
    planId: individualPlan?._id || null,
    subscription: {
      plan: individualPlan?.code || 'individual_standard',
      status: 'active',
      maxUsers: individualPlan?.limits?.maxUsers || 1,
      licenseKey: `LIC-P-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    },
    createdBy: user._id,
  });

  if (individualRole) {
    await UserMembership.create({
      userId: user._id,
      organizationId: org._id,
      roleIds: [individualRole._id],
      isDefault: activeMembershipsCount === 0,
      status: 'active',
      assignedBy: user._id,
    });
  }

  return org;
}

export async function provisionCompanyWorkspace(
  user: IUser,
  input: CompanyProvisionInput
): Promise<IOrganization> {
  const [companySuperAdminRole, legacyAdminRole, businessPlan, activeMembershipsCount] =
    await Promise.all([
      Role.findOne({ slug: 'company_super_admin', organizationId: null }),
      Role.findOne({ slug: 'admin', organizationId: null }),
      SubscriptionPlan.findOne({ code: 'enterprise', isActive: true }).then(
        (p) =>
          p || SubscriptionPlan.findOne({ workspaceType: 'business', isDefault: true, isActive: true })
      ),
      UserMembership.countDocuments({ userId: user._id, status: 'active' }),
    ]);

  const initialRole = companySuperAdminRole || legacyAdminRole;

  const org = await Organization.create({
    name: input.organizationName.trim(),
    slug: makeUniqueSlug(input.organizationName, 'company'),
    workspaceType: 'company',
    ownerUserId: null,
    status: 'active',
    email: input.businessEmail?.trim() || user.email,
    contactPerson: input.contactPerson?.trim() || user.name,
    phone: input.phone?.trim() || user.phoneNumber || undefined,
    businessType: input.businessType?.trim() || undefined,
    gstin: input.gstin?.trim().toUpperCase() || undefined,
    address: {
      line1: input.addressLine1?.trim() || undefined,
      city: input.city?.trim() || undefined,
      state: input.state?.trim() || undefined,
      postalCode: input.postalCode?.trim() || undefined,
      country: input.country?.trim() || 'India',
    },
    planId: businessPlan?._id || null,
    subscription: {
      plan: businessPlan?.code || 'enterprise',
      status: 'trial',
      maxUsers: businessPlan?.limits?.maxUsers || 50,
      licenseKey: `LIC-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
    createdBy: user._id,
  });

  if (initialRole) {
    await UserMembership.create({
      userId: user._id,
      organizationId: org._id,
      roleIds: [initialRole._id],
      isDefault: activeMembershipsCount === 0,
      status: 'active',
      assignedBy: user._id,
    });
  }

  await ensureDefaultWorkflows(org._id, user._id);
  return org;
}
