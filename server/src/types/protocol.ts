import { z } from 'zod';

export type OperatingMode = 'demo' | 'live';
export type GatewayType = 'usb_serial' | 'wifi_esp' | 'bluetooth';
export type GpsStatus = 'unavailable' | 'searching' | 'connected' | 'acquired';
export type ObstacleLevel = 'safe' | 'caution' | 'warning' | 'unavailable';
export type LogSeverity = 'info' | 'warning' | 'critical' | 'error';
export type LogCategory =
  | 'obstacle'
  | 'water'
  | 'gps'
  | 'emergency'
  | 'sms'
  | 'connection'
  | 'sensor'
  | 'restart'
  | 'config'
  | 'command';

export const OutgoingCommandNameSchema = z.enum([
  'PING',
  'GET_STATUS',
  'REQUEST_GPS',
  'BUZZER_TEST',
  'SET_THRESHOLD',
  'SET_MONITORING',
  'EMERGENCY_TEST',
]);

export type OutgoingCommandName = z.infer<typeof OutgoingCommandNameSchema>;

export interface OutgoingCommand {
  id: string;
  cmd: OutgoingCommandName;
  params?: Record<string, unknown>;
  ts: number;
}

export const TelemetryMessageSchema = z.object({
  type: z.literal('telemetry'),
  seq: z.number().optional(),
  ts: z.number().optional(),
  us1: z.number().min(0).max(600).nullable().optional(),
  us2: z.number().min(0).max(600).nullable().optional(),
  rain: z
    .object({
      wet: z.boolean(),
      raw: z.number().min(0).max(1023),
    })
    .nullable()
    .optional(),
  emergency: z.boolean().optional(),
  buzzer: z.boolean().optional(),
  battery: z
    .object({
      voltage: z.number().min(0).max(20).nullable().optional(),
      percent: z.number().min(0).max(100).nullable().optional(),
      charging: z.boolean().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export const GpsMessageSchema = z.object({
  type: z.literal('gps'),
  status: z.enum(['unavailable', 'searching', 'connected', 'acquired']),
  valid: z.boolean(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  satellites: z.number().min(0).max(64).nullable().optional(),
  hdop: z.number().min(0).max(100).nullable().optional(),
  altitude: z.number().nullable().optional(),
  speed: z.number().nullable().optional(),
});

export const GsmMessageSchema = z.object({
  type: z.literal('gsm'),
  connected: z.boolean(),
  registered: z.boolean().optional(),
  operator: z.string().nullable().optional(),
  signal: z.number().min(0).max(31).nullable().optional(),
  rssiDbm: z.number().nullable().optional(),
  lastSmsStatus: z.string().nullable().optional(),
  rawResponse: z.string().nullable().optional(),
});

export const AlertMessageSchema = z.object({
  type: z.literal('alert'),
  source: z.enum(['obstacle', 'water', 'emergency', 'battery', 'system']),
  level: z.enum(['info', 'warning', 'critical']),
  message: z.string(),
  active: z.boolean().optional(),
});

export const EmergencyMessageSchema = z.object({
  type: z.literal('emergency'),
  stage: z.enum([
    'button_pressed',
    'gps_requested',
    'gps_validated',
    'sms_sending',
    'sms_sent',
    'sms_failed',
    'cleared',
  ]),
  active: z.boolean(),
  simulated: z.boolean().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  gpsValid: z.boolean().optional(),
  smsStatus: z.string().nullable().optional(),
  message: z.string().optional(),
});

export const AckMessageSchema = z.object({
  type: z.literal('ack'),
  id: z.string().min(1),
  ok: z.boolean(),
  cmd: z.string().optional(),
  message: z.string().optional(),
  data: z.record(z.unknown()).optional(),
});

export const DeviceStatusMessageSchema = z.object({
  type: z.literal('device_status'),
  deviceId: z.string().optional(),
  firmware: z.string().optional(),
  uptimeMs: z.number().optional(),
  monitoring: z.boolean().optional(),
  sensors: z.record(z.boolean()).optional(),
  thresholds: z
    .object({
      safeCm: z.number(),
      cautionCm: z.number(),
      rainThreshold: z.number(),
    })
    .optional(),
  pinsVerified: z.boolean().optional(),
});

export const IncomingSerialMessageSchema = z.discriminatedUnion('type', [
  TelemetryMessageSchema,
  GpsMessageSchema,
  GsmMessageSchema,
  AlertMessageSchema,
  EmergencyMessageSchema,
  AckMessageSchema,
  DeviceStatusMessageSchema,
]);

export type IncomingSerialMessage = z.infer<typeof IncomingSerialMessageSchema>;

export interface SerialPortInfoItem {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
  pnpId?: string;
  locationId?: string;
  vendorId?: string;
  productId?: string;
  friendlyName?: string;
}

export interface PinMappingConfig {
  profileName: string;
  wiringVerified: boolean;
  notes: string;
  us1Trig: string;
  us1Echo: string;
  us2Trig: string;
  us2Echo: string;
  rainAnalog: string;
  rainDigital: string;
  buzzer: string;
  emergencyButton: string;
  gpsRx: string;
  gpsTx: string;
  gsmRx: string;
  gsmTx: string;
  batterySense: string;
}

export interface DeviceConfig {
  controllerType: string;
  gatewayType: GatewayType;
  baudRate: number;
  connectionTimeoutMs: number;
  updateIntervalMs: number;
  staleTimeoutMs: number;
  safeDistanceCm: number;
  cautionDistanceCm: number;
  rainAnalogThreshold: number;
  buzzerFrequencyHz: number;
  buzzerMuted: boolean;
  monitoringActive: boolean;
  enabledSensors: {
    ultrasonic1: boolean;
    ultrasonic2: boolean;
    rain: boolean;
    gps: boolean;
    gsm: boolean;
    buzzer: boolean;
    emergencyButton: boolean;
    battery: boolean;
  };
  emergencyContacts: Array<{
    id: string;
    name: string;
    phone: string;
    relation: string;
    enabled: boolean;
  }>;
  pinMapping: PinMappingConfig;
  wifiGatewayUrl: string;
  bluetoothDeviceName: string;
}

export interface TelemetryPoint {
  timestamp: string;
  us1: number | null;
  us2: number | null;
  rainRaw: number | null;
  batteryVoltage: number | null;
}

export interface GpsCoordinatePoint {
  timestamp: string;
  lat: number;
  lng: number;
  satellites: number | null;
  hdop: number | null;
}

export interface SerialConsoleEntry {
  id: string;
  timestamp: string;
  direction: 'in' | 'out' | 'system' | 'error';
  channel: 'usb_serial' | 'gps' | 'gsm' | 'gateway';
  raw: string;
  parsedType?: string;
  commandId?: string;
  status?: 'ok' | 'error' | 'timeout' | 'pending';
  mode: OperatingMode;
}

export interface EmergencyEventRecord {
  id: string;
  timestamp: string;
  mode: OperatingMode;
  simulated: boolean;
  stage: string;
  active: boolean;
  lat: number | null;
  lng: number | null;
  gpsValid: boolean;
  smsStatus: string;
  contactsNotified: string[];
  acknowledged: boolean;
  acknowledgedAt: string | null;
  notes: string;
}

export interface ActivityLogRecord {
  id: string;
  timestamp: string;
  mode: OperatingMode;
  category: LogCategory;
  severity: LogSeverity;
  description: string;
  deviceStatus: string;
}

export interface DiagnosticResultItem {
  component: string;
  key: string;
  available: boolean;
  status: 'pass' | 'warn' | 'fail' | 'untested';
  lastResponse: string | null;
  dataValid: boolean;
  error: string | null;
  checkedAt: string | null;
}

export interface TelemetryState {
  connected: boolean;
  controllerStatus: 'online' | 'offline' | 'connecting' | 'error' | 'simulated';
  deviceId: string | null;
  firmwareVersion: string | null;
  uptimeMs: number | null;
  lastMessageAt: string | null;
  isStale: boolean;
  us1DistanceCm: number | null;
  us2DistanceCm: number | null;
  obstacleStatus: ObstacleLevel;
  rainWet: boolean | null;
  rainAnalog: number | null;
  buzzerActive: boolean;
  emergencyActive: boolean;
  emergencyStage: string;
  gps: {
    status: GpsStatus;
    valid: boolean;
    lat: number | null;
    lng: number | null;
    satellites: number | null;
    hdop: number | null;
    altitude: number | null;
    speed: number | null;
    lastUpdateAt: string | null;
    history: GpsCoordinatePoint[];
  };
  gsm: {
    connected: boolean;
    registered: boolean;
    operator: string | null;
    signal: number | null;
    rssiDbm: number | null;
    lastSmsStatus: string | null;
    lastUpdateAt: string | null;
  };
  battery: {
    voltage: number | null;
    percent: number | null;
    charging: boolean | null;
    lowWarning: boolean;
    measurementAvailable: boolean;
  };
  sensorTimestamps: {
    us1: string | null;
    us2: string | null;
    rain: string | null;
    buzzer: string | null;
    emergency: string | null;
    gps: string | null;
    gsm: string | null;
    battery: string | null;
  };
  history: TelemetryPoint[];
}

export interface SerialGatewayStatus {
  connected: boolean;
  connecting: boolean;
  port: string | null;
  baudRate: number;
  autoReconnect: boolean;
  reconnectAttempts: number;
  lastError: string | null;
  lastMessageAt: string | null;
  bytesReceived: number;
  messagesReceived: number;
  malformedCount: number;
  commandsSent: number;
}

export interface CommandCentreSnapshot {
  mode: OperatingMode;
  serial: SerialGatewayStatus;
  live: TelemetryState;
  demo: TelemetryState;
  config: DeviceConfig;
  console: SerialConsoleEntry[];
  emergencies: EmergencyEventRecord[];
  diagnostics: DiagnosticResultItem[];
  serverTime: string;
}
