import { Router, Request, Response } from 'express';
import * as XLSX from 'xlsx';
import { Expense, Income, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { uploadExcelMemory } from '../../middleware/upload';
import { sendSuccess } from '../../utils/apiResponse';
import { BadRequestError } from '../../utils/errors';
import { calculateGstAndTds, toDecimal128 } from '../../utils/money';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.post(
  '/upload',
  requirePermission(['expenses:create', 'income:create']),
  uploadExcelMemory.single('file'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new BadRequestError('Excel/CSV file is required');
    const dataType = String(req.body.dataType || 'expense');
    if (!['vendor', 'employee', 'income'].includes(dataType)) {
      throw new BadRequestError('dataType must be vendor, employee, or income');
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    let importedCount = 0;

    for (const sheetName of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName]);
      for (const row of rows) {
        if (dataType === 'income') {
          const amount = Number(row['Amount Received'] || row['Amount'] || row['amount'] || 0);
          if (amount <= 0) continue;
          const dateVal = row['Date'] ? new Date(String(row['Date'])) : new Date();
          const year = isNaN(dateVal.getTime()) ? new Date().getFullYear() : dateVal.getFullYear();
          const incomeNumber = await getNextSequence(`income:${req.auth!.organizationId}:${year}`, `INC-${year}`, 4);
          await Income.create({
            organizationId: req.auth!.organizationId,
            incomeNumber,
            date: isNaN(dateVal.getTime()) ? new Date() : dateVal,
            source: String(row['Source'] || row['source'] || 'Imported Income'),
            category: String(row['Category'] || row['category'] || 'Sales'),
            currency: 'INR',
            exchangeRate: toDecimal128(1, 6),
            originalAmount: toDecimal128(amount),
            gstAmount: toDecimal128(0),
            totalAmount: toDecimal128(amount),
            baseCurrencyAmount: toDecimal128(amount),
            paymentMethod: String(row['Payment Method'] || 'Bank Transfer'),
            status: 'Received',
            createdBy: req.auth!.userId,
          });
          importedCount++;
        } else {
          const amount = Number(row['Amount'] || row['Amount Paid'] || row['Total Amount'] || 0);
          if (amount <= 0) continue;
          const gstRate = Number(row['GST Rate'] || 0);
          const calc = calculateGstAndTds({
            amount,
            gstRatePercent: gstRate,
            supplyType: 'intra_state',
            isTaxInclusive: true,
          });
          const dateVal = row['Date'] ? new Date(String(row['Date'])) : new Date();
          const year = isNaN(dateVal.getTime()) ? new Date().getFullYear() : dateVal.getFullYear();
          const expenseNumber = await getNextSequence(
            `expense:${req.auth!.organizationId}:${year}`,
            `EXP-${year}`,
            4
          );

          await Expense.create({
            organizationId: req.auth!.organizationId,
            expenseNumber,
            expenseType: dataType === 'vendor' ? 'vendor' : 'employee',
            category: String(row['Category'] || row['Expense Type'] || 'General'),
            expenseDate: isNaN(dateVal.getTime()) ? new Date() : dateVal,
            description: String(row['Description'] || row['Remarks'] || 'Imported Expense'),
            vendorName: dataType === 'vendor' ? String(row['Vendor Name'] || 'Imported Vendor') : undefined,
            employeeName: dataType === 'employee' ? String(row['Employee Name'] || req.auth!.name) : undefined,
            invoiceNumber: row['Invoice Number'] ? String(row['Invoice Number']) : undefined,
            currency: 'INR',
            exchangeRate: toDecimal128(1, 6),
            baseAmount: toDecimal128(calc.baseAmount),
            cgstRate: toDecimal128(calc.cgstRate),
            sgstRate: toDecimal128(calc.sgstRate),
            igstRate: toDecimal128(calc.igstRate),
            cgstAmount: toDecimal128(calc.cgstAmount),
            sgstAmount: toDecimal128(calc.sgstAmount),
            igstAmount: toDecimal128(calc.igstAmount),
            totalTaxAmount: toDecimal128(calc.totalTaxAmount),
            grossAmount: toDecimal128(calc.grossAmount),
            netPayableAmount: toDecimal128(calc.netPayableAmount),
            baseCurrencyBaseAmount: toDecimal128(calc.baseCurrencyBaseAmount),
            baseCurrencyTaxAmount: toDecimal128(calc.baseCurrencyTaxAmount),
            baseCurrencyGrossAmount: toDecimal128(calc.baseCurrencyGrossAmount),
            baseCurrencyNetPayable: toDecimal128(calc.baseCurrencyNetPayable),
            approvalStatus: 'Pending',
            paymentStatus: 'Not Paid',
            createdBy: req.auth!.userId,
          });
          importedCount++;
        }
      }
    }

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'excel_imported',
      module: 'expenses',
      newValues: { dataType, importedCount },
      req,
    });

    sendSuccess(res, { importedCount, dataType });
  })
);

export default router;
