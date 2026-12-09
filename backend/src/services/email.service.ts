import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../config/logger';

function createTransporter() {
  if (!env.EMAIL_USER || !env.EMAIL_APP_PASSWORD) {
    return null;
  }
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: env.EMAIL_USER,
      pass: env.EMAIL_APP_PASSWORD,
    },
    secure: true,
  });
}

export async function sendResetEmail(email: string, resetToken: string): Promise<boolean> {
  const transporter = createTransporter();
  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${resetToken}`;

  if (!transporter) {
    logger.warn('Email not configured; password reset email skipped', { email });
    return false;
  }

  await transporter.sendMail({
    from: { name: 'FinCore Enterprise', address: env.EMAIL_USER! },
    to: email,
    subject: 'Password Reset Request - FinCore Enterprise',
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
        <h2 style="color: #0f172a;">Password Reset Request</h2>
        <p style="color: #475569;">We received a request to reset your password. Click below to set a new password (valid for 1 hour):</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background:#059669;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">Reset Password</a>
        </p>
        <p style="color:#64748b;font-size:13px;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  return true;
}

export async function sendNotificationEmail(
  to: string,
  subject: string,
  message: string
): Promise<boolean> {
  const transporter = createTransporter();
  if (!transporter) return false;

  await transporter.sendMail({
    from: { name: 'FinCore Enterprise', address: env.EMAIL_USER! },
    to,
    subject: `[FinCore] ${subject}`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
        <h3 style="color: #0f172a; margin-bottom: 8px;">${subject}</h3>
        <p style="color: #475569; line-height: 1.5;">${message}</p>
      </div>
    `,
  });
  return true;
}
