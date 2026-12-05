import dotenv from 'dotenv';
import { z } from 'zod';
import webpush from 'web-push';

dotenv.config({ path: '../.env' });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(16).default('gitpulse-dev-jwt-secret-change-in-prod-32chars'),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be a 64-char hex string (32 bytes)')
    .default('0a0d380ea6b4ba561897fb4d771354d51f0a164ee4c558de8bb94a8b9728a98e'),
  PERSIST_TO_FILE: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  DATA_FILE_PATH: z.string().default('./data/gitpulse-state.json'),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@gitpulse.local'),
  POLLING_CRON: z.string().default('*/30 * * * *'),
  AUTO_POLLING_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  SUPABASE_URL: z.string().default('https://kjboqnpkezkvqokawjiu.supabase.co'),
  SUPABASE_KEY: z
    .string()
    .default(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtqYm9xbnBrZXprdnFva2F3aml1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5MzM4NDEsImV4cCI6MjExMTUwOTg0MX0.OaWw8vj6RGvU-2jWSA5WyXc8Ia2vE_2xkUplYNj87lk',
    ),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

// Auto-generate ephemeral VAPID keys in dev/test if not provided so Web Push endpoints still work cleanly
let vapidPublicKey = env.VAPID_PUBLIC_KEY;
let vapidPrivateKey = env.VAPID_PRIVATE_KEY;

if (!vapidPublicKey || !vapidPrivateKey) {
  const generated = webpush.generateVAPIDKeys();
  vapidPublicKey = generated.publicKey;
  vapidPrivateKey = generated.privateKey;
}

export const vapidConfig = {
  publicKey: vapidPublicKey,
  privateKey: vapidPrivateKey,
  subject: env.VAPID_SUBJECT,
};
