import { describe, it, expect } from 'vitest';
import { AuthError, AuthService } from './auth.js';

describe('AuthService (Unit)', () => {
  it('generates a pairing token and exchanges it once for a session', () => {
    const auth = new AuthService();
    const { token } = auth.startPairingSession(1000);
    expect(token.length).toBeGreaterThanOrEqual(32);

    const exchanged = auth.exchangePairingToken({
      token,
      clientIp: '192.168.1.50',
      userAgent: 'TestPhone',
      nowMs: 2000,
    });
    expect(exchanged.sessionToken.length).toBeGreaterThanOrEqual(32);
    expect(auth.validateSession(exchanged.sessionToken, 3000).valid).toBe(true);

    // Single-use enforcement
    expect(() =>
      auth.exchangePairingToken({
        token,
        clientIp: '192.168.1.50',
        userAgent: 'TestPhone',
        nowMs: 4000,
      })
    ).toThrow(AuthError);
  });

  it('rejects expired pairing tokens', () => {
    const auth = new AuthService({ pairingTtlMs: 1000 });
    const { token } = auth.startPairingSession(1000);

    expect(() =>
      auth.exchangePairingToken({
        token,
        clientIp: '192.168.1.50',
        userAgent: 'TestPhone',
        nowMs: 2500,
      })
    ).toThrow(AuthError);
  });

  it('rejects invalid pairing tokens and enforces rate limiting', () => {
    const auth = new AuthService();
    auth.startPairingSession(1000);

    for (let i = 0; i < 5; i++) {
      expect(() =>
        auth.exchangePairingToken({
          token: 'wrong-token-value-123456',
          clientIp: '192.168.1.99',
          userAgent: 'Attacker',
          nowMs: 2000 + i,
        })
      ).toThrow('Invalid pairing token.');
    }

    expect(() =>
      auth.exchangePairingToken({
        token: 'wrong-token-value-123456',
        clientIp: '192.168.1.99',
        userAgent: 'Attacker',
        nowMs: 2010,
      })
    ).toThrow('Too many pairing attempts');
  });

  it('expires sessions after sessionTtlMs', () => {
    const auth = new AuthService({ sessionTtlMs: 5000 });
    const { token } = auth.startPairingSession(1000);
    const { sessionToken } = auth.exchangePairingToken({
      token,
      clientIp: '192.168.1.50',
      userAgent: 'TestPhone',
      nowMs: 1000,
    });

    expect(auth.validateSession(sessionToken, 4000).valid).toBe(true);
    const expired = auth.validateSession(sessionToken, 7000);
    expect(expired.valid).toBe(false);
    if (!expired.valid) {
      expect(expired.reason).toBe('expired');
    }
  });

  it('revokes individual devices and revokes all devices immediately', () => {
    const auth = new AuthService();
    const p1 = auth.startPairingSession(1000);
    const s1 = auth.exchangePairingToken({
      token: p1.token,
      clientIp: '192.168.1.50',
      userAgent: 'Phone 1',
      nowMs: 1000,
    });

    const p2 = auth.startPairingSession(1000);
    const s2 = auth.exchangePairingToken({
      token: p2.token,
      clientIp: '192.168.1.51',
      userAgent: 'Phone 2',
      nowMs: 1000,
    });

    expect(auth.listDevices(2000)).toHaveLength(2);
    expect(auth.revokeDevice(s1.device.id)).toBe(true);

    const v1 = auth.validateSession(s1.sessionToken, 2000);
    expect(v1.valid).toBe(false);
    if (!v1.valid) expect(v1.reason).toBe('revoked');

    expect(auth.validateSession(s2.sessionToken, 2000).valid).toBe(true);

    const revokedIds = auth.revokeAll();
    expect(revokedIds).toEqual([s2.device.id]);
    expect(auth.validateSession(s2.sessionToken, 2000).valid).toBe(false);
  });
});
