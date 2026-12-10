import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Employee, Organization, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { uploadExcelMemory } from '../../middleware/upload';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { toDecimal128 } from '../../utils/money';
import { recordAuditLog } from '../audit/audit.service';
import { resolveWorkspaceSubscription } from '../subscriptions/subscription.service';
import {
  buildExcelTemplateBuffer,
  parseUploadedSpreadsheet,
  pickField,
  pickNumericField,
} from '../../utils/bulkExcel';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

function sanitizeEmployee(empDoc: unknown, canReadBank: boolean) {
  const obj =
    typeof (empDoc as { toJSON?: () => Record<string, unknown> }).toJSON === 'function'
      ? (empDoc as { toJSON: () => Record<string, unknown> }).toJSON()
      : (empDoc as Record<string, unknown>);

  if (!canReadBank && obj.bankDetails && typeof obj.bankDetails === 'object') {
    const bd = obj.bankDetails as Record<string, string | undefined>;
    obj.bankDetails = {
      bankName: bd.bankName,
      accountNumber: bd.accountNumber ? `****${bd.accountNumber.slice(-4)}` : undefined,
      restricted: true,
    };
  }
  return obj;
}

router.get(
  '/',
  requirePermission('employees:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const search = (req.query.search as string)?.trim();
    const department = (req.query.department as string)?.trim();

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (department) filter.department = department;
    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { employeeCode: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Employee.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Employee.countDocuments(filter),
    ]);

    const canReadBank =
      req.auth!.isSuperAdmin || req.auth!.access.permissions.includes('employees:read_bank');

    sendPaginated(
      res,
      items.map((i) => sanitizeEmployee(i, canReadBank)),
      { page, limit, total, totalPages: Math.ceil(total / limit) }
    );
  })
);

router.get(
  '/bulk-template',
  requirePermission('employees:create'),
  asyncHandler(async (_req: Request, res: Response) => {
    const buffer = buildExcelTemplateBuffer('Employees', [
      {
        'Full Name': 'Priya Sharma',
        Email: 'priya.sharma@company.example',
        Department: 'Engineering',
        Designation: 'Senior Software Engineer',
        Phone: '+91 98765 11223',
        'Joining Date': '2026-01-15',
        Status: 'active',
        PAN: 'ABCDE1234F',
        'Bank Name': 'ICICI Bank',
        'Account Number': '102938475612',
        'IFSC Code': 'ICIC0000102',
        'Basic Salary': 70000,
        HRA: 28000,
        Allowances: 12000,
        'PF Deduction': 3600,
        'Tax Deduction': 9500,
        'Other Deductions': 0,
        Currency: 'INR',
      },
    ]);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="employees_import_template.xlsx"');
    res.send(buffer);
  })
);

router.get(
  '/:id',
  requirePermission('employees:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const employee = await Employee.findOne({ _id: req.params.id, organizationId: orgId });
    if (!employee) throw new NotFoundError('Employee not found');

    const canReadBank =
      req.auth!.isSuperAdmin || req.auth!.access.permissions.includes('employees:read_bank');

    if (canReadBank) {
      await recordAuditLog({
        organizationId: orgId,
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        userRole: req.auth!.access.roleSlugs.join(','),
        action: 'sensitive_employee_record_viewed',
        module: 'employees',
        recordId: employee._id.toString(),
        recordRef: `${employee.employeeCode} - ${employee.fullName}`,
        req,
      });
    }

    sendSuccess(res, sanitizeEmployee(employee, canReadBank));
  })
);

const employeeSchema = z.object({
  userId: z.string().optional().nullable(),
  fullName: z.string().min(2).max(120).trim(),
  email: z.string().email().toLowerCase().trim(),
  phone: z.string().max(30).trim().optional(),
  department: z.string().min(1).max(80).trim(),
  designation: z.string().max(80).trim().optional(),
  joiningDate: z.coerce.date().optional(),
  status: z.enum(['active', 'on_leave', 'terminated']).default('active'),
  pan: z.string().max(20).trim().optional(),
  bankDetails: z
    .object({
      accountHolderName: z.string().optional(),
      accountNumber: z.string().optional(),
      ifscCode: z.string().optional(),
      bankName: z.string().optional(),
    })
    .optional(),
  salaryStructure: z
    .object({
      basicSalary: z.coerce.number().min(0).default(0),
      hra: z.coerce.number().min(0).default(0),
      allowances: z.coerce.number().min(0).default(0),
      pfDeduction: z.coerce.number().min(0).default(0),
      taxDeduction: z.coerce.number().min(0).default(0),
      otherDeductions: z.coerce.number().min(0).default(0),
      currency: z.string().length(3).default('INR'),
    })
    .optional(),
});

