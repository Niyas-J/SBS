import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ActivityLogRecord,
  DeviceConfig,
  EmergencyEventRecord,
  LogCategory,
  LogSeverity,
  OperatingMode,
} from '../types/protocol.js';

export const DEFAULT_CONFIG: DeviceConfig = {
  controllerType: 'Arduino Nano (ATmega328P)',
  gatewayType: 'usb_serial',
  baudRate: 115200,
  connectionTimeoutMs: 4000,
  updateIntervalMs: 500,
  staleTimeoutMs: 8000,
  safeDistanceCm: 100,
  cautionDistanceCm: 50,
  rainAnalogThreshold: 550,
  buzzerFrequencyHz: 2400,
  buzzerMuted: false,
  monitoringActive: true,
  enabledSensors: {
    ultrasonic1: true,
    ultrasonic2: true,
    rain: true,
    gps: true,
    gsm: true,
    buzzer: true,
    emergencyButton: true,
    battery: true,
  },
  emergencyContacts: [
    {
      id: 'contact-1',
      name: 'Primary Caregiver',
      phone: '+919876543210',
      relation: 'Family Guardian',
      enabled: true,
    },
    {
      id: 'contact-2',
      name: 'Secondary Contact',
      phone: '+919811122233',
      relation: 'Emergency Backup',
      enabled: true,
    },
  ],
  pinMapping: {
    profileName: 'Verified Non-Conflicting Nano Mapping (D0/D1 Reserved for USB)',
    wiringVerified: false,
    notes:
      'Legacy project doc and legacy Arduino sketch had conflicting pin definitions and referenced D0/D1 for GPS/GSM. On Arduino Nano, D0 (RX) and D1 (TX) are wired to the USB-Serial converter and MUST remain free for USB Serial Gateway communication. Verify physical jumper wiring before enabling hardware control.',
    us1Trig: 'D2',
    us1Echo: 'D3',
    us2Trig: 'D4',
    us2Echo: 'D5',
    rainAnalog: 'A0',
    rainDigital: 'D6',
    buzzer: 'D7',
    emergencyButton: 'D8',
    gpsRx: 'D9 (Nano RX <- NEO-6M TX)',
    gpsTx: 'D10 (Nano TX -> NEO-6M RX)',
    gsmRx: 'D11 (Nano RX <- SIM800L TX)',
    gsmTx: 'D12 (Nano TX -> SIM800L RX)',
    batterySense: 'A1 (Voltage Divider)',
  },
  wifiGatewayUrl: 'ws://192.168.4.1:81/ws',
  bluetoothDeviceName: 'SBS-NANO-HC05',
};

export class DatabaseService {
  private db: DatabaseSync;

