const REDACT_KEYS = new Set([
  'token',
  'pat',
  'accessToken',
  'personalAccessToken',
  'encryptedAccessToken',
  'password',
  'passwordHash',
  'authorization',
  'encryptedSubscriptionKeys',
  'keys',
  'secret',
]);

export function sanitize(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Redact GitHub PAT prefixes if accidentally passed
    return value.replace(/(ghp_|github_pat_|gho_|ghu_)[A-Za-z0-9_]+/g, '[REDACTED_TOKEN]');
  }
  if (Array.isArray(value)) {
    return value.map(sanitize);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACT_KEYS.has(k.toLowerCase()) || REDACT_KEYS.has(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitize(v);
      }
    }
    return out;
  }
  return value;
}

export const logger = {
  debug(message: string, meta?: unknown) {
    const entry = {
      level: 'debug',
      time: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitize(meta) } : {}),
    };
    console.debug(JSON.stringify(entry));
  },
  info(message: string, meta?: unknown) {
    const entry = {
      level: 'info',
      time: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitize(meta) } : {}),
    };
    console.log(JSON.stringify(entry));
  },
  warn(message: string, meta?: unknown) {
    const entry = {
      level: 'warn',
      time: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitize(meta) } : {}),
    };
    console.warn(JSON.stringify(entry));
  },
  error(message: string, meta?: unknown) {
    const entry = {
      level: 'error',
      time: new Date().toISOString(),
      message,
      ...(meta ? { meta: sanitize(meta) } : {}),
    };
    console.error(JSON.stringify(entry));
  },
};
