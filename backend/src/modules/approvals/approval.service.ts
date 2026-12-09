import mongoose from 'mongoose';
import {
  ApprovalWorkflow,
  ApprovalRequest,
  Expense,
  PayrollRun,
  Invoice,
  Payment,
} from '../../models';
import { toDecimal128, toDecimal } from '../../utils/money';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { createNotification, notifyRoleMembers } from '../notifications/notification.service';
import { recordAuditLog } from '../audit/audit.service';
import { postExpenseApprovalJournal } from '../accounting/accounting.service';
import { checkBudgetThresholdsForExpense } from '../automation/automation.service';

export async function ensureDefaultWorkflows(
  organizationId: mongoose.Types.ObjectId | string,
  userId?: mongoose.Types.ObjectId | string
): Promise<void> {
  const existing = await ApprovalWorkflow.countDocuments({ organizationId });
  if (existing > 0) return;

  await ApprovalWorkflow.create([
    {
      organizationId,
      name: 'Standard Expense Approval',
      entityType: 'expense',
      minAmount: toDecimal128(0),
      maxAmount: null,
      stages: [
        {
          order: 1,
          name: 'Finance Manager Review',
          requiredRoleSlug: 'finance_manager',
          escalationHours: 48,
          escalateToRoleSlug: 'admin',
        },
        {
          order: 2,
          name: 'Admin Final Approval',
          requiredRoleSlug: 'admin',
          escalationHours: 72,
          escalateToRoleSlug: 'super_admin',
        },
      ],
      isActive: true,
      createdBy: userId,
    },
    {
      organizationId,
      name: 'Monthly Payroll Approval',
      entityType: 'payroll',
      minAmount: toDecimal128(0),
      maxAmount: null,
      stages: [
        {
          order: 1,
          name: 'Finance Manager Verification',
          requiredRoleSlug: 'finance_manager',
          escalationHours: 24,
          escalateToRoleSlug: 'admin',
        },
        {
          order: 2,
          name: 'Admin Payroll Release',
          requiredRoleSlug: 'admin',
          escalationHours: 48,
        },
      ],
      isActive: true,
      createdBy: userId,
    },
  ]);
}

export async function initiateApprovalRequest(params: {
  organizationId: string;
  entityType: 'expense' | 'payroll' | 'invoice' | 'payment';
  entityId: string;
  entityNumber: string;
  amount: string | number;
  requestedBy: string;
  actorName: string;
}) {
  const numericAmount = toDecimal(params.amount);

  // Find matching active workflow by entityType and amount range
  const workflows = await ApprovalWorkflow.find({
    organizationId: params.organizationId,
    entityType: params.entityType,
    isActive: true,
  }).sort({ minAmount: -1 });

  const matched =
    workflows.find((wf) => {
      const min = toDecimal(wf.minAmount);
      const max = wf.maxAmount ? toDecimal(wf.maxAmount) : null;
      return numericAmount.gte(min) && (!max || numericAmount.lte(max));
    }) || workflows[0];

  if (!matched || matched.stages.length === 0) {
    return null;
  }

  const firstStage = matched.stages[0];
  const dueAt = new Date(Date.now() + (firstStage.escalationHours || 48) * 60 * 60 * 1000);

  const request = await ApprovalRequest.create({
    organizationId: params.organizationId,
    workflowId: matched._id,
    entityType: params.entityType,
    entityId: params.entityId,
    entityNumber: params.entityNumber,
    amount: toDecimal128(params.amount),
    currentStageIndex: 0,
    stages: matched.stages,
    status: 'Pending',
    history: [
      {
        stageOrder: 0,
        stageName: 'Submission',
        action: 'submitted',
        actorId: params.requestedBy,
        actorName: params.actorName,
        comment: 'Submitted for approval',
        timestamp: new Date(),
      },
    ],
    requestedBy: params.requestedBy,
    dueAt,
  });

  await notifyRoleMembers(params.organizationId, firstStage.requiredRoleSlug, {
    type: 'approval',
    title: `Approval Required: ${params.entityNumber}`,
    message: `${params.entityType.toUpperCase()} ${params.entityNumber} requires your review (${firstStage.name}).`,
    link: '/approvals',
  });

  return request;
}