  constructor(dbFilePath: string) {
    const resolved = path.resolve(dbFilePath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    this.db = new DatabaseSync(resolved);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS app_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        mode TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        description TEXT NOT NULL,
        device_status TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activity_timestamp ON activity_logs(timestamp DESC);

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        mode TEXT NOT NULL,
        us1 REAL,
        us2 REAL,
        rain_wet INTEGER,
        rain_raw INTEGER,
        buzzer INTEGER,
        emergency INTEGER,
        battery_voltage REAL,
        battery_percent REAL,
        gps_valid INTEGER,
        gps_lat REAL,
        gps_lng REAL,
        gsm_connected INTEGER,
        gsm_signal INTEGER
      );

      CREATE TABLE IF NOT EXISTS emergency_events (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        mode TEXT NOT NULL,
        simulated INTEGER NOT NULL,
        stage TEXT NOT NULL,
        active INTEGER NOT NULL,
        lat REAL,
        lng REAL,
        gps_valid INTEGER NOT NULL,
        sms_status TEXT NOT NULL,
        contacts_notified TEXT NOT NULL,
        acknowledged INTEGER NOT NULL,
        acknowledged_at TEXT,
        notes TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sms_logs (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        mode TEXT NOT NULL,
        simulated INTEGER NOT NULL,
        recipient_masked TEXT NOT NULL,
        message_preview TEXT NOT NULL,
        status TEXT NOT NULL,
        response TEXT
      );
    `);
  }

  getConfig(): DeviceConfig {
    const stmt = this.db.prepare('SELECT value FROM app_config WHERE key = ?');
    const row = stmt.get('device_config') as { value: string } | undefined;
    if (!row) {
      this.saveConfig(DEFAULT_CONFIG);
      return structuredClone(DEFAULT_CONFIG);
    }
    try {
      const parsed = JSON.parse(row.value) as Partial<DeviceConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        enabledSensors: {
          ...DEFAULT_CONFIG.enabledSensors,
          ...(parsed.enabledSensors ?? {}),
        },
        pinMapping: {
          ...DEFAULT_CONFIG.pinMapping,
          ...(parsed.pinMapping ?? {}),
        },
        emergencyContacts: parsed.emergencyContacts ?? DEFAULT_CONFIG.emergencyContacts,
      };
    } catch {
      return structuredClone(DEFAULT_CONFIG);
    }
  }

  saveConfig(config: DeviceConfig): void {
    const stmt = this.db.prepare(`
      INSERT INTO app_config (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    stmt.run('device_config', JSON.stringify(config), new Date().toISOString());
  }

  insertActivityLog(entry: ActivityLogRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO activity_logs (id, timestamp, mode, category, severity, description, device_status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      entry.id,
      entry.timestamp,
      entry.mode,
      entry.category,
      entry.severity,
      entry.description,
      entry.deviceStatus,
    );
  }

  getActivityLogs(filters?: {
    mode?: OperatingMode;
    category?: LogCategory;
    severity?: LogSeverity;
    search?: string;
    limit?: number;
  }): ActivityLogRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters?.mode) {
      clauses.push('mode = ?');
      params.push(filters.mode);
    }
    if (filters?.category) {
      clauses.push('category = ?');
      params.push(filters.category);
    }
    if (filters?.severity) {
      clauses.push('severity = ?');
      params.push(filters.severity);
    }
    if (filters?.search) {
      clauses.push('(description LIKE ? OR category LIKE ? OR device_status LIKE ?)');
      const q = `%${filters.search}%`;
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(filters?.limit ?? 200, 1000);
    params.push(limit);

    const stmt = this.db.prepare(
      `SELECT id, timestamp, mode, category, severity, description, device_status as deviceStatus
       FROM activity_logs ${where}
       ORDER BY timestamp DESC LIMIT ?`,
    );
    return stmt.all(...params) as unknown as ActivityLogRecord[];
  }

  insertTelemetrySample(sample: {
    timestamp: string;
    mode: OperatingMode;
    us1: number | null;
    us2: number | null;
    rainWet: boolean | null;
    rainRaw: number | null;
    buzzer: boolean;
    emergency: boolean;
    batteryVoltage: number | null;
    batteryPercent: number | null;
    gpsValid: boolean;
    gpsLat: number | null;
    gpsLng: number | null;
    gsmConnected: boolean;
    gsmSignal: number | null;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO telemetry_events (
        timestamp, mode, us1, us2, rain_wet, rain_raw, buzzer, emergency,
        battery_voltage, battery_percent, gps_valid, gps_lat, gps_lng, gsm_connected, gsm_signal
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      sample.timestamp,
      sample.mode,
      sample.us1,
      sample.us2,
      sample.rainWet === null ? null : sample.rainWet ? 1 : 0,
      sample.rainRaw,
      sample.buzzer ? 1 : 0,
      sample.emergency ? 1 : 0,
      sample.batteryVoltage,
      sample.batteryPercent,
      sample.gpsValid ? 1 : 0,
      sample.gpsLat,
      sample.gpsLng,
      sample.gsmConnected ? 1 : 0,
      sample.gsmSignal,
    );
  }

  getTelemetryCount(mode?: OperatingMode): number {
    if (mode) {
      const row = this.db
        .prepare('SELECT COUNT(*) as cnt FROM telemetry_events WHERE mode = ?')
        .get(mode) as { cnt: number };
      return row.cnt;
    }
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM telemetry_events').get() as { cnt: number };
    return row.cnt;
  }

  upsertEmergencyEvent(event: EmergencyEventRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO emergency_events (
        id, timestamp, mode, simulated, stage, active, lat, lng, gps_valid,
        sms_status, contacts_notified, acknowledged, acknowledged_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        stage = excluded.stage,
        active = excluded.active,
        lat = excluded.lat,
        lng = excluded.lng,
        gps_valid = excluded.gps_valid,
        sms_status = excluded.sms_status,
        contacts_notified = excluded.contacts_notified,
        acknowledged = excluded.acknowledged,
        acknowledged_at = excluded.acknowledged_at,
        notes = excluded.notes
    `);
    stmt.run(
      event.id,
      event.timestamp,
      event.mode,
      event.simulated ? 1 : 0,
      event.stage,
      event.active ? 1 : 0,
      event.lat,
      event.lng,
      event.gpsValid ? 1 : 0,
      event.smsStatus,
      JSON.stringify(event.contactsNotified),
      event.acknowledged ? 1 : 0,
      event.acknowledgedAt,
      event.notes,
    );
  }

  getEmergencyEvents(limit = 50): EmergencyEventRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM emergency_events ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.timestamp),
      mode: (r.mode as OperatingMode) ?? 'demo',
      simulated: Boolean(r.simulated),
      stage: String(r.stage),
      active: Boolean(r.active),
      lat: r.lat === null ? null : Number(r.lat),
      lng: r.lng === null ? null : Number(r.lng),
      gpsValid: Boolean(r.gps_valid),
      smsStatus: String(r.sms_status),
      contactsNotified: JSON.parse(String(r.contacts_notified || '[]')) as string[],
      acknowledged: Boolean(r.acknowledged),
      acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
      notes: String(r.notes),
    }));
  }

  insertSmsLog(log: {
    id: string;
    timestamp: string;
    mode: OperatingMode;
    simulated: boolean;
    recipientMasked: string;
    messagePreview: string;
    status: string;
    response?: string | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO sms_logs (id, timestamp, mode, simulated, recipient_masked, message_preview, status, response)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        log.id,
        log.timestamp,
        log.mode,
        log.simulated ? 1 : 0,
        log.recipientMasked,
        log.messagePreview,
        log.status,
        log.response ?? null,
      );
  }

  getSmsLogs(limit = 50): Array<{
    id: string;
    timestamp: string;
    mode: OperatingMode;
    simulated: boolean;
    recipientMasked: string;
    messagePreview: string;
    status: string;
    response: string | null;
  }> {
    const rows = this.db
      .prepare('SELECT * FROM sms_logs ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.timestamp),
      mode: (r.mode as OperatingMode) ?? 'demo',
      simulated: Boolean(r.simulated),
      recipientMasked: String(r.recipient_masked),
      messagePreview: String(r.message_preview),
      status: String(r.status),
      response: r.response ? String(r.response) : null,
    }));
  }

  close(): void {
    this.db.close();
  }
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.trim();
  if (cleaned.length <= 4) return '••••';
  const prefix = cleaned.startsWith('+') ? cleaned.slice(0, 3) : cleaned.slice(0, 2);
  const suffix = cleaned.slice(-4);
  return `${prefix}${'•'.repeat(Math.max(4, cleaned.length - prefix.length - 4))}${suffix}`;
}
