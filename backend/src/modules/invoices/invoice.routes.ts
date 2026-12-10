import { Router, Request, Response } from 'express';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { Invoice, Organization, Vendor, getNextSequence } from '../../models';
import {
  authenticate,
  asyncHandler,
  requirePermission,
  requireOrganization,
  requireWorkspaceType,
  requireActiveSubscription,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { uploadAttachment, verifyDiskAttachmentsMagicBytes } from '../../middleware/upload';
import { sendSuccess, sendPaginated } from '../../utils/apiResponse';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { calculateGstAndTds, roundMoney, toDecimal, toDecimal128 } from '../../utils/money';
import { currencyService } from '../../services/currency.service';
import { generateInvoicePdfBuffer } from '../../services/pdf.service';
import { recordAuditLog } from '../audit/audit.service';

const router = Router();
router.use(
  authenticate,
  requireOrganization,
  requireWorkspaceType('company'),
  requireActiveSubscription
);

router.get(
  '/',
  requirePermission('invoices:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const filter: Record<string, unknown> = { organizationId: orgId };
    if (req.query.invoiceType) filter.invoiceType = req.query.invoiceType;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) {
      const s = String(req.query.search).trim();
      filter.$or = [
        { invoiceNumber: { $regex: s, $options: 'i' } },
        { partyName: { $regex: s, $options: 'i' } },
        { partyGstin: { $regex: s, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ issueDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Invoice.countDocuments(filter),
    ]);

    sendPaginated(res, items, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  })
);

const invoiceLineSchema = z.object({
  description: z.string().min(1).max(240),
  hsnSac: z.string().max(20).optional(),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().min(0),
  gstRate: z.coerce.number().min(0).max(100).default(18),
});

const createInvoiceSchema = z.object({
  invoiceType: z.enum(['vendor', 'customer']),
  vendorId: z.string().optional().nullable(),
  partyName: z.string().min(2).max(150).trim(),
  partyEmail: z.string().email().optional().or(z.literal('')),
  partyGstin: z.string().max(20).trim().optional(),
  partyAddress: z.string().max(300).trim().optional(),
  issueDate: z.coerce.date(),
  dueDate: z.coerce.date(),
  currency: z.string().length(3).default('INR'),
  supplyType: z.enum(['intra_state', 'inter_state', 'exempt', 'zero_rated']).default('intra_state'),
  tdsRatePercent: z.coerce.number().min(0).max(100).default(0),
  lineItems: z.array(invoiceLineSchema).min(1),
  status: z.enum(['Draft', 'Issued']).default('Issued'),
  notes: z.string().max(500).optional(),
});

router.post(
  '/',
  requirePermission('invoices:create'),
  validate({ body: createInvoiceSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const body = req.body;

    if (body.vendorId) {
      const v = await Vendor.findOne({ _id: body.vendorId, organizationId: orgId });
      if (!v) throw new BadRequestError('Vendor not found in this organization');
    }

    if (req.body.externalInvoiceRef) {
      const dup = await Invoice.findOne({
        organizationId: orgId,
        partyName: body.partyName,
        notes: { $regex: String(req.body.externalInvoiceRef), $options: 'i' },
        status: { $ne: 'Cancelled' },
      });
      if (dup) throw new ConflictError('Duplicate invoice reference detected for this party');
    }

    const fxRate = await currencyService.getExchangeRate(body.currency, 'INR');

    let subTotal = new Decimal(0);
    let cgstTotal = new Decimal(0);
    let sgstTotal = new Decimal(0);
    let igstTotal = new Decimal(0);
    let taxTotal = new Decimal(0);

    const computedLines = body.lineItems.map((line: z.infer<typeof invoiceLineSchema>) => {
      const lineBase = roundMoney(new Decimal(line.quantity).times(line.unitPrice), 2);
      const lineCalc = calculateGstAndTds({
        amount: lineBase,
        gstRatePercent: line.gstRate,
        tdsRatePercent: 0,
        supplyType: body.supplyType,
        isTaxInclusive: false,
      });

      subTotal = subTotal.plus(lineCalc.baseAmount);
      cgstTotal = cgstTotal.plus(lineCalc.cgstAmount);
      sgstTotal = sgstTotal.plus(lineCalc.sgstAmount);
      igstTotal = igstTotal.plus(lineCalc.igstAmount);
      taxTotal = taxTotal.plus(lineCalc.totalTaxAmount);

      return {
        description: line.description,
        hsnSac: line.hsnSac,
        quantity: line.quantity,
        unitPrice: toDecimal128(line.unitPrice),
        gstRate: body.supplyType === 'exempt' || body.supplyType === 'zero_rated' ? 0 : line.gstRate,
        baseAmount: toDecimal128(lineCalc.baseAmount),
        taxAmount: toDecimal128(lineCalc.totalTaxAmount),
        totalAmount: toDecimal128(lineCalc.grossAmount),
      };
    });

    const tdsAmount = roundMoney(subTotal.times(body.tdsRatePercent).div(100), 2);
    const totalAmount = roundMoney(subTotal.plus(taxTotal).minus(tdsAmount), 2);
    const year = new Date(body.issueDate).getFullYear();
    const prefix = body.invoiceType === 'customer' ? `CINV-${year}` : `VINV-${year}`;
    const invoiceNumber = await getNextSequence(`invoice:${orgId}:${year}`, prefix, 4);

    const invoice = await Invoice.create({
      organizationId: orgId,
      invoiceNumber,
      invoiceType: body.invoiceType,
      vendorId: body.vendorId || null,
      partyName: body.partyName,
      partyEmail: body.partyEmail || undefined,
      partyGstin: body.partyGstin,
      partyAddress: body.partyAddress,
      issueDate: body.issueDate,
      dueDate: body.dueDate,
      currency: body.currency.toUpperCase(),
      exchangeRate: toDecimal128(fxRate, 6),
      supplyType: body.supplyType,
      lineItems: computedLines,
      subTotal: toDecimal128(subTotal),
      cgstAmount: toDecimal128(cgstTotal),
      sgstAmount: toDecimal128(sgstTotal),
      igstAmount: toDecimal128(igstTotal),
      totalTaxAmount: toDecimal128(taxTotal),
      tdsRate: toDecimal128(body.tdsRatePercent),
      tdsAmount: toDecimal128(tdsAmount),
      totalAmount: toDecimal128(totalAmount),
      paidAmount: toDecimal128(0),
      balanceDue: toDecimal128(totalAmount),
      status: body.status,
      notes: body.notes,
      createdBy: req.auth!.userId,
    });

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      action: 'invoice_created',
      module: 'invoices',
      recordId: invoice._id.toString(),
      recordRef: invoice.invoiceNumber,
      newValues: { totalAmount: totalAmount.toFixed(2), invoiceType: invoice.invoiceType },
      req,
    });

    sendSuccess(res, invoice, 201);
  })
);