export async function processApprovalDecision(params: {
  requestId: string;
  organizationId: string;
  decision: 'approve' | 'reject';
  comment?: string;
  actorId: string;
  actorName: string;
  actorRoleSlugs: string[];
  isSuperAdmin: boolean;
}) {
  const approval = await ApprovalRequest.findOne({
    _id: params.requestId,
    organizationId: params.organizationId,
  });

  if (!approval) throw new NotFoundError('Approval request not found');
  if (approval.status !== 'Pending' && approval.status !== 'Escalated') {
    throw new BadRequestError(`Approval request is already ${approval.status}`);
  }

  const currentStage = approval.stages[approval.currentStageIndex];
  if (!currentStage) throw new BadRequestError('Invalid workflow stage');

  const canAct =
    params.isSuperAdmin ||
    params.actorRoleSlugs.includes('admin') ||
    params.actorRoleSlugs.includes(currentStage.requiredRoleSlug) ||
    (approval.status === 'Escalated' &&
      currentStage.escalateToRoleSlug &&
      params.actorRoleSlugs.includes(currentStage.escalateToRoleSlug));

  if (!canAct) {
    throw new ForbiddenError(
      `Stage "${currentStage.name}" requires role "${currentStage.requiredRoleSlug}"`
    );
  }

  if (params.decision === 'reject') {
    if (!params.comment?.trim()) {
      throw new BadRequestError('Rejection reason/comment is required');
    }

    approval.status = 'Rejected';
    approval.history.push({
      stageOrder: currentStage.order,
      stageName: currentStage.name,
      action: 'rejected',
      actorId: new mongoose.Types.ObjectId(params.actorId),
      actorName: params.actorName,
      comment: params.comment.trim(),
      timestamp: new Date(),
    });
    await approval.save();

    await syncEntityApprovalState(
      approval.entityType,
      approval.entityId.toString(),
      'Rejected',
      params.actorId,
      params.comment.trim()
    );

    await createNotification({
      organizationId: params.organizationId,
      userId: approval.requestedBy,
      type: 'rejection',
      title: `${approval.entityNumber} Rejected`,
      message: `Rejected at "${currentStage.name}": ${params.comment.trim()}`,
      link: '/approvals',
    });

    await recordAuditLog({
      organizationId: params.organizationId,
      userId: params.actorId,
      action: `${approval.entityType}_rejected`,
      module: 'approvals',
      recordId: approval.entityId.toString(),
      recordRef: approval.entityNumber,
      newValues: { stage: currentStage.name, reason: params.comment.trim() },
    });

    return approval;
  }

  // Approve current stage
  approval.history.push({
    stageOrder: currentStage.order,
    stageName: currentStage.name,
    action: 'approved',
    actorId: new mongoose.Types.ObjectId(params.actorId),
    actorName: params.actorName,
    comment: params.comment?.trim() || 'Approved',
    timestamp: new Date(),
  });

  const nextIndex = approval.currentStageIndex + 1;
  if (nextIndex < approval.stages.length) {
    approval.currentStageIndex = nextIndex;
    const nextStage = approval.stages[nextIndex];
    approval.dueAt = new Date(Date.now() + (nextStage.escalationHours || 48) * 60 * 60 * 1000);
    await approval.save();

    await syncEntityApprovalState(
      approval.entityType,
      approval.entityId.toString(),
      'Under Review',
      params.actorId
    );

    await notifyRoleMembers(params.organizationId, nextStage.requiredRoleSlug, {
      type: 'approval',
      title: `Approval Required: ${approval.entityNumber}`,
      message: `${approval.entityNumber} moved to "${nextStage.name}".`,
      link: '/approvals',
    });
  } else {
    approval.status = 'Approved';
    await approval.save();

    await syncEntityApprovalState(
      approval.entityType,
      approval.entityId.toString(),
      'Approved',
      params.actorId
    );

    if (approval.entityType === 'expense') {
      const exp = await Expense.findById(approval.entityId);
      if (exp) {
        await postExpenseApprovalJournal({
          organizationId: params.organizationId,
          expenseId: exp._id.toString(),
          expenseNumber: exp.expenseNumber,
          expenseType: exp.expenseType,
          expenseDate: exp.expenseDate,
          baseAmount: exp.baseCurrencyBaseAmount.toString(),
          taxAmount: exp.baseCurrencyTaxAmount.toString(),
          tdsAmount: exp.baseCurrencyTdsAmount.toString(),
          netPayable: exp.baseCurrencyNetPayable.toString(),
          actorId: params.actorId,
        });
        await checkBudgetThresholdsForExpense(params.organizationId, exp.category, exp.expenseDate);
      }
    }

    await createNotification({
      organizationId: params.organizationId,
      userId: approval.requestedBy,
      type: 'approval',
      title: `${approval.entityNumber} Approved`,
      message: `Your ${approval.entityType} request ${approval.entityNumber} has been fully approved.`,
      link: '/approvals',
    });
  }

  await recordAuditLog({
    organizationId: params.organizationId,
    userId: params.actorId,
    action: `${approval.entityType}_stage_approved`,
    module: 'approvals',
    recordId: approval.entityId.toString(),
    recordRef: approval.entityNumber,
    newValues: { stage: currentStage.name, finalStatus: approval.status },
  });

  return approval;
}

async function syncEntityApprovalState(
  entityType: 'expense' | 'payroll' | 'invoice' | 'payment',
  entityId: string,
  state: 'Under Review' | 'Approved' | 'Rejected',
  actorId: string,
  rejectionReason?: string
): Promise<void> {
  if (entityType === 'expense') {
    await Expense.findByIdAndUpdate(entityId, {
      approvalStatus: state,
      ...(state === 'Approved' ? { approvedBy: actorId, approvedAt: new Date() } : {}),
      ...(state === 'Rejected' ? { rejectionReason } : {}),
    });
  } else if (entityType === 'payroll') {
    const mapped =
      state === 'Approved' ? 'Approved' : state === 'Rejected' ? 'Cancelled' : 'Pending Approval';
    await PayrollRun.findByIdAndUpdate(entityId, {
      status: mapped,
      ...(state === 'Approved' ? { approvedBy: actorId, approvedAt: new Date() } : {}),
      ...(state === 'Rejected' ? { rejectionReason } : {}),
    });
  } else if (entityType === 'invoice') {
    if (state === 'Approved') {
      await Invoice.findByIdAndUpdate(entityId, { status: 'Issued' });
    } else if (state === 'Rejected') {
      await Invoice.findByIdAndUpdate(entityId, { status: 'Cancelled' });
    }
  } else if (entityType === 'payment') {
    if (state === 'Rejected') {
      await Payment.findByIdAndUpdate(entityId, { status: 'Failed', failureReason: rejectionReason });
    }
  }
}