router.post(
  '/',
  requirePermission('employees:create'),
  validate({ body: employeeSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const org = await Organization.findById(orgId);
    if (!org) throw new NotFoundError('Organization not found');
    const resolvedSub = await resolveWorkspaceSubscription(org);
    const currentEmployeesCount = await Employee.countDocuments({ organizationId: orgId });
    if (
      resolvedSub.effectiveLimits.maxEmployees > 0 &&
      currentEmployeesCount >= resolvedSub.effectiveLimits.maxEmployees
    ) {
      throw new ForbiddenError(
        'Organization employee limit reached for current subscription plan'
      );
    }

    const employeeCode = await getNextSequence(`employee:${orgId}`, 'EMP', 4);
    const ss = req.body.salaryStructure || {};

    const employee = await Employee.create({
      ...req.body,
      organizationId: orgId,
      employeeCode,
      salaryStructure: {
        basicSalary: toDecimal128(ss.basicSalary || 0),
        hra: toDecimal128(ss.hra || 0),
        allowances: toDecimal128(ss.allowances || 0),
        pfDeduction: toDecimal128(ss.pfDeduction || 0),
        taxDeduction: toDecimal128(ss.taxDeduction || 0),
        otherDeductions: toDecimal128(ss.otherDeductions || 0),
        currency: ss.currency || 'INR',
      },
      createdBy: req.auth!.userId,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'employee_created',
      module: 'employees',
      recordId: employee._id.toString(),
      recordRef: `${employee.employeeCode} - ${employee.fullName}`,
      req,
    });

    sendSuccess(res, employee, 201);
  })
);

router.post(
  '/bulk-upload',
  requirePermission('employees:create'),
  uploadExcelMemory.single('file'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw new BadRequestError('Excel (.xlsx) or CSV (.csv) file is required');
    const orgId = req.auth!.organizationId!;
    const rows = parseUploadedSpreadsheet(req.file);

    const existingEmployees = await Employee.find({ organizationId: orgId })
      .select('email')
      .lean();
    const org = await Organization.findById(orgId);
    const resolvedSub = org ? await resolveWorkspaceSubscription(org) : null;
    const maxEmployees = resolvedSub?.effectiveLimits.maxEmployees || 0;
    let currentEmpCount = existingEmployees.length;

    const seenEmails = new Set(
      existingEmployees.map((e) => String(e.email || '').trim().toLowerCase()).filter(Boolean)
    );

    const errors: Array<{ row: number; label: string; reason: string; type: 'duplicate' | 'validation' }> = [];
    const created: Array<{ _id: string; employeeCode: string; fullName: string; email: string }> = [];
    let skippedCount = 0;

    for (const { rowNumber, fields } of rows) {
      if (maxEmployees > 0 && currentEmpCount >= maxEmployees) {
        errors.push({
          row: rowNumber,
          label: `Row ${rowNumber}`,
          reason: `Employee limit (${maxEmployees}) reached for current subscription plan`,
          type: 'validation',
        });
        continue;
      }
      const fullName = pickField(fields, ['Full Name', 'Employee Name', 'Name', 'fullName']);
      const email = pickField(fields, ['Email', 'Work Email', 'Official Email', 'email']);
      const label = fullName || email || `Row ${rowNumber}`;

      const rawStatus = (pickField(fields, ['Status', 'status']) || 'active').toLowerCase();
      const normalizedStatus = ['active', 'on_leave', 'terminated'].includes(rawStatus)
        ? (rawStatus as 'active' | 'on_leave' | 'terminated')
        : 'active';

      const bankAcc = pickField(fields, ['Account Number', 'Bank Account', 'accountNumber']);
      const bankName = pickField(fields, ['Bank Name', 'bankName']);
      const ifscCode = pickField(fields, ['IFSC Code', 'IFSC', 'ifscCode']);
      const joiningRaw = pickField(fields, ['Joining Date', 'Join Date', 'Date of Joining', 'joiningDate']);
      const joiningDate = joiningRaw && !isNaN(new Date(joiningRaw).getTime()) ? joiningRaw : undefined;

      const candidate = {
        fullName: fullName || '',
        email: email || '',
        phone: pickField(fields, ['Phone', 'Phone Number', 'Mobile', 'phone']),
        department: pickField(fields, ['Department', 'Dept', 'department']) || '',
        designation: pickField(fields, ['Designation', 'Role', 'Title', 'designation']),
        joiningDate,
        status: normalizedStatus,
        pan: pickField(fields, ['PAN', 'PAN Number', 'pan']),
        bankDetails:
          bankAcc || bankName || ifscCode
            ? {
                accountHolderName: pickField(fields, ['Account Holder Name', 'accountHolderName']) || fullName,
                bankName,
                accountNumber: bankAcc,
                ifscCode,
              }
            : undefined,
        salaryStructure: {
          basicSalary: pickNumericField(fields, ['Basic Salary', 'Basic', 'basicSalary'], 0),
          hra: pickNumericField(fields, ['HRA', 'hra'], 0),
          allowances: pickNumericField(fields, ['Allowances', 'Special Allowance', 'allowances'], 0),
          pfDeduction: pickNumericField(fields, ['PF Deduction', 'PF', 'pfDeduction'], 0),
          taxDeduction: pickNumericField(fields, ['Tax Deduction', 'TDS', 'Tax (TDS)', 'taxDeduction'], 0),
          otherDeductions: pickNumericField(fields, ['Other Deductions', 'otherDeductions'], 0),
          currency: (pickField(fields, ['Currency', 'currency']) || 'INR').slice(0, 3).toUpperCase(),
        },
      };

      const parsed = employeeSchema.safeParse(candidate);
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; ');
        errors.push({ row: rowNumber, label, reason: msg, type: 'validation' });
        continue;
      }

      const normEmail = parsed.data.email.trim().toLowerCase();
      if (seenEmails.has(normEmail)) {
        skippedCount++;
        errors.push({
          row: rowNumber,
          label: `${parsed.data.fullName} (${normEmail})`,
          reason: `Duplicate employee email (${normEmail}) already exists`,
          type: 'duplicate',
        });
        continue;
      }

      const employeeCode = await getNextSequence(`employee:${orgId}`, 'EMP', 4);
      const ss = parsed.data.salaryStructure || {
        basicSalary: 0,
        hra: 0,
        allowances: 0,
        pfDeduction: 0,
        taxDeduction: 0,
        otherDeductions: 0,
        currency: 'INR',
      };

      const employee = await Employee.create({
        ...parsed.data,
        organizationId: orgId,
        employeeCode,
        salaryStructure: {
          basicSalary: toDecimal128(ss.basicSalary),
          hra: toDecimal128(ss.hra),
          allowances: toDecimal128(ss.allowances),
          pfDeduction: toDecimal128(ss.pfDeduction),
          taxDeduction: toDecimal128(ss.taxDeduction),
          otherDeductions: toDecimal128(ss.otherDeductions),
          currency: ss.currency || 'INR',
        },
        createdBy: req.auth!.userId,
      });

      seenEmails.add(normEmail);
      currentEmpCount += 1;
      created.push({
        _id: employee._id.toString(),
        employeeCode: employee.employeeCode,
        fullName: employee.fullName,
        email: employee.email,
      });
    }

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'employees_bulk_imported',
      module: 'employees',
      newValues: {
        fileName: req.file.originalname,
        totalRows: rows.length,
        importedCount: created.length,
        skippedCount,
        failedCount: errors.filter((e) => e.type === 'validation').length,
      },
      req,
    });

    sendSuccess(res, {
      totalRows: rows.length,
      importedCount: created.length,
      skippedCount,
      failedCount: errors.filter((e) => e.type === 'validation').length,
      errors,
      created,
    });
  })
);

