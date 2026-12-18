# USB Serial JSON Lines Protocol Specification

- **Transport:** USB CDC / UART over Windows COM port
- **Default Baud Rate:** `115200` (8N1)
- **Framing:** Newline-delimited JSON (`\n` or `\r\n`), one complete JSON object per line.
- **Chunk Handling:** `SerialManager` buffers partial chunks and splits multiple lines arriving in the same `data` event. Malformed JSON or schema-invalid payloads are rejected and logged without crashing.

---

## 1. Incoming Messages (Arduino Nano -> Node.js)

### `telemetry`
```json
{"type":"telemetry","seq":42,"ts":12500,"us1":84,"us2":132,"rain":{"wet":false,"raw":912},"emergency":false,"buzzer":false,"battery":{"voltage":3.96,"percent":82}}
```
*Note: `battery` is omitted or `null` if no physical voltage divider is wired.*

### `gps`
```json
{"type":"gps","status":"acquired","valid":true,"lat":28.6139,"lng":77.2090,"satellites":8,"hdop":1.1}
```
Valid `status` values: `unavailable`, `searching`, `connected`, `acquired`.

### `gsm`
```json
{"type":"gsm","connected":true,"registered":true,"operator":"Carrier","signal":22}
```

### `alert`
```json
{"type":"alert","source":"obstacle","level":"warning","message":"Obstacle below caution threshold"}
```

### `emergency`
```json
{"type":"emergency","stage":"sms_sent","active":true,"simulated":false,"lat":28.6139,"lng":77.2090,"gpsValid":true,"smsStatus":"SIM800L confirmed SMS transmission"}
```

### `ack`
```json
{"type":"ack","id":"cmd_1734500000_1","ok":true,"cmd":"PING","message":"PONG from Arduino Nano"}
```

### `device_status`
```json
{"type":"device_status","deviceId":"SBS-NANO-01","firmware":"2.0.0-usb","uptimeMs":45000,"monitoring":true}
```

---

## 2. Outgoing Commands (Node.js -> Arduino Nano)

Every outgoing command carries a unique `id` and expects an `ack` within `connectionTimeoutMs` (default `4000ms`).

```json
{"id":"cmd_1734500000_1","cmd":"PING","ts":1734500000000}
{"id":"cmd_1734500000_2","cmd":"GET_STATUS","ts":1734500000100}
{"id":"cmd_1734500000_3","cmd":"REQUEST_GPS","ts":1734500000200}
{"id":"cmd_1734500000_4","cmd":"BUZZER_TEST","params":{"frequencyHz":2400,"durationMs":600},"ts":1734500000300}
{"id":"cmd_1734500000_5","cmd":"SET_THRESHOLD","params":{"safeCm":100,"cautionCm":50,"rainThreshold":550},"ts":1734500000400}
```
