# StageLink Windows 11 Setup Guide

## Prerequisites

- **Windows 11**
- **Node.js 22+ / 24 LTS**
- **pnpm 9+** (`pnpm.cmd` if PowerShell execution policy restricts `.ps1` scripts)
- **OBS Studio 28+** (includes built-in `obs-websocket` v5)

## 1. Configure OBS Studio

1. Open **OBS Studio**.
2. Go to **Tools → WebSocket Server Settings**.
3. Check **Enable WebSocket server**.
4. Set **Server Port** to `4455`.
5. Set a **Server Password** (recommended).
6. Click **OK**.

## 2. Configure StageLink Companion

1. Copy `apps/companion/.env.example` to `apps/companion/.env`.
2. Set `OBS_WS_PASSWORD` to match your OBS WebSocket password.
3. Keep `COMPANION_HOST=127.0.0.1` for Phase 0 loopback operation.

## 3. Install & Run

```powershell
cd stagelink
pnpm.cmd install
pnpm.cmd dev
```

- Companion runs on `http://127.0.0.1:4545`
- Dashboard runs on `http://127.0.0.1:5173`
