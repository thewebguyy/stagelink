# StageLink Windows 11 Setup & LAN Pairing Guide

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
3. For **loopback-only** mode, keep `ENABLE_LAN=false` and `COMPANION_HOST=127.0.0.1`.
4. For **same-Wi-Fi LAN** mode, set:
   ```env
   ENABLE_LAN=true
   COMPANION_HOST=<YOUR_WINDOWS_LAN_IP>
   COMPANION_PORT=4545
   ```

## 3. Windows Defender Firewall (LAN Mode Only)

Allow inbound TCP port `4545` on **Private** networks only (never Public, and never expose port `4455`):

```powershell
New-NetFirewallRule -DisplayName "StageLink Companion (Private LAN)" -Direction Inbound -Protocol TCP -LocalPort 4545 -Profile Private -Action Allow
```

## 4. Production Startup (Single Process)

Build once and start the companion (which serves the dashboard static bundle directly):

```powershell
cd stagelink
pnpm.cmd install
pnpm.cmd build
pnpm.cmd start
```

## 5. Pairing a Phone or Tablet

1. On the Windows laptop, open `http://127.0.0.1:4545`.
2. Click **Host Pairing & Devices** → **Generate Pairing QR (2 min)**.
3. Scan the QR code with your phone/tablet on the same Wi-Fi.
4. The device pairs automatically and can switch OBS scenes.
5. Use **Revoke** or **Revoke All** in the host panel to immediately disconnect any device.
