# StageLink Phase 1 Security Review

## Implemented Controls

1. **Host-Initiated QR Pairing**:
   - Cryptographically random 256-bit pairing token, stored as SHA-256 hash, 2-minute TTL, single-use, rate-limited (5 attempts/min per IP).
   - Passed via URL fragment (`#pair=<token>`) and immediately stripped from browser history.
2. **Opaque Device Sessions**:
   - Stored as SHA-256 hashes server-side; issued via `HttpOnly; SameSite=Strict; Path=/` cookies.
   - Supports immediate individual revocation and revoke-all (closes active `/ws` connections with code `4001`).
3. **Loopback-Only Administration**:
   - `/api/admin/*` routes verify `request.socket.remoteAddress` is loopback (`127.0.0.1` / `::1`).
4. **Origin & Host Validation**:
   - Rejects invalid `Host` headers (DNS rebinding defense) and missing/disallowed `Origin` headers on state-changing requests (`POST`, `DELETE`) and `/ws` upgrades.
5. **OBS Credential Isolation**:
   - `OBS_WS_PASSWORD` is never returned in API responses or logs.

## Transport Security Limitations

- Initial Phase 1 LAN operation uses **plain HTTP/WS** on the local Wi-Fi network (`http://<LAN-IP>:4545`) so phones and tablets can connect without self-signed certificate warnings.
- Traffic on the local Wi-Fi segment is **not** encrypted with TLS. Use StageLink only on trusted, password-protected private church Wi-Fi networks.
