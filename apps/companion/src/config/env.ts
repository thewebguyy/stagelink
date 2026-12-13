import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

const EnvSchema = z
  .object({
    ENABLE_LAN: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    COMPANION_HOST: z.string().default('127.0.0.1'),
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
  })
  .superRefine((data, ctx) => {
    if (!data.ENABLE_LAN && !LOOPBACK_HOSTS.has(data.COMPANION_HOST)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COMPANION_HOST'],
        message:
          'COMPANION_HOST must be a loopback address (127.0.0.1, ::1, or localhost) unless ENABLE_LAN=true',
      });
    }
  });

export type CompanionConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CompanionConfig {
  return EnvSchema.parse(env);
}

export function getAllowedOrigins(config: CompanionConfig): string[] {
  const origins = new Set(config.ALLOWED_ORIGINS);
  origins.add(`http://127.0.0.1:${config.COMPANION_PORT}`);
  origins.add(`http://localhost:${config.COMPANION_PORT}`);
  if (config.ENABLE_LAN && config.COMPANION_HOST !== '0.0.0.0') {
    origins.add(`http://${config.COMPANION_HOST}:${config.COMPANION_PORT}`);
  }
  return Array.from(origins);
}

export function getAllowedHosts(config: CompanionConfig): string[] {
  const hosts = new Set<string>([
    `127.0.0.1:${config.COMPANION_PORT}`,
    `localhost:${config.COMPANION_PORT}`,
    `127.0.0.1:5173`,
    `localhost:5173`,
  ]);
  if (config.ENABLE_LAN && config.COMPANION_HOST !== '0.0.0.0') {
    hosts.add(`${config.COMPANION_HOST}:${config.COMPANION_PORT}`);
  }
  return Array.from(hosts);
}
