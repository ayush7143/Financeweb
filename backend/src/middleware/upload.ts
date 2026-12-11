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

export const MAX_BRAND_IMAGE_BYTES = 2 * 1024 * 1024;
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 4096;

const BRAND_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const BRAND_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export const uploadBrandImageMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BRAND_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!BRAND_IMAGE_EXTENSIONS.has(ext) || !BRAND_IMAGE_MIMES.has(file.mimetype)) {
      return cb(new BadRequestError('Only PNG, JPG, JPEG, and WebP images up to 2 MB are allowed'));
    }
    cb(null, true);
  },
});

function parsePngDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  if (
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47 ||
    buffer[4] !== 0x0d ||
    buffer[5] !== 0x0a ||
    buffer[6] !== 0x1a ||
    buffer[7] !== 0x0a
  ) {
    return null;
  }
  if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function parseJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    return null;
  }
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (offset + 2 > buffer.length) break;
    const segLen = buffer.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buffer.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segLen >= 7) {
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      };
    }
    offset += segLen;
  }
  return null;
}

function parseWebpDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (
    buffer.length < 30 ||
    buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return null;
  }
  const chunk = buffer.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8 ' && buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === 'VP8L' && buffer[20] === 0x2f) {
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  if (chunk === 'VP8X') {
    return {
      width: 1 + buffer[24] + (buffer[25] << 8) + (buffer[26] << 16),
      height: 1 + buffer[27] + (buffer[28] << 8) + (buffer[29] << 16),
    };
  }
  return null;
}

export function validateAndInspectImageBuffer(
  buffer: Buffer,
  originalName: string,
  declaredMime: string
): {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
} {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError('Uploaded image file is empty');
  }
  if (buffer.length > MAX_BRAND_IMAGE_BYTES) {
    throw new BadRequestError('Image file exceeds maximum 2 MB limit');
  }

  const ext = path.extname(originalName).toLowerCase();
  if (!BRAND_IMAGE_EXTENSIONS.has(ext) || !BRAND_IMAGE_MIMES.has(declaredMime)) {
    throw new BadRequestError('Only PNG, JPG, JPEG, and WebP images are supported');
  }

  if (!validateMagicBytes(buffer, originalName)) {
    throw new BadRequestError(`Uploaded file signature does not match ${ext}`);
  }

  let dims: { width: number; height: number } | null = null;
  let canonicalMime: 'image/png' | 'image/jpeg' | 'image/webp';
  if (ext === '.png') {
    dims = parsePngDimensions(buffer);
    canonicalMime = 'image/png';
  } else if (ext === '.jpg' || ext === '.jpeg') {
    dims = parseJpegDimensions(buffer);
    canonicalMime = 'image/jpeg';
  } else {
    dims = parseWebpDimensions(buffer);
    canonicalMime = 'image/webp';
  }

  if (canonicalMime !== declaredMime) {
    throw new BadRequestError('File extension does not match image MIME type');
  }

  if (!dims) {
    throw new BadRequestError('Unable to read valid image header dimensions');
  }

  if (
    dims.width < MIN_IMAGE_DIMENSION ||
    dims.height < MIN_IMAGE_DIMENSION ||
    dims.width > MAX_IMAGE_DIMENSION ||
    dims.height > MAX_IMAGE_DIMENSION
  ) {
    throw new BadRequestError(
      `Image dimensions must be between ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION}px and ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION}px`
    );
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    mimeType: canonicalMime,
    width: dims.width,
    height: dims.height,
    sizeBytes: buffer.length,
    sha256,
  };
}
