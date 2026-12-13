import { z } from 'zod';

export const PairedDeviceSchema = z.object({
  id: z.string(),
  label: z.string(),
  userAgent: z.string(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  expiresAt: z.string(),
});

export type PairedDevice = z.infer<typeof PairedDeviceSchema>;

export const PairingSessionResponseSchema = z.object({
  active: z.boolean(),
  expiresAt: z.string().nullable(),
  pairingUrl: z.string().nullable(),
  qrDataUrl: z.string().nullable(),
});

export type PairingSessionResponse = z.infer<typeof PairingSessionResponseSchema>;

export const PairExchangeRequestSchema = z.object({
  token: z.string().trim().min(16, 'Invalid pairing token').max(256),
  deviceLabel: z.string().trim().min(1).max(64).optional(),
});

export type PairExchangeRequest = z.infer<typeof PairExchangeRequestSchema>;

export const AuthStatusResponseSchema = z.object({
  authenticated: z.boolean(),
  reason: z.enum(['ok', 'unpaired', 'expired', 'revoked']).optional(),
  device: PairedDeviceSchema.nullable(),
});

export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;
