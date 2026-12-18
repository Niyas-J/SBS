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

export type OutgoingCommandName =
  | 'PING'
  | 'GET_STATUS'
  | 'REQUEST_GPS'
  | 'BUZZER_TEST'
  | 'SET_THRESHOLD'
  | 'SET_MONITORING'
  | 'EMERGENCY_TEST';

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

export interface SmsLogRecord {
  id: string;
  timestamp: string;
  mode: OperatingMode;
  simulated: boolean;
  recipientMasked: string;
  messagePreview: string;
  status: string;
  response: string | null;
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

export interface AckResult {
  id: string;
  cmd: OutgoingCommandName;
  ok: boolean;
  timedOut: boolean;
  message: string;
  data?: Record<string, unknown>;
  latencyMs: number;
}

export type NavSectionId =
  | 'overview'
  | 'live-monitoring'
  | 'hardware-connections'
  | 'gps-tracking'
  | 'emergency-centre'
  | 'audio-alerts'
  | 'sensor-diagnostics'
  | 'communication-centre'
  | 'device-configuration'
  | 'activity-logs'
  | 'settings';
