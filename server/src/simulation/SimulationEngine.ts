import { EventEmitter } from 'node:events';
import type {
  DeviceConfig,
  EmergencyEventRecord,
  GpsStatus,
  ObstacleLevel,
  TelemetryState,
} from '../types/protocol.js';

export interface SimulationControlsInput {
  autoDrift?: boolean;
  us1DistanceCm?: number;
  us2DistanceCm?: number;
  rainWet?: boolean;
  rainAnalog?: number;
  gpsStatus?: GpsStatus;
  gpsLat?: number;
  gpsLng?: number;
  gpsSatellites?: number;
  gsmConnected?: boolean;
  gsmRegistered?: boolean;
  gsmSignal?: number;
  batteryVoltage?: number;
  batteryPercent?: number;
  batteryCharging?: boolean;
  buzzerActive?: boolean;
}

export function createEmptyTelemetryState(isDemo: boolean): TelemetryState {
  return {
    connected: isDemo,
    controllerStatus: isDemo ? 'simulated' : 'offline',
    deviceId: isDemo ? 'SBS-NANO-DEMO-01' : null,
    firmwareVersion: isDemo ? '2.0.0-sim' : null,
    uptimeMs: isDemo ? 0 : null,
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

export function evaluateObstacleLevel(
  us1: number | null,
  us2: number | null,
  safeCm: number,
  cautionCm: number,
): ObstacleLevel {
  const values = [us1, us2].filter((v): v is number => v !== null && Number.isFinite(v));
  if (values.length === 0) return 'unavailable';
  const minDist = Math.min(...values);
  if (minDist < cautionCm) return 'warning';
  if (minDist <= safeCm) return 'caution';
  return 'safe';
}

export class SimulationEngine extends EventEmitter {
  private state: TelemetryState;
  private timer: NodeJS.Timeout | null = null;
  private emergencyTimers: NodeJS.Timeout[] = [];
  private autoDrift = true;
  private active = false;
  private startedAt = Date.now();
  private baseUs1 = 142;
  private baseUs2 = 124;

  constructor(private getConfig: () => DeviceConfig) {
    super();
    this.state = this.buildInitialState();
  }

  private buildInitialState(): TelemetryState {
    const now = new Date().toISOString();
    const s = createEmptyTelemetryState(true);
    s.lastMessageAt = now;
    s.us1DistanceCm = 142;
    s.us2DistanceCm = 124;
    s.obstacleStatus = 'safe';
    s.rainWet = false;
    s.rainAnalog = 920;
    s.buzzerActive = false;
    s.gps = {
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
    };
    s.gsm = {
      connected: true,
      registered: true,
      operator: 'SIM800L Demo Net',
      signal: 22,
      rssiDbm: -69,
      lastSmsStatus: 'Ready (Simulation Only)',
      lastUpdateAt: now,
    };
    s.battery = {
      voltage: 3.96,
      percent: 82,
      charging: false,
      lowWarning: false,
      measurementAvailable: true,
    };
    s.sensorTimestamps = {
      us1: now,
      us2: now,
      rain: now,
      buzzer: now,
      emergency: now,
      gps: now,
      gsm: now,
      battery: now,
    };
    return s;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.tick(), 1000);
  }

  stop(): void {
    this.active = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.clearEmergencyTimers();
  }

  isAutoDriftEnabled(): boolean {
    return this.autoDrift;
  }

  getState(): TelemetryState {
    return structuredClone(this.state);
  }

  reset(): TelemetryState {
    this.clearEmergencyTimers();
    this.baseUs1 = 142;
    this.baseUs2 = 124;
    this.autoDrift = true;
    this.state = this.buildInitialState();
    this.emit('state', this.getState());
    return this.getState();
  }

  updateControls(input: SimulationControlsInput): TelemetryState {
    const cfg = this.getConfig();
    const now = new Date().toISOString();

    if (typeof input.autoDrift === 'boolean') {
      this.autoDrift = input.autoDrift;
    }
    if (typeof input.us1DistanceCm === 'number') {
      this.baseUs1 = Math.max(2, Math.min(400, input.us1DistanceCm));
      this.state.us1DistanceCm = this.baseUs1;
      this.state.sensorTimestamps.us1 = now;
    }
    if (typeof input.us2DistanceCm === 'number') {
      this.baseUs2 = Math.max(2, Math.min(400, input.us2DistanceCm));
      this.state.us2DistanceCm = this.baseUs2;
      this.state.sensorTimestamps.us2 = now;
    }
    if (typeof input.rainWet === 'boolean') {
      this.state.rainWet = input.rainWet;
      if (typeof input.rainAnalog !== 'number') {
        this.state.rainAnalog = input.rainWet ? 280 : 920;
      }
      this.state.sensorTimestamps.rain = now;
    }
    if (typeof input.rainAnalog === 'number') {
      this.state.rainAnalog = Math.max(0, Math.min(1023, Math.round(input.rainAnalog)));
      if (typeof input.rainWet !== 'boolean') {
        this.state.rainWet = this.state.rainAnalog <= cfg.rainAnalogThreshold;
      }
      this.state.sensorTimestamps.rain = now;
    }
    if (input.gpsStatus) {
      this.state.gps.status = input.gpsStatus;
      this.state.gps.valid = input.gpsStatus === 'acquired';
      if (input.gpsStatus === 'unavailable' || input.gpsStatus === 'searching') {
        this.state.gps.valid = false;
        this.state.gps.lat = null;
        this.state.gps.lng = null;
        this.state.gps.satellites = input.gpsStatus === 'searching' ? 2 : 0;
      } else if (input.gpsStatus === 'acquired') {
        this.state.gps.lat = input.gpsLat ?? this.state.gps.lat ?? 28.6139;
        this.state.gps.lng = input.gpsLng ?? this.state.gps.lng ?? 77.209;
        this.state.gps.satellites = input.gpsSatellites ?? 8;
        this.state.gps.hdop = 1.1;
      }
      this.state.gps.lastUpdateAt = now;
      this.state.sensorTimestamps.gps = now;
    }
    if (typeof input.gpsLat === 'number' && typeof input.gpsLng === 'number') {
      this.state.gps.lat = input.gpsLat;
      this.state.gps.lng = input.gpsLng;
      this.state.gps.valid = true;
      this.state.gps.status = 'acquired';
      this.state.gps.lastUpdateAt = now;
      this.state.gps.history = [
        ...this.state.gps.history.slice(-49),
        {
          timestamp: now,
          lat: input.gpsLat,
          lng: input.gpsLng,
          satellites: this.state.gps.satellites,
          hdop: this.state.gps.hdop,
        },
      ];
      this.state.sensorTimestamps.gps = now;
    }
    if (typeof input.gsmConnected === 'boolean') {
      this.state.gsm.connected = input.gsmConnected;
      if (!input.gsmConnected) {
        this.state.gsm.registered = false;
        this.state.gsm.signal = null;
        this.state.gsm.rssiDbm = null;
        this.state.gsm.operator = null;
      } else {
        this.state.gsm.registered = input.gsmRegistered ?? true;
        this.state.gsm.operator = 'SIM800L Demo Net';
        this.state.gsm.signal = input.gsmSignal ?? this.state.gsm.signal ?? 22;
        this.state.gsm.rssiDbm = -113 + (this.state.gsm.signal ?? 22) * 2;
      }
      this.state.gsm.lastUpdateAt = now;
      this.state.sensorTimestamps.gsm = now;
    }
    if (typeof input.gsmSignal === 'number' && this.state.gsm.connected) {
      this.state.gsm.signal = Math.max(0, Math.min(31, Math.round(input.gsmSignal)));
      this.state.gsm.rssiDbm = -113 + this.state.gsm.signal * 2;
      this.state.gsm.lastUpdateAt = now;
      this.state.sensorTimestamps.gsm = now;
    }
    if (typeof input.batteryVoltage === 'number') {
      this.state.battery.voltage = Number(input.batteryVoltage.toFixed(2));
      this.state.battery.measurementAvailable = true;
      if (typeof input.batteryPercent !== 'number') {
        const pct = Math.round(((input.batteryVoltage - 3.2) / (4.2 - 3.2)) * 100);
        this.state.battery.percent = Math.max(0, Math.min(100, pct));
      }
      this.state.battery.lowWarning = (this.state.battery.percent ?? 100) <= 20;
      this.state.sensorTimestamps.battery = now;
    }
    if (typeof input.batteryPercent === 'number') {
      this.state.battery.percent = Math.max(0, Math.min(100, Math.round(input.batteryPercent)));
      this.state.battery.measurementAvailable = true;
      this.state.battery.lowWarning = this.state.battery.percent <= 20;
      this.state.sensorTimestamps.battery = now;
    }
    if (typeof input.batteryCharging === 'boolean') {
      this.state.battery.charging = input.batteryCharging;
      this.state.sensorTimestamps.battery = now;
    }
    if (typeof input.buzzerActive === 'boolean') {
      this.state.buzzerActive = input.buzzerActive;
      this.state.sensorTimestamps.buzzer = now;
    }

    this.recomputeDerived(cfg, now);
    this.emit('state', this.getState());
    return this.getState();
  }

  triggerBuzzerTest(durationMs = 1200): void {
    const now = new Date().toISOString();
    this.state.buzzerActive = true;
    this.state.sensorTimestamps.buzzer = now;
    this.emit('state', this.getState());
    setTimeout(() => {
      this.state.buzzerActive = false;
      this.state.sensorTimestamps.buzzer = new Date().toISOString();
      this.emit('state', this.getState());
    }, durationMs);
  }

  triggerSimulatedEmergency(
    contactMasks: string[],
    onStageUpdate: (event: EmergencyEventRecord) => void,
  ): EmergencyEventRecord {
    this.clearEmergencyTimers();
    const id = `emg_sim_${Date.now()}`;
    const started = new Date().toISOString();
    const gpsValid = this.state.gps.valid && this.state.gps.lat !== null && this.state.gps.lng !== null;

    this.state.emergencyActive = true;
    this.state.emergencyStage = 'button_pressed';
    this.state.buzzerActive = true;
    this.state.sensorTimestamps.emergency = started;

    const record: EmergencyEventRecord = {
      id,
      timestamp: started,
      mode: 'demo',
      simulated: true,
      stage: 'button_pressed',
      active: true,
      lat: gpsValid ? this.state.gps.lat : null,
      lng: gpsValid ? this.state.gps.lng : null,
      gpsValid,
      smsStatus: 'Simulated workflow started — NO real SMS will be sent',
      contactsNotified: contactMasks,
      acknowledged: false,
      acknowledgedAt: null,
      notes: 'Simulated emergency trigger in DEMO MODE',
    };

    onStageUpdate({ ...record });
    this.emit('state', this.getState());

    const steps: Array<{ delay: number; stage: string; smsStatus: string }> = [
      { delay: 500, stage: 'gps_requested', smsStatus: 'Requesting GPS coordinates from NEO-6M (Simulated)...' },
      {
        delay: 1100,
        stage: 'gps_validated',
        smsStatus: gpsValid
          ? `GPS validated (${this.state.gps.lat?.toFixed(5)}, ${this.state.gps.lng?.toFixed(5)})`
          : 'GPS unavailable — continuing alert without coordinates',
      },
      {
        delay: 1800,
        stage: this.state.gsm.connected ? 'sms_sent' : 'sms_failed',
        smsStatus: this.state.gsm.connected
          ? 'Simulated SMS logged (Demo Mode: no real carrier SMS sent)'
          : 'Simulated GSM offline — SMS dispatch failed',
      },
    ];

    for (const step of steps) {
      const t = setTimeout(() => {
        this.state.emergencyStage = step.stage;
        if (step.stage === 'sms_sent') {
          this.state.gsm.lastSmsStatus = step.smsStatus;
        }
        onStageUpdate({
          ...record,
          stage: step.stage,
          smsStatus: step.smsStatus,
        });
        this.emit('state', this.getState());
      }, step.delay);
      this.emergencyTimers.push(t);
    }

    return record;
  }

  clearEmergency(): void {
    this.clearEmergencyTimers();
    this.state.emergencyActive = false;
    this.state.emergencyStage = 'cleared';
    this.state.buzzerActive = false;
    this.state.sensorTimestamps.emergency = new Date().toISOString();
    this.emit('state', this.getState());
  }

  private clearEmergencyTimers(): void {
    for (const t of this.emergencyTimers) clearTimeout(t);
    this.emergencyTimers = [];
  }

  private tick(): void {
    if (!this.active) return;
    const cfg = this.getConfig();
    if (!cfg.monitoringActive) return;

    const now = new Date().toISOString();
    this.state.uptimeMs = Date.now() - this.startedAt;
    this.state.lastMessageAt = now;

    if (this.autoDrift) {
      const jitter1 = Math.round((Math.random() - 0.5) * 6);
      const jitter2 = Math.round((Math.random() - 0.5) * 6);
      this.state.us1DistanceCm = Math.max(5, Math.min(350, this.baseUs1 + jitter1));
      this.state.us2DistanceCm = Math.max(5, Math.min(350, this.baseUs2 + jitter2));
      this.state.sensorTimestamps.us1 = now;
      this.state.sensorTimestamps.us2 = now;

      if (this.state.gps.status === 'acquired' && this.state.gps.lat !== null && this.state.gps.lng !== null) {
        const dLat = (Math.random() - 0.5) * 0.00004;
        const dLng = (Math.random() - 0.5) * 0.00004;
        this.state.gps.lat = Number((this.state.gps.lat + dLat).toFixed(6));
        this.state.gps.lng = Number((this.state.gps.lng + dLng).toFixed(6));
        this.state.gps.lastUpdateAt = now;
        this.state.gps.history = [
          ...this.state.gps.history.slice(-49),
          {
            timestamp: now,
            lat: this.state.gps.lat,
            lng: this.state.gps.lng,
            satellites: this.state.gps.satellites,
            hdop: this.state.gps.hdop,
          },
        ];
      }
    }

    this.recomputeDerived(cfg, now);

    this.state.history = [
      ...this.state.history.slice(-59),
      {
        timestamp: now,
        us1: cfg.enabledSensors.ultrasonic1 ? this.state.us1DistanceCm : null,
        us2: cfg.enabledSensors.ultrasonic2 ? this.state.us2DistanceCm : null,
        rainRaw: cfg.enabledSensors.rain ? this.state.rainAnalog : null,
        batteryVoltage: cfg.enabledSensors.battery ? this.state.battery.voltage : null,
      },
    ];

    this.emit('state', this.getState());
  }

  private recomputeDerived(cfg: DeviceConfig, now: string): void {
    const us1 = cfg.enabledSensors.ultrasonic1 ? this.state.us1DistanceCm : null;
    const us2 = cfg.enabledSensors.ultrasonic2 ? this.state.us2DistanceCm : null;
    this.state.obstacleStatus = evaluateObstacleLevel(
      us1,
      us2,
      cfg.safeDistanceCm,
      cfg.cautionDistanceCm,
    );
    if (!this.state.emergencyActive && cfg.enabledSensors.buzzer && !cfg.buzzerMuted) {
      this.state.buzzerActive = this.state.obstacleStatus === 'warning' || Boolean(this.state.rainWet);
      this.state.sensorTimestamps.buzzer = now;
    } else if (cfg.buzzerMuted && !this.state.emergencyActive) {
      this.state.buzzerActive = false;
    }
  }
}
