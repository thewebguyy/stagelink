# StageLink

Lightweight, browser-based local remote control system for OBS Studio.

## Architecture

- `apps/companion`: Node.js Fastify + WebSocket server that connects to OBS Studio via `obs-websocket-js` on `127.0.0.1:4455`.
- `apps/dashboard`: React + TypeScript + Vite + Tailwind CSS production control surface.
- `packages/shared`: Shared TypeScript types, Zod schemas, and WebSocket event contracts.

## Quick Start

1. Install dependencies:
   ```powershell
   pnpm install
   ```
2. Copy `apps/companion/.env.example` to `apps/companion/.env` and configure your OBS WebSocket password.
3. Start both companion and dashboard:
   ```powershell
   pnpm dev
   ```

See `docs/windows-setup.md` for detailed Windows 11 and OBS Studio setup instructions.
