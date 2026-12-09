import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { Request } from 'express';
import { env } from '../config/env';
import { BadRequestError } from '../utils/errors';

const uploadDir = path.resolve(process.cwd(), env.UPLOAD_DIR);
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.csv', '.xlsx']);
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req: Request, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const orgPrefix = req.auth?.organizationId || 'global';
    const safeName = `${orgPrefix}__${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

function attachmentFilter(
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
    return cb(new BadRequestError(`Unsupported file type: ${ext || file.mimetype}`));
  }
  cb(null, true);
}

export const uploadAttachment = multer({
  storage: diskStorage,
  limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 5 },
  fileFilter: attachmentFilter,
});

export const uploadExcelMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.xlsx' && ext !== '.csv') {
      return cb(new BadRequestError('Only .xlsx or .csv files are allowed'));
    }
    cb(null, true);
  },
});

export function validateMagicBytes(buffer: Buffer, originalName: string): boolean {
  const ext = path.extname(originalName).toLowerCase();
  if (buffer.length < 4) return ext === '.csv' && buffer.length > 0;

  // Block PE/ELF/Mach-O executables regardless of extension
  const isExe = buffer[0] === 0x4d && buffer[1] === 0x5a; // MZ
  const isElf = buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46;
  if (isExe || isElf) return false;

  if (ext === '.pdf') return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  if (ext === '.png') return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (ext === '.jpg' || ext === '.jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (ext === '.webp') return buffer.subarray(0, 4).toString('ascii') === 'RIFF';
  if (ext === '.xlsx') return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  if (ext === '.csv') return !buffer.includes(0x00);
  return false;
}

export function verifyDiskAttachmentsMagicBytes(files: Express.Multer.File[]): void {
  for (const file of files) {
    const fd = fs.openSync(file.path, 'r');
    try {
      const header = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, header, 0, 16, 0);
      if (!validateMagicBytes(header.subarray(0, bytesRead), file.originalname)) {
        fs.unlinkSync(file.path);
        throw new BadRequestError(`File content does not match extension for ${file.originalname}`);
      }
    } finally {
      fs.closeSync(fd);
    }
  }
}

export function getUploadDir(): string {
  return uploadDir;
}
