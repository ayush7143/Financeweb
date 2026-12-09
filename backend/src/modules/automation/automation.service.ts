import {
  Budget,
  Expense,
  Invoice,
  Organization,
  ApprovalRequest,
  RecurringTemplate,
  getNextSequence,
} from '../../models';
import { addMoney, calculateGstAndTds, toDecimal, toDecimal128 } from '../../utils/money';
import { notifyRoleMembers } from '../notifications/notification.service';
import { recordAuditLog } from '../audit/audit.service';

function advanceDate(date: Date, frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'): Date {
  const next = new Date(date);
  if (frequency === 'daily') next.setDate(next.getDate() + 1);
  else if (frequency === 'weekly') next.setDate(next.getDate() + 7);
  else if (frequency === 'monthly') next.setMonth(next.getMonth() + 1);
  else if (frequency === 'quarterly') next.setMonth(next.getMonth() + 3);
  else if (frequency === 'yearly') next.setFullYear(next.getFullYear() + 1);
  return next;
}

export async function checkBudgetThresholdsForExpense(
  organizationId: string,
  category: string,
  expenseDate: Date
): Promise<number> {
  const year = expenseDate.getFullYear();
  const budgets = await Budget.find({
    organizationId,
    fiscalYear: year,
    category: { $regex: `^${category}$`, $options: 'i' },
  });

  if (budgets.length === 0) return 0;

  const expenses = await Expense.find({
    organizationId,
    category: { $regex: `^${category}$`, $options: 'i' },
    approvalStatus: { $ne: 'Rejected' },
    expenseDate: {
      $gte: new Date(year, 0, 1),
      $lte: new Date(year, 11, 31, 23, 59, 59),
    },
  }).select('baseCurrencyNetPayable');

  const actual = addMoney(...expenses.map((e) => e.baseCurrencyNetPayable));
  let alertsSent = 0;

  for (const b of budgets) {
    const allocated = toDecimal(b.allocatedAmount);
    if (allocated.lte(0)) continue;
    const pct = Number(actual.div(allocated).times(100).toFixed(1));
    if (pct >= b.alertThresholdPercent) {
      await notifyRoleMembers(organizationId, 'finance_manager', {
        type: 'system',
        category: 'budgetAlerts',
        title: `Budget Alert: ${b.name} (${pct}%)`,
        message: `${b.category} spending reached ${pct}% of allocated budget (${actual.toFixed(2)} / ${allocated.toFixed(2)}).`,
        link: '/budgets',
      });
      alertsSent++;
    }
  }

  return alertsSent;
}

export async function checkTransactionAnomaly(params: {
  organizationId: string;
  category: string;
  amount: string | number;
  expenseNumber: string;
  expenseId: string;
}): Promise<boolean> {
  const history = await Expense.find({
    organizationId: params.organizationId,
    category: params.category,
    _id: { $ne: params.expenseId },
    approvalStatus: { $ne: 'Rejected' },
  })
    .select('baseCurrencyNetPayable')
    .limit(50);

  if (history.length < 3) return false;

  const sum = addMoney(...history.map((h) => h.baseCurrencyNetPayable));
  const avg = sum.div(history.length);
  const current = toDecimal(params.amount);

  if (avg.gt(0) && current.gt(avg.times(3))) {
    await notifyRoleMembers(params.organizationId, 'finance_manager', {
      type: 'system',
      category: 'expenseEvents',
      title: `Anomaly Alert: ${params.expenseNumber}`,
      message: `${params.expenseNumber} (${current.toFixed(2)}) is >3x the historical average (${avg.toFixed(2)}) for ${params.category}.`,
      link: '/expenses',
    });
    await recordAuditLog({
      organizationId: params.organizationId,
      action: 'expense_anomaly_detected',
      module: 'automation',
      recordId: params.expenseId,
      recordRef: params.expenseNumber,
      newValues: { amount: current.toFixed(2), categoryAverage: avg.toFixed(2) },
    });
    return true;
  }

  return false;
}

/**
 * Idempotent scheduled automation runner for an organization (or all active orgs).
 * Processes: recurring expenses/invoices, overdue invoices, overdue approval escalations,
 * and subscription expiry reminders.
 */
