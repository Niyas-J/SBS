# Backend REST & Socket.IO API Reference

Base URL: `http://localhost:4000/api`

## REST Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Backend health check & active mode |
| `GET` | `/api/state` | Full snapshot (`mode`, `serial`, `live`, `demo`, `config`, `console`, `emergencies`, `diagnostics`) |
| `POST` | `/api/mode` | Switch between `demo` and `live` |
| `GET` | `/api/serial/ports` | List available Windows COM ports with metadata |
| `POST` | `/api/serial/connect` | Open selected COM port (`{ port, baudRate, autoReconnect }`) |
| `POST` | `/api/serial/disconnect` | Safely close active COM port |
| `POST` | `/api/serial/reconnect` | Reconnect to the last selected COM port |
| `POST` | `/api/serial/command` | Send JSON command (`PING`, `GET_STATUS`, `REQUEST_GPS`, `BUZZER_TEST`, `SET_THRESHOLD`, `SET_MONITORING`, `EMERGENCY_TEST`) |
| `POST` | `/api/simulation/update` | Update isolated Demo Mode readings |
| `POST` | `/api/simulation/emergency` | Trigger simulated emergency (never sends real SMS) |
| `POST` | `/api/simulation/emergency/clear` | Clear simulated emergency |
| `POST` | `/api/simulation/reset` | Reset simulation defaults |
| `GET` / `PUT` | `/api/config` | Read or update thresholds, pin mapping, contacts (masked in responses) |
| `POST` | `/api/admin/verify` | Verify administrator passcode |
| `GET` | `/api/emergencies` | List emergency events from SQLite |
| `POST` | `/api/emergencies/:id/acknowledge` | Acknowledge an emergency event |
| `GET` | `/api/sms-logs` | List masked SMS logs |
| `GET` | `/api/logs` | Filter activity logs (`mode`, `category`, `severity`, `search`) |
| `GET` | `/api/logs/export` | Download CSV activity log export |
| `POST` | `/api/diagnostics/run` | Run diagnostics on one or all 9 hardware components |
| `GET` | `/api/reports/export` | Download JSON diagnostic report |

## Socket.IO Events

- `snapshot` — Emitted on initial connection and whenever telemetry, serial status, mode, or config changes.
- `console` — Real-time serial RX/TX/error line entry.
- `emergency` — Real-time emergency stage update.
- `activity` — Newly logged SQLite activity record.
