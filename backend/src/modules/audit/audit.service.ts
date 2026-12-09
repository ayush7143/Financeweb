import { Request } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../../models';
import { logger } from '../../config/logger';

export interface AuditInput {
  organizationId?: string | mongoose.Types.ObjectId | null;
  userId?: string | mongoose.Types.ObjectId | null;
  userEmail?: string;
  userRole?: string;
  action: string;
  module: string;
  recordId?: string;
  recordRef?: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  req?: Request;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      organizationId: input.organizationId || null,
      userId: input.userId || null,
      userEmail: input.userEmail,
      userRole: input.userRole,
      action: input.action,
      module: input.module,
      recordId: input.recordId,
      recordRef: input.recordRef,
      previousValues: input.previousValues ?? null,
      newValues: input.newValues ?? null,
      metadata: input.req
        ? {
            ip: input.req.ip || input.req.socket?.remoteAddress,
            userAgent: input.req.headers['user-agent'],
            method: input.req.method,
            path: input.req.originalUrl,
          }
        : undefined,
    });
  } catch (err) {
    logger.error('Failed to record audit log', { err });
  }
}