export async function runOrganizationAutomations(organizationId?: string) {
  const now = new Date();
  const orgFilter = organizationId ? { _id: organizationId, status: 'active' } : { status: 'active' };
  const orgs = await Organization.find(orgFilter);

  const stats = {
    recurringCreated: 0,
    invoicesMarkedOverdue: 0,
    approvalsEscalated: 0,
    subscriptionAlerts: 0,
  };

  for (const org of orgs) {
    const orgId = org._id.toString();

    // 1. Recurring expenses & invoices
    const dueTemplates = await RecurringTemplate.find({
      organizationId: org._id,
      isActive: true,
      nextRunDate: { $lte: now },
    });

    for (const tpl of dueTemplates) {
      const runKey = `${tpl._id.toString()}:${tpl.nextRunDate.toISOString().slice(0, 10)}`;
      if (tpl.lastRunKey === runKey) continue; // Idempotency guard

      const payload = tpl.payload as Record<string, unknown>;
      const year = now.getFullYear();

      if (tpl.templateType === 'expense') {
        const calc = calculateGstAndTds({
          amount: Number(payload.amount || 0),
          gstRatePercent: Number(payload.gstRatePercent || 0),
          tdsRatePercent: Number(payload.tdsRatePercent || 0),
          supplyType: (payload.supplyType as 'intra_state' | 'inter_state' | 'exempt' | 'zero_rated') || 'intra_state',
          isTaxInclusive: Boolean(payload.isTaxInclusive),
        });
        const expenseNumber = await getNextSequence(`expense:${orgId}:${year}`, `EXP-${year}`, 4);
        await Expense.create({
          organizationId: org._id,
          expenseNumber,
          expenseType: payload.expenseType || 'vendor',
          category: String(payload.category || 'Software/Licenses'),
          expenseDate: now,
          description: `${String(payload.description || tpl.name)} (Recurring)`,
          vendorId: payload.vendorId || null,
          vendorName: payload.vendorName,
          currency: String(payload.currency || 'INR'),
          exchangeRate: toDecimal128(1, 6),
          baseAmount: toDecimal128(calc.baseAmount),
          cgstRate: toDecimal128(calc.cgstRate),
          sgstRate: toDecimal128(calc.sgstRate),
          igstRate: toDecimal128(calc.igstRate),
          cgstAmount: toDecimal128(calc.cgstAmount),
          sgstAmount: toDecimal128(calc.sgstAmount),
          igstAmount: toDecimal128(calc.igstAmount),
          totalTaxAmount: toDecimal128(calc.totalTaxAmount),
          tdsRate: toDecimal128(calc.tdsRate),
          tdsAmount: toDecimal128(calc.tdsAmount),
          grossAmount: toDecimal128(calc.grossAmount),
          netPayableAmount: toDecimal128(calc.netPayableAmount),
          baseCurrencyBaseAmount: toDecimal128(calc.baseCurrencyBaseAmount),
          baseCurrencyTaxAmount: toDecimal128(calc.baseCurrencyTaxAmount),
          baseCurrencyGrossAmount: toDecimal128(calc.baseCurrencyGrossAmount),
          baseCurrencyTdsAmount: toDecimal128(calc.baseCurrencyTdsAmount),
          baseCurrencyNetPayable: toDecimal128(calc.baseCurrencyNetPayable),
          approvalStatus: 'Pending',
          paymentStatus: 'Not Paid',
          createdBy: tpl.createdBy,
        });
        stats.recurringCreated++;
      } else if (tpl.templateType === 'invoice') {
        const amount = Number(payload.amount || 0);
        const gstRate = Number(payload.gstRate || 18);
        const calc = calculateGstAndTds({
          amount,
          gstRatePercent: gstRate,
          supplyType: 'intra_state',
          isTaxInclusive: false,
        });
        const invoiceNumber = await getNextSequence(`invoice:${orgId}:${year}`, `CINV-${year}`, 4);
        const dueDate = new Date(now);
        dueDate.setDate(dueDate.getDate() + 30);
        await Invoice.create({
          organizationId: org._id,
          invoiceNumber,
          invoiceType: payload.invoiceType === 'vendor' ? 'vendor' : 'customer',
          partyName: String(payload.partyName || tpl.name),
          issueDate: now,
          dueDate,
          currency: String(payload.currency || 'INR'),
          exchangeRate: toDecimal128(1, 6),
          supplyType: 'intra_state',
          lineItems: [
            {
              description: `${String(payload.description || tpl.name)} (Recurring)`,
              quantity: 1,
              unitPrice: toDecimal128(amount),
              gstRate,
              baseAmount: toDecimal128(calc.baseAmount),
              taxAmount: toDecimal128(calc.totalTaxAmount),
              totalAmount: toDecimal128(calc.grossAmount),
            },
          ],
          subTotal: toDecimal128(calc.baseAmount),
          cgstAmount: toDecimal128(calc.cgstAmount),
          sgstAmount: toDecimal128(calc.sgstAmount),
          igstAmount: toDecimal128(calc.igstAmount),
          totalTaxAmount: toDecimal128(calc.totalTaxAmount),
          tdsRate: toDecimal128(0),
          tdsAmount: toDecimal128(0),
          totalAmount: toDecimal128(calc.grossAmount),
          paidAmount: toDecimal128(0),
          balanceDue: toDecimal128(calc.grossAmount),
          status: 'Issued',
          createdBy: tpl.createdBy,
        });
        stats.recurringCreated++;
      }

      tpl.lastRunAt = now;
      tpl.lastRunKey = runKey;
      tpl.nextRunDate = advanceDate(tpl.nextRunDate, tpl.frequency);
      await tpl.save();

      await recordAuditLog({
        organizationId: org._id,
        userId: tpl.createdBy,
        action: 'recurring_template_executed',
        module: 'automation',
        recordId: tpl._id.toString(),
        recordRef: tpl.name,
      });
    }

    // 2. Mark overdue invoices & send reminders
    const overdueInvoices = await Invoice.find({
      organizationId: org._id,
      status: { $in: ['Issued', 'Partially Paid'] },
      dueDate: { $lt: now },
    });

    for (const inv of overdueInvoices) {
      inv.status = 'Overdue';
      await inv.save();
      stats.invoicesMarkedOverdue++;
      await notifyRoleMembers(orgId, 'finance_manager', {
        type: 'invoice',
        category: 'invoiceReminders',
        title: `Overdue Invoice: ${inv.invoiceNumber}`,
        message: `Invoice ${inv.invoiceNumber} for ${inv.partyName} is past due (${inv.balanceDue.toString()} ${inv.currency}).`,
        link: '/invoices',
      });
    }

    // 3. Escalate overdue approval requests
    const overdueApprovals = await ApprovalRequest.find({
      organizationId: org._id,
      status: 'Pending',
      dueAt: { $lt: now },
    });
    for (const item of overdueApprovals) {
      const stage = item.stages[item.currentStageIndex];
      item.status = 'Escalated';
      item.history.push({
        stageOrder: stage?.order || 1,
        stageName: stage?.name || 'Stage',
        action: 'escalated',
        actorId: item.requestedBy,
        actorName: 'Automated Escalation',
        comment: `SLA exceeded; escalated to ${stage?.escalateToRoleSlug || 'admin'}`,
        timestamp: now,
      });
      await item.save();
      stats.approvalsEscalated++;
      await notifyRoleMembers(orgId, stage?.escalateToRoleSlug || 'admin', {
        type: 'escalation',
        category: 'approvalEvents',
        title: `Approval Escalated: ${item.entityNumber}`,
        message: `${item.entityNumber} exceeded SLA and was escalated.`,
        link: '/approvals',
      });
    }

    // 4. Subscription / License expiry reminders (within 14 days)
    if (org.subscription?.expiresAt) {
      const daysLeft = Math.ceil(
        (new Date(org.subscription.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysLeft >= 0 && daysLeft <= 14) {
        await notifyRoleMembers(orgId, 'admin', {
          type: 'system',
          title: `Subscription Expiring in ${daysLeft} Day(s)`,
          message: `Organization license ${org.subscription.licenseKey} expires on ${new Date(org.subscription.expiresAt).toISOString().slice(0, 10)}.`,
          link: '/organizations',
        });
        stats.subscriptionAlerts++;
      }
    }
  }

  return stats;
}
