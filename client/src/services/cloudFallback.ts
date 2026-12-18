import type {
  AckResult,
  ActivityLogRecord,
  CommandCentreSnapshot,
  DeviceConfig,
  DiagnosticResultItem,
  EmergencyEventRecord,
  OperatingMode,
  OutgoingCommandName,
  TelemetryState,
} from '../types/protocol';

const DEFAULT_PIN_MAPPING = {
  profileName: 'Verified Non-Conflicting Nano Mapping (D0/D1 Reserved for USB)',
  wiringVerified: false,
  notes:
    'On Arduino Nano, D0 (RX) and D1 (TX) are reserved for USB Serial. Verify physical jumper wiring before enabling hardware control.',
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
};

function emptyLiveState(): TelemetryState {
  return {
    connected: false,
    controllerStatus: 'offline',
    deviceId: null,
    firmwareVersion: null,
    uptimeMs: null,
    lastMessageAt: null,
    isStale: false,
    us1DistanceCm: null,
    us2DistanceCm: null,
    obstacleStatus: 'unavailable',
    rainWet: null,
    rainAnalog: null,
    buzzerActive: false,
    emergencyActive: false,
    emergencyStage: 'idle',
    gps: {
      status: 'unavailable',
      valid: false,
      lat: null,
      lng: null,
      satellites: null,
      hdop: null,
      altitude: null,
      speed: null,
      lastUpdateAt: null,
      history: [],
    },
    gsm: {
      connected: false,
      registered: false,
      operator: null,
      signal: null,
      rssiDbm: null,
      lastSmsStatus: null,
      lastUpdateAt: null,
    },
    battery: {
      voltage: null,
      percent: null,
      charging: null,
      lowWarning: false,
      measurementAvailable: false,
    },
    sensorTimestamps: {
      us1: null,
      us2: null,
      rain: null,
      buzzer: null,
      emergency: null,
      gps: null,
      gsm: null,
      battery: null,
    },
    history: [],
  };
}

function initialDemoState(): TelemetryState {
  const now = new Date().toISOString();
  return {
    connected: true,
    controllerStatus: 'simulated',
    deviceId: 'SBS-NANO-DEMO-01',
    firmwareVersion: '2.0.0-sim',
    uptimeMs: 12000,
    lastMessageAt: now,
    isStale: false,
    us1DistanceCm: 142,
    us2DistanceCm: 124,
    obstacleStatus: 'safe',
    rainWet: false,
    rainAnalog: 920,
    buzzerActive: false,
    emergencyActive: false,
    emergencyStage: 'idle',
    gps: {
      status: 'acquired',
      valid: true,
      lat: 28.6139,
      lng: 77.209,
      satellites: 8,
      hdop: 1.1,
      altitude: 216,
      speed: 0.4,
      lastUpdateAt: now,
      history: [
        { timestamp: now, lat: 28.6136, lng: 77.2087, satellites: 7, hdop: 1.3 },
        { timestamp: now, lat: 28.6139, lng: 77.209, satellites: 8, hdop: 1.1 },
      ],
    },
    gsm: {
      connected: true,
      registered: true,
      operator: 'SIM800L Demo Net',
      signal: 22,
      rssiDbm: -69,
      lastSmsStatus: 'Ready (Simulation Only)',
      lastUpdateAt: now,
    },
    battery: {
      voltage: 3.96,
      percent: 82,
      charging: false,
      lowWarning: false,
      measurementAvailable: true,
    },
    sensorTimestamps: {
      us1: now,
      us2: now,
      rain: now,
      buzzer: now,
      emergency: now,
      gps: now,
      gsm: now,
      battery: now,
    },
    history: [
      { timestamp: now, us1: 142, us2: 124, rainRaw: 920, batteryVoltage: 3.96 },
    ],
  };
}

class CloudDemoStore {
  private listeners = new Set<(snap: CommandCentreSnapshot) => void>();
  private timer: number | null = null;
  private autoDrift = true;
  private baseUs1 = 142;
  private baseUs2 = 124;
  private logs: ActivityLogRecord[] = [
    {
      id: 'cloud_init_1',
      timestamp: new Date().toISOString(),
      mode: 'demo',
      category: 'restart',
      severity: 'info',
      description: 'Hosted Vercel preview started in DEMO MODE (run local Node.js backend for physical Windows USB COM ports)',
      deviceStatus: 'DEMO_SIMULATED',
    },
  ];

