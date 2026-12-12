import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

const EnvSchema = z.object({
  COMPANION_HOST: z
    .string()
    .default('127.0.0.1')
    .refine((host) => LOOPBACK_HOSTS.has(host), {
      message: 'Phase 0 requires COMPANION_HOST to be a loopback address (127.0.0.1, ::1, or localhost)',
    }),
  COMPANION_PORT: z.coerce.number().int().min(1024).max(65535).default(4545),
  ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://127.0.0.1:5173')
    .transform((val) =>
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  OBS_WS_URL: z.string().url().default('ws://127.0.0.1:4455'),
  OBS_WS_PASSWORD: z.string().default(''),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
});

export type CompanionConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CompanionConfig {
  return EnvSchema.parse(env);
}
