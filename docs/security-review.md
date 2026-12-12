# StageLink Phase 0 Security Review

## Implemented Controls

1. **Credential Isolation**: `OBS_WS_PASSWORD` is loaded only in `apps/companion/src/config/env.ts` and never transmitted to the dashboard or returned in API responses.
2. **Log Sanitization**: `apps/companion/src/logging/logger.ts` redacts sensitive keys (`password`, `obs_ws_password`, `secret`, `token`, `authorization`, `cookie`).
3. **Loopback Binding**: `COMPANION_HOST` is validated against `127.0.0.1`, `::1`, and `localhost`.
4. **Origin Validation**: HTTP CORS and WebSocket `upgrade` requests validate `Origin` against `ALLOWED_ORIGINS`.
5. **Command Allowlist & Validation**: Only `SetCurrentProgramScene` is exposed via `POST /api/obs/scenes/current`, validated with `SwitchSceneRequestSchema` (Zod) and verified against known scenes.
6. **No Optimistic State Mutation**: The dashboard waits for confirmed OBS state before updating the active scene.

## Phase 0 Limitations

- Phase 0 is strictly localhost-only. Do not expose port `4545` or `4455` to the LAN without Phase 1 device pairing and session authentication.