router.get(
  '/:id',
  requirePermission('invoices:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await Invoice.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!invoice) throw new NotFoundError('Invoice not found');
    sendSuccess(res, invoice);
  })
);

router.get(
  '/:id/pdf',
  requirePermission(['invoices:read', 'invoices:export']),
  asyncHandler(async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId!;
    const [invoice, org] = await Promise.all([
      Invoice.findOne({ _id: req.params.id, organizationId: orgId }),
      Organization.findById(orgId),
    ]);
    if (!invoice) throw new NotFoundError('Invoice not found');

    await recordAuditLog({
      organizationId: orgId,
      userId: req.auth!.userId,
      userEmail: req.auth!.email,
      userRole: req.auth!.access.roleSlugs.join(','),
      action: 'invoice_pdf_downloaded',
      module: 'invoices',
      recordId: invoice._id.toString(),
      recordRef: invoice.invoiceNumber,
      req,
    });

    const pdf = await generateInvoicePdfBuffer(invoice, org);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${invoice.invoiceNumber}.pdf`);
    res.send(pdf);
  })
);

router.post(
  '/:id/attachments',
  requirePermission('invoices:update'),
  uploadAttachment.array('files', 5),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await Invoice.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!invoice) throw new NotFoundError('Invoice not found');

    const files = (req.files as Express.Multer.File[]) || [];
    verifyDiskAttachmentsMagicBytes(files);
    for (const file of files) {
      invoice.attachments.push({
        name: file.originalname,
        url: `/uploads/${file.filename}`,
        mimeType: file.mimetype,
        size: file.size,
        uploadedAt: new Date(),
      });
    }
    await invoice.save();
    sendSuccess(res, invoice);
  })
);

router.patch(
  '/:id/status',
  requirePermission('invoices:update'),
  validate({ body: z.object({ status: z.enum(['Draft', 'Issued', 'Overdue', 'Cancelled']) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await Invoice.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!invoice) throw new NotFoundError('Invoice not found');
    if (toDecimal(invoice.paidAmount).gt(0) && req.body.status === 'Cancelled') {
      throw new BadRequestError('Cannot cancel an invoice with recorded payments');
    }
    invoice.status = req.body.status;
    await invoice.save();
    sendSuccess(res, invoice);
  })
);

router.delete(
  '/:id',
  requirePermission('invoices:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const invoice = await Invoice.findOne({
      _id: req.params.id,
      organizationId: req.auth!.organizationId,
    });
    if (!invoice) throw new NotFoundError('Invoice not found');
    if (toDecimal(invoice.paidAmount).gt(0)) {
      throw new BadRequestError('Cannot delete an invoice with recorded payments');
    }
    await invoice.deleteOne();
    sendSuccess(res, { message: 'Invoice deleted' });
  })
);

export default router;
