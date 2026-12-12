const REDACTED = '[REDACTED]';

const SENSITIVE_KEYS = new Set([
  'password',
  'obs_ws_password',
  'secret',
  'token',
  'authorization',
  'cookie',
]);

export function sanitizeForLog(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = REDACTED;
      } else {
        out[k] = sanitizeForLog(v);
      }
    }
    return out;
  }
  return value;
}

export interface Logger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

function formatLine(level: string, message: string, meta?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  const safeMeta = meta ? ` ${JSON.stringify(sanitizeForLog(meta))}` : '';
  return `[${ts}] [${level}] ${message}${safeMeta}`;
}

export const logger: Logger = {
  info(message, meta) {
    console.log(formatLine('INFO', message, meta));
  },
  warn(message, meta) {
    console.warn(formatLine('WARN', message, meta));
  },
  error(message, meta) {
    console.error(formatLine('ERROR', message, meta));
  },
};
