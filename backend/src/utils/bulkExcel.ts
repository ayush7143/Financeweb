import * as XLSX from 'xlsx';
import { BadRequestError } from './errors';
import { validateMagicBytes } from '../middleware/upload';

export interface NormalizedExcelRow {
  rowNumber: number;
  fields: Record<string, unknown>;
}

/**
 * Normalizes spreadsheet headers to stripped lowercase alphanumeric keys
 * so columns like "Company Name", "company_name", and "companyName" resolve uniformly.
 */
export function normalizeHeaderKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function pickField(
  fields: Record<string, unknown>,
  aliases: string[]
): string | undefined {
  for (const alias of aliases) {
    const val = fields[normalizeHeaderKey(alias)];
    if (val !== undefined && val !== null) {
      const s = String(val).trim();
      if (s.length > 0) return s;
    }
  }
  return undefined;
}

export function pickNumericField(
  fields: Record<string, unknown>,
  aliases: string[],
  fallback = 0
): number {
  const raw = pickField(fields, aliases);
  if (!raw) return fallback;
  const cleaned = raw.replace(/[,₹$€£\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function parseUploadedSpreadsheet(
  file: Express.Multer.File,
  maxRows = 1000
): NormalizedExcelRow[] {
  if (!file || !file.buffer) {
    throw new BadRequestError('Excel (.xlsx) or CSV (.csv) file is required');
  }
  if (!validateMagicBytes(file.buffer, file.originalname)) {
    throw new BadRequestError(
      `Uploaded file content does not match allowed spreadsheet signature for ${file.originalname}`
    );
  }

  const workbook = XLSX.read(file.buffer, { type: 'buffer', cellDates: true });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new BadRequestError('Uploaded spreadsheet does not contain any sheets');
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    workbook.Sheets[firstSheet],
    { defval: '' }
  );

  if (rawRows.length === 0) {
    throw new BadRequestError('Uploaded spreadsheet has no data rows');
  }
  if (rawRows.length > maxRows) {
    throw new BadRequestError(`Maximum ${maxRows} rows allowed per upload batch`);
  }

  const normalized: NormalizedExcelRow[] = [];
  rawRows.forEach((row, idx) => {
    const fields: Record<string, unknown> = {};
    let hasValue = false;
    for (const [k, v] of Object.entries(row)) {
      const normKey = normalizeHeaderKey(k);
      if (!normKey) continue;
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        hasValue = true;
      }
      fields[normKey] = v;
    }
    if (hasValue) {
      // Excel rows are 1-indexed with row 1 as header
      normalized.push({ rowNumber: idx + 2, fields });
    }
  });

  if (normalized.length === 0) {
    throw new BadRequestError('Uploaded spreadsheet has no non-empty data rows');
  }

  return normalized;
}

export function buildExcelTemplateBuffer(
  sheetName: string,
  sampleRows: Array<Record<string, unknown>>
): Buffer {
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