router.put(
  '/:id',
  requirePermission('employees:update'),
  validate({ body: employeeSchema.partial() }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const employee = await Employee.findOne({ _id: req.params.id, organizationId: orgId });
    if (!employee) throw new NotFoundError('Employee not found');

    const { salaryStructure, ...rest } = req.body;
    Object.assign(employee, rest);

    if (salaryStructure) {
      employee.salaryStructure = {
        basicSalary: toDecimal128(salaryStructure.basicSalary ?? employee.salaryStructure.basicSalary),
        hra: toDecimal128(salaryStructure.hra ?? employee.salaryStructure.hra),
        allowances: toDecimal128(salaryStructure.allowances ?? employee.salaryStructure.allowances),
        pfDeduction: toDecimal128(salaryStructure.pfDeduction ?? employee.salaryStructure.pfDeduction),
        taxDeduction: toDecimal128(salaryStructure.taxDeduction ?? employee.salaryStructure.taxDeduction),
        otherDeductions: toDecimal128(
          salaryStructure.otherDeductions ?? employee.salaryStructure.otherDeductions
        ),
        currency: salaryStructure.currency ?? employee.salaryStructure.currency,
      };
    }

    await employee.save();

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'employee_updated',
      module: 'employees',
      recordId: employee._id.toString(),
      recordRef: employee.fullName,
      req,
    });

    sendSuccess(res, employee);
  })
);

router.delete(
  '/:id',
  requirePermission('employees:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const employee = await Employee.findOneAndDelete({ _id: req.params.id, organizationId: orgId });
    if (!employee) throw new NotFoundError('Employee not found');

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'employee_deleted',
      module: 'employees',
      recordId: employee._id.toString(),
      recordRef: employee.fullName,
      req,
    });

    sendSuccess(res, { message: 'Employee deleted' });
  })
);

export default router;
