# StageLink Phase 0 API Contract

Base URL (Loopback only): `http://127.0.0.1:4545`  
WebSocket URL (Loopback only): `ws://127.0.0.1:4545/ws`

## HTTP Endpoints

### `GET /api/health`
Returns companion health and machine identity.

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "stagelink-companion",
    "machineName": "PRODUCTION-PC",
    "uptimeSeconds": 42,
    "obsConnectionState": "connected"
  }
}
```

### `GET /api/obs/status`
Returns the full OBS production state as known by the companion.

### `GET /api/obs/scenes`
Returns the current program scene and available scenes.

### `POST /api/obs/scenes/current`
Switches the active OBS program scene.

**Request Body:**
```json
{
  "sceneName": "Worship"
}
```

**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "currentScene": "Worship"
  }
}
```

**Error Response (`400`, `502`, `503`):**
```json
{
  "success": false,
  "error": {
    "code": "SCENE_NOT_FOUND",
    "message": "Scene \"Invalid\" does not exist in the current OBS scene collection."
  }
}
```

## WebSocket Events (`/ws`)

All events are JSON-serialized `StageLinkWsEvent` objects:
- `obs.connection.changed`
- `obs.scenes.updated`
- `obs.scene.changed`
- `obs.stream.changed`
- `obs.recording.changed`
- `companion.error`