  private snapshot: CommandCentreSnapshot = {
    mode: 'demo',
    serial: {
      connected: false,
      connecting: false,
      port: null,
      baudRate: 115200,
      autoReconnect: true,
      reconnectAttempts: 0,
      lastError: null,
      lastMessageAt: null,
      bytesReceived: 0,
      messagesReceived: 0,
      malformedCount: 0,
      commandsSent: 0,
    },
    live: emptyLiveState(),
    demo: initialDemoState(),
    config: {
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
          phone: '+91••••••9646',
          relation: 'Primary Alert Contact',
          enabled: true,
        },
      ],
      pinMapping: DEFAULT_PIN_MAPPING,
      wifiGatewayUrl: 'ws://192.168.4.1:81/ws',
      bluetoothDeviceName: 'SBS-NANO-HC05',
    },
    console: [],
    emergencies: [],
    diagnostics: [
      { key: 'arduino', component: 'Arduino Nano Controller', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'us1', component: 'Ultrasonic Sensor 1 (Front)', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'us2', component: 'Ultrasonic Sensor 2 (Lower)', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'rain', component: 'Rain / Water Sensor', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'gps', component: 'NEO-6M GPS Module', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'gsm', component: 'SIM800L GSM Module', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'buzzer', component: 'Piezo Buzzer Alert', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'emergency_button', component: 'Emergency Push Button', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'battery', component: 'Battery & Power Monitor', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
    ],
    serverTime: new Date().toISOString(),
  };

  start(): void {
    if (this.timer !== null || typeof window === 'undefined') return;
    this.timer = window.setInterval(() => {
      if (this.snapshot.mode !== 'demo' || !this.snapshot.config.monitoringActive) return;
      const now = new Date().toISOString();
      const d = this.snapshot.demo;
      d.lastMessageAt = now;
      if (this.autoDrift) {
        d.us1DistanceCm = Math.max(8, Math.min(300, this.baseUs1 + Math.round((Math.random() - 0.5) * 6)));
        d.us2DistanceCm = Math.max(8, Math.min(300, this.baseUs2 + Math.round((Math.random() - 0.5) * 6)));
      }
      this.recomputeObstacle();
      d.history = [
        ...d.history.slice(-59),
        {
          timestamp: now,
          us1: d.us1DistanceCm,
          us2: d.us2DistanceCm,
          rainRaw: d.rainAnalog,
          batteryVoltage: d.battery.voltage,
        },
      ];
      this.notify();
    }, 1000);
  }

  subscribe(fn: (snap: CommandCentreSnapshot) => void): () => void {
    this.listeners.add(fn);
    this.start();
    return () => this.listeners.delete(fn);
  }

  getSnapshot(): CommandCentreSnapshot {
    return structuredClone(this.snapshot);
  }

  getLogs(): ActivityLogRecord[] {
    return [...this.logs];
  }

  setMode(mode: OperatingMode): CommandCentreSnapshot {
    this.snapshot.mode = mode;
    this.notify();
    return this.getSnapshot();
  }

  updateSimulation(payload: Record<string, unknown>): TelemetryState {
    const d = this.snapshot.demo;
    const now = new Date().toISOString();
    if (typeof payload.autoDrift === 'boolean') this.autoDrift = payload.autoDrift;
    if (typeof payload.us1DistanceCm === 'number') {
      this.baseUs1 = payload.us1DistanceCm;
      d.us1DistanceCm = payload.us1DistanceCm;
    }
    if (typeof payload.us2DistanceCm === 'number') {
      this.baseUs2 = payload.us2DistanceCm;
      d.us2DistanceCm = payload.us2DistanceCm;
    }
    if (typeof payload.rainWet === 'boolean') {
      d.rainWet = payload.rainWet;
      d.rainAnalog = payload.rainWet ? 280 : 920;
    }
    if (typeof payload.gpsStatus === 'string') {
      d.gps.status = payload.gpsStatus as TelemetryState['gps']['status'];
      d.gps.valid = payload.gpsStatus === 'acquired';
      if (d.gps.valid) {
        d.gps.lat = d.gps.lat ?? 28.6139;
        d.gps.lng = d.gps.lng ?? 77.209;
        d.gps.satellites = 8;
      } else {
        d.gps.lat = null;
        d.gps.lng = null;
      }
      d.gps.lastUpdateAt = now;
    }
    if (typeof payload.gsmConnected === 'boolean') {
      d.gsm.connected = payload.gsmConnected;
      d.gsm.registered = payload.gsmConnected;
      d.gsm.signal = payload.gsmConnected ? 22 : null;
      d.gsm.rssiDbm = payload.gsmConnected ? -69 : null;
    }
    if (typeof payload.batteryPercent === 'number') {
      d.battery.percent = payload.batteryPercent;
      d.battery.lowWarning = payload.batteryPercent <= 20;
    }
    if (typeof payload.batteryVoltage === 'number') {
      d.battery.voltage = payload.batteryVoltage;
    }
    if (typeof payload.batteryCharging === 'boolean') {
      d.battery.charging = payload.batteryCharging;
    }
    this.recomputeObstacle();
    this.notify();
    return structuredClone(d);
  }

  triggerEmergency(): EmergencyEventRecord {
    const now = new Date().toISOString();
    const d = this.snapshot.demo;
    d.emergencyActive = true;
    d.emergencyStage = 'sms_sent';
    d.buzzerActive = true;
    const ev: EmergencyEventRecord = {
      id: `emg_cloud_${Date.now()}`,
      timestamp: now,
      mode: 'demo',
      simulated: true,
      stage: 'sms_sent',
      active: true,
      lat: d.gps.valid ? d.gps.lat : null,
      lng: d.gps.valid ? d.gps.lng : null,
      gpsValid: d.gps.valid,
      smsStatus: 'Simulated SMS logged (Hosted Demo Mode — no real SMS sent)',
      contactsNotified: this.snapshot.config.emergencyContacts.map((c) => c.phone),
      acknowledged: false,
      acknowledgedAt: null,
      notes: 'Simulated emergency in Hosted Cloud Demo Mode',
    };
    this.snapshot.emergencies = [ev, ...this.snapshot.emergencies];
    this.notify();
    return ev;
  }

  clearEmergency(): void {
    this.snapshot.demo.emergencyActive = false;
    this.snapshot.demo.emergencyStage = 'cleared';
    this.snapshot.demo.buzzerActive = false;
    this.notify();
  }

  resetSimulation(): TelemetryState {
    this.baseUs1 = 142;
    this.baseUs2 = 124;
    this.autoDrift = true;
    this.snapshot.demo = initialDemoState();
    this.notify();
    return structuredClone(this.snapshot.demo);
  }

  updateConfig(partial: Partial<DeviceConfig>): DeviceConfig {
    this.snapshot.config = { ...this.snapshot.config, ...partial };
    this.notify();
    return structuredClone(this.snapshot.config);
  }

  sendCommand(cmd: OutgoingCommandName): AckResult {
    const id = `cloud_cmd_${Date.now()}`;
    if (cmd === 'EMERGENCY_TEST') this.triggerEmergency();
    return {
      id,
      cmd,
      ok: true,
      timedOut: false,
      message: `Hosted Demo ACK for ${cmd} (connect local Node.js backend for real USB Serial)`,
      latencyMs: 10,
    };
  }

  runDiagnostics(): DiagnosticResultItem[] {
    const now = new Date().toISOString();
    const active = this.snapshot.mode === 'demo' ? this.snapshot.demo : this.snapshot.live;
    this.snapshot.diagnostics = this.snapshot.diagnostics.map((d) => ({
      ...d,
      available: active.connected,
      status: active.connected ? 'pass' : 'fail',
      dataValid: active.connected,
      lastResponse: active.connected ? now : null,
      error: active.connected ? null : 'Local USB Serial Gateway not connected',
      checkedAt: now,
    }));
    this.notify();
    return [...this.snapshot.diagnostics];
  }

  private recomputeObstacle(): void {
    const d = this.snapshot.demo;
    const cfg = this.snapshot.config;
    const min = Math.min(d.us1DistanceCm ?? 999, d.us2DistanceCm ?? 999);
    d.obstacleStatus =
      min < cfg.cautionDistanceCm
        ? 'warning'
        : min <= cfg.safeDistanceCm
          ? 'caution'
          : 'safe';
  }

  private notify(): void {
    this.snapshot.serverTime = new Date().toISOString();
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }
}

export const cloudDemoStore = new CloudDemoStore();
