import crypto from 'node:crypto';
import type { PairedDevice } from '@stagelink/shared';

export const SESSION_COOKIE_NAME = 'stagelink_session';
const PAIRING_TTL_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_PAIR_ATTEMPTS_PER_WINDOW = 5;

interface StoredPairingSession {
  tokenHash: string;
  expiresAtMs: number;
  used: boolean;
}

interface StoredDeviceSession {
  device: PairedDevice;
  tokenHash: string;
  expiresAtMs: number;
}

interface RateLimitEntry {
  count: number;
  windowStartMs: number;
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export class AuthError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 401
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export class AuthService {
  private pairingSession: StoredPairingSession | null = null;
  private sessionsByHash = new Map<string, StoredDeviceSession>();
  private sessionsByDeviceId = new Map<string, StoredDeviceSession>();
  private revokedDeviceIds = new Set<string>();
  private revokedTokenHashes = new Set<string>();
  private pairAttemptsByIp = new Map<string, RateLimitEntry>();
  private readonly sessionTtlMs: number;
  private readonly pairingTtlMs: number;

  constructor(options?: { sessionTtlMs?: number; pairingTtlMs?: number }) {
    this.sessionTtlMs = options?.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    this.pairingTtlMs = options?.pairingTtlMs ?? PAIRING_TTL_MS;
  }

  public startPairingSession(nowMs = Date.now()): { token: string; expiresAt: string } {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAtMs = nowMs + this.pairingTtlMs;
    this.pairingSession = {
      tokenHash: sha256(token),
      expiresAtMs,
      used: false,
    };
    return {
      token,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  public closePairingSession(): void {
    this.pairingSession = null;
  }

  public getPairingStatus(nowMs = Date.now()): { active: boolean; expiresAt: string | null } {
    if (!this.pairingSession || this.pairingSession.used || nowMs >= this.pairingSession.expiresAtMs) {
      this.pairingSession = null;
      return { active: false, expiresAt: null };
    }
    return {
      active: true,
      expiresAt: new Date(this.pairingSession.expiresAtMs).toISOString(),
    };
  }

  public exchangePairingToken(params: {
    token: string;
    clientIp: string;
    userAgent: string;
    deviceLabel?: string;
    nowMs?: number;
  }): { sessionToken: string; device: PairedDevice; expiresAtMs: number } {
    const nowMs = params.nowMs ?? Date.now();
    this.checkRateLimit(params.clientIp, nowMs);

    if (!this.pairingSession || this.pairingSession.used) {
      throw new AuthError('PAIRING_NOT_ACTIVE', 'No active pairing session.', 401);
    }

    if (nowMs >= this.pairingSession.expiresAtMs) {
      this.pairingSession = null;
      throw new AuthError('PAIRING_EXPIRED', 'Pairing token has expired.', 401);
    }

    const candidateHash = sha256(params.token);
    const expectedBuf = Buffer.from(this.pairingSession.tokenHash, 'hex');
    const candidateBuf = Buffer.from(candidateHash, 'hex');
    if (
      expectedBuf.length !== candidateBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      throw new AuthError('INVALID_PAIRING_TOKEN', 'Invalid pairing token.', 401);
    }

    // Single-use: invalidate immediately
    this.pairingSession.used = true;
    this.pairingSession = null;

    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256(sessionToken);
    const expiresAtMs = nowMs + this.sessionTtlMs;
    const deviceId = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();

    const device: PairedDevice = {
      id: deviceId,
      label: params.deviceLabel?.trim() || 'Remote Browser',
      userAgent: params.userAgent.slice(0, 120) || 'Unknown',
      createdAt: nowIso,
      lastSeenAt: nowIso,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };

    const stored: StoredDeviceSession = {
      device,
      tokenHash,
      expiresAtMs,
    };

    this.sessionsByHash.set(tokenHash, stored);
    this.sessionsByDeviceId.set(deviceId, stored);

    return { sessionToken, device, expiresAtMs };
  }

  public validateSession(
    sessionToken: string | undefined,
    nowMs = Date.now()
  ): { valid: true; device: PairedDevice } | { valid: false; reason: 'unpaired' | 'expired' | 'revoked' } {
    if (!sessionToken) {
      return { valid: false, reason: 'unpaired' };
    }
    const tokenHash = sha256(sessionToken);
    if (this.revokedTokenHashes.has(tokenHash)) {
      return { valid: false, reason: 'revoked' };
    }
    const stored = this.sessionsByHash.get(tokenHash);
    if (!stored) {
      return { valid: false, reason: 'unpaired' };
    }
    if (this.revokedDeviceIds.has(stored.device.id)) {
      return { valid: false, reason: 'revoked' };
    }
    if (nowMs >= stored.expiresAtMs) {
      this.sessionsByHash.delete(tokenHash);
      this.sessionsByDeviceId.delete(stored.device.id);
      return { valid: false, reason: 'expired' };
    }
    stored.device.lastSeenAt = new Date(nowMs).toISOString();
    return { valid: true, device: { ...stored.device } };
  }

  public listDevices(nowMs = Date.now()): PairedDevice[] {
    const result: PairedDevice[] = [];
    for (const stored of this.sessionsByDeviceId.values()) {
      if (nowMs >= stored.expiresAtMs) {
        this.sessionsByHash.delete(stored.tokenHash);
        this.sessionsByDeviceId.delete(stored.device.id);
        continue;
      }
      result.push({ ...stored.device });
    }
    return result;
  }

  public revokeDevice(deviceId: string): boolean {
    const stored = this.sessionsByDeviceId.get(deviceId);
    if (!stored) {
      return false;
    }
    this.revokedDeviceIds.add(deviceId);
    this.revokedTokenHashes.add(stored.tokenHash);
    this.sessionsByDeviceId.delete(deviceId);
    this.sessionsByHash.delete(stored.tokenHash);
    return true;
  }

  public revokeAll(): string[] {
    const ids = Array.from(this.sessionsByDeviceId.keys());
    for (const [id, stored] of this.sessionsByDeviceId.entries()) {
      this.revokedDeviceIds.add(id);
      this.revokedTokenHashes.add(stored.tokenHash);
    }
    this.sessionsByDeviceId.clear();
    this.sessionsByHash.clear();
    return ids;
  }

  private checkRateLimit(clientIp: string, nowMs: number): void {
    const entry = this.pairAttemptsByIp.get(clientIp);
    if (!entry || nowMs - entry.windowStartMs >= RATE_LIMIT_WINDOW_MS) {
      this.pairAttemptsByIp.set(clientIp, { count: 1, windowStartMs: nowMs });
      return;
    }
    entry.count += 1;
    if (entry.count > MAX_PAIR_ATTEMPTS_PER_WINDOW) {
      throw new AuthError(
        'RATE_LIMITED',
        'Too many pairing attempts. Please wait a minute and try again.',
        429
      );
    }
  }
}
