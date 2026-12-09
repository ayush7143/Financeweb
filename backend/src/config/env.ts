import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';
const isProd = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  DB_CONNECTION_STRING: z
    .string()
    .default(isTest ? 'mongodb://127.0.0.1:27017/financeweb_test' : 'mongodb://127.0.0.1:27017/financeweb'),
  JWT_SECRET: z
    .string()
    .min(isProd ? 32 : 8)
    .default(isProd ? '' : 'dev-jwt-secret-change-in-production-min-32-chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(isProd ? 32 : 8)
    .default(isProd ? '' : 'dev-refresh-secret-change-in-production-32-chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().default('/api/v1/auth/google/callback'),
  EMAIL_USER: z.string().optional(),
  EMAIL_APP_PASSWORD: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_FILE_SIZE_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-webhook-secret-change-in-prod'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed');
}

export const env = parsed.data;
