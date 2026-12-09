import PDFDocument from 'pdfkit';
import { IInvoice, IOrganization } from '../models';
import { decimalToString } from '../utils/money';

export async function generateInvoicePdfBuffer(
  invoice: IInvoice,
  org: IOrganization | null
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(20).fillColor('#0f172a').text(org?.name || 'FinCore Enterprise', { align: 'left' });
    doc.fontSize(10).fillColor('#475569');
    if (org?.gstin) doc.text(`GSTIN: ${org.gstin}`);
    if (org?.address?.city) {
      doc.text(`${org.address.line1 || ''} ${org.address.city} ${org.address.state || ''}`.trim());
    }

    doc.moveUp(2);
    doc.fontSize(18).fillColor('#059669').text(`${invoice.invoiceType.toUpperCase()} INVOICE`, { align: 'right' });
    doc.fontSize(10).fillColor('#0f172a').text(`Invoice #: ${invoice.invoiceNumber}`, { align: 'right' });
    doc.text(`Status: ${invoice.status}`, { align: 'right' });
    doc.text(`Issue Date: ${new Date(invoice.issueDate).toISOString().slice(0, 10)}`, { align: 'right' });
    doc.text(`Due Date: ${new Date(invoice.dueDate).toISOString().slice(0, 10)}`, { align: 'right' });

    doc.moveDown(2);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#e2e8f0').stroke();
    doc.moveDown(1);

    // Bill To / Party
    doc.fontSize(11).fillColor('#0f172a').text('Party Details:', { underline: true });
    doc.fontSize(10).fillColor('#334155').text(invoice.partyName);
    if (invoice.partyGstin) doc.text(`GSTIN: ${invoice.partyGstin}`);
    if (invoice.partyEmail) doc.text(`Email: ${invoice.partyEmail}`);
    if (invoice.partyAddress) doc.text(`Address: ${invoice.partyAddress}`);

    doc.moveDown(1.5);

    // Line items table header
    const tableTop = doc.y;
    doc.fontSize(10).fillColor('#0f172a');
    doc.text('Description', 48, tableTop, { width: 210 });
    doc.text('Qty', 265, tableTop, { width: 45, align: 'right' });
    doc.text('Price', 315, tableTop, { width: 70, align: 'right' });
    doc.text('GST%', 390, tableTop, { width: 45, align: 'right' });
    doc.text('Total', 445, tableTop, { width: 100, align: 'right' });

    doc.moveDown(0.4);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.5);

    for (const item of invoice.lineItems) {
      const y = doc.y;
      doc.fontSize(9.5).fillColor('#1e293b');
      doc.text(item.description, 48, y, { width: 210 });
      doc.text(String(item.quantity), 265, y, { width: 45, align: 'right' });
      doc.text(decimalToString(item.unitPrice), 315, y, { width: 70, align: 'right' });
      doc.text(`${item.gstRate}%`, 390, y, { width: 45, align: 'right' });
      doc.text(`${invoice.currency} ${decimalToString(item.totalAmount)}`, 445, y, { width: 100, align: 'right' });
      doc.moveDown(0.8);
    }

    doc.moveDown(0.5);
    doc.moveTo(315, doc.y).lineTo(547, doc.y).strokeColor('#e2e8f0').stroke();
    doc.moveDown(0.6);

    const addTotalRow = (label: string, value: string, bold = false) => {
      const y = doc.y;
      doc.fontSize(bold ? 11 : 10).fillColor(bold ? '#0f172a' : '#475569');
      doc.text(label, 315, y, { width: 120, align: 'left' });
      doc.text(`${invoice.currency} ${value}`, 435, y, { width: 112, align: 'right' });
      doc.moveDown(0.5);
    };

    addTotalRow('Subtotal', decimalToString(invoice.subTotal));
    addTotalRow('CGST', decimalToString(invoice.cgstAmount));
    addTotalRow('SGST', decimalToString(invoice.sgstAmount));
    addTotalRow('IGST', decimalToString(invoice.igstAmount));
    addTotalRow('TDS Deducted', decimalToString(invoice.tdsAmount));
    addTotalRow('Total Amount', decimalToString(invoice.totalAmount), true);
    addTotalRow('Paid Amount', decimalToString(invoice.paidAmount));
    addTotalRow('Balance Due', decimalToString(invoice.balanceDue), true);

    if (invoice.notes) {
      doc.moveDown(1.5);
      doc.fontSize(9).fillColor('#64748b').text(`Notes: ${invoice.notes}`);
    }

    doc.end();
  });
}

export async function generateReportPdfBuffer(
  title: string,
  orgName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#0f172a').text(orgName);
    doc.fontSize(13).fillColor('#059669').text(title);
    doc.fontSize(9).fillColor('#64748b').text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown(1);

    const colWidth = Math.floor(760 / Math.max(headers.length, 1));
    const startX = 36;

    const headerY = doc.y;
    doc.fontSize(9).fillColor('#0f172a');
    headers.forEach((h, i) => {
      doc.text(String(h), startX + i * colWidth, headerY, { width: colWidth - 4 });
    });
    doc.moveDown(0.6);
    doc.moveTo(startX, doc.y).lineTo(startX + 760, doc.y).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.4);

    for (const row of rows.slice(0, 200)) {
      if (doc.y > 530) {
        doc.addPage();
      }
      const rowY = doc.y;
      doc.fontSize(8.5).fillColor('#334155');
      row.forEach((cell, i) => {
        doc.text(String(cell ?? ''), startX + i * colWidth, rowY, { width: colWidth - 4 });
      });
      doc.moveDown(0.55);
    }

    doc.end();
  });
}
