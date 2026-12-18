import { EventEmitter } from 'node:events';
import { DatabaseService, maskPhoneNumber } from '../db/database.js';
import { SerialManager, type AckResult } from '../serial/SerialManager.js';
import {
  UsbSerialGatewayAdapter,
  EspWifiGatewayAdapter,
  BluetoothGatewayAdapter,
  type HardwareGatewayAdapter,
} from '../adapters/GatewayAdapter.js';
import {
  SimulationEngine,
  createEmptyTelemetryState,
  evaluateObstacleLevel,
  type SimulationControlsInput,
} from '../simulation/SimulationEngine.js';
import type {
  ActivityLogRecord,
  CommandCentreSnapshot,
  DeviceConfig,
  DiagnosticResultItem,
  EmergencyEventRecord,
  IncomingSerialMessage,
  LogCategory,
  LogSeverity,
  OperatingMode,
  OutgoingCommandName,
  SerialConsoleEntry,
  TelemetryState,
} from '../types/protocol.js';

export class CommandCentreService extends EventEmitter {
  private mode: OperatingMode;
  private config: DeviceConfig;
  private liveState: TelemetryState;
  private consoleEntries: SerialConsoleEntry[] = [];
  private diagnostics: DiagnosticResultItem[];
  private staleCheckTimer: NodeJS.Timeout | null = null;
  private simulation: SimulationEngine;
  private adapters: Record<string, HardwareGatewayAdapter>;
  private lastTelemetryPersistMs = 0;
  private lastDemoObsAlert = false;
  private lastDemoWetAlert = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly serialManager: SerialManager,
    defaultMode: OperatingMode = 'demo',
  ) {
    super();
    this.mode = defaultMode;
    this.config = this.db.getConfig();
    this.liveState = createEmptyTelemetryState(false);
    this.diagnostics = this.createInitialDiagnostics();
    this.simulation = new SimulationEngine(() => this.config);

    this.adapters = {
      usb_serial: new UsbSerialGatewayAdapter(this.serialManager),
      wifi_esp: new EspWifiGatewayAdapter(),
      bluetooth: new BluetoothGatewayAdapter(),
    };

    this.wireSerialEvents();
    this.wireSimulationEvents();

    if (this.mode === 'demo') {
      this.simulation.start();
    }

    this.staleCheckTimer = setInterval(() => this.checkLiveStaleness(), 1000);
    this.logActivity(
      this.mode,
      'restart',
      'info',
      `Command Centre backend initialized in ${this.mode.toUpperCase()} mode`,
    );
  }

  shutdown(): void {
    if (this.staleCheckTimer) clearInterval(this.staleCheckTimer);
    this.simulation.stop();
  }

  getSnapshot(): CommandCentreSnapshot {
    return {
      mode: this.mode,
      serial: this.serialManager.getStatus(),
      live: structuredClone(this.liveState),
      demo: this.simulation.getState(),
      config: this.getMaskedConfig(),
      console: [...this.consoleEntries],
      emergencies: this.db.getEmergencyEvents(50),
      diagnostics: [...this.diagnostics],
      serverTime: new Date().toISOString(),
    };
  }

  getRawConfig(): DeviceConfig {
    return structuredClone(this.config);
  }

  getMaskedConfig(): DeviceConfig {
    return {
      ...structuredClone(this.config),
      emergencyContacts: this.config.emergencyContacts.map((c) => ({
        ...c,
        phone: maskPhoneNumber(c.phone),
      })),
    };
  }

  getMode(): OperatingMode {
    return this.mode;
  }

  setMode(newMode: OperatingMode): CommandCentreSnapshot {
    if (this.mode === newMode) return this.getSnapshot();
    this.mode = newMode;
    if (newMode === 'demo') {
      this.simulation.start();
    } else {
      this.simulation.stop();
    }
    this.logActivity(
      newMode,
      'config',
      'info',
      `Switched operating mode to ${newMode === 'demo' ? 'DEMO MODE (Simulation)' : 'LIVE HARDWARE MODE'}`,
    );
    this.emitUpdate();
    return this.getSnapshot();
  }

  updateConfig(partial: Partial<DeviceConfig>): DeviceConfig {
    const merged: DeviceConfig = {
      ...this.config,
      ...partial,
      enabledSensors: {
        ...this.config.enabledSensors,
        ...(partial.enabledSensors ?? {}),
      },
      pinMapping: {
        ...this.config.pinMapping,
        ...(partial.pinMapping ?? {}),
      },
      emergencyContacts: partial.emergencyContacts
        ? partial.emergencyContacts.map((incoming) => {
            // Preserve existing full phone if UI sent masked string unchanged
            const existing = this.config.emergencyContacts.find((e) => e.id === incoming.id);
            if (existing && incoming.phone.includes('•')) {
              return { ...incoming, phone: existing.phone };
            }
            return incoming;
          })
        : this.config.emergencyContacts,
    };

    this.config = merged;
    this.db.saveConfig(this.config);
    this.logActivity(
      this.mode,
      'config',
      'info',
      'Updated device configuration, thresholds, or pin mapping',
    );
    this.emitUpdate();
    return this.getMaskedConfig();
  }

  async listPorts() {
    return this.serialManager.listPorts();
  }

  async connectSerial(port: string, baudRate?: number, autoReconnect = true) {
    const rate = baudRate ?? this.config.baudRate;
    const status = await this.serialManager.connect(port, rate, autoReconnect);
    this.pushConsole({
      direction: 'system',
      channel: 'usb_serial',
      raw: `Connected to ${port} @ ${rate} baud`,
      status: 'ok',
    });
    return status;
  }

  async disconnectSerial() {
    const status = await this.serialManager.disconnect();
    this.liveState.connected = false;
    this.liveState.controllerStatus = 'offline';
    this.pushConsole({
      direction: 'system',
      channel: 'usb_serial',
      raw: 'Serial port disconnected',
      status: 'ok',
    });
    this.emitUpdate();
    return status;
  }

  async reconnectSerial() {
    return this.serialManager.reconnect();
  }

  async sendSerialCommand(
    cmd: OutgoingCommandName,
    params?: Record<string, unknown>,
  ): Promise<AckResult> {
    if (this.mode === 'demo' && !this.serialManager.getStatus().connected) {
      // Allow testing commands safely in Demo Mode without requiring physical Arduino
      const simId = `sim_cmd_${Date.now()}`;
      this.pushConsole({
        direction: 'out',
        channel: 'gateway',
        raw: JSON.stringify({ id: simId, cmd, params, mode: 'demo' }),
        parsedType: cmd,
        commandId: simId,
        status: 'ok',
      });
      if (cmd === 'BUZZER_TEST') {
        this.simulation.triggerBuzzerTest();
      } else if (cmd === 'EMERGENCY_TEST') {
        this.triggerSimulationEmergency();
      } else if (cmd === 'SET_THRESHOLD' && params) {
        this.updateConfig({
          safeDistanceCm: Number(params.safeCm ?? this.config.safeDistanceCm),
          cautionDistanceCm: Number(params.cautionCm ?? this.config.cautionDistanceCm),
          rainAnalogThreshold: Number(params.rainThreshold ?? this.config.rainAnalogThreshold),
        });
      }
      const ack: AckResult = {
        id: simId,
        cmd,
        ok: true,
        timedOut: false,
        message: `Demo Mode simulated ACK for ${cmd}`,
        latencyMs: 12,
      };
      this.pushConsole({
        direction: 'in',
        channel: 'gateway',
        raw: JSON.stringify({ type: 'ack', id: simId, ok: true, message: ack.message }),
        parsedType: 'ack',
        commandId: simId,
        status: 'ok',
      });
      this.logActivity('demo', 'command', 'info', `Simulated command ${cmd} acknowledged`);
      return ack;
    }

    if (cmd === 'EMERGENCY_TEST') {
      params = { ...(params ?? {}), simulated: true };
    }

    const result = await this.serialManager.sendCommand(
      cmd,
      params,
      this.config.connectionTimeoutMs,
    );
    this.logActivity(
      'live',
      'command',
      result.ok ? 'info' : 'warning',
      `Command ${cmd} (${result.id}): ${result.message}`,
    );
    return result;
  }

  updateSimulation(input: SimulationControlsInput): TelemetryState {
    const state = this.simulation.updateControls(input);
    this.logActivity('demo', 'sensor', 'info', 'Updated simulation parameters');
    this.emitUpdate();
    return state;
  }

  resetSimulation(): TelemetryState {
    const state = this.simulation.reset();
    this.logActivity('demo', 'restart', 'info', 'Reset simulation state to defaults');
    this.emitUpdate();
    return state;
  }

  triggerSimulationEmergency(): EmergencyEventRecord {
    const contacts = this.config.emergencyContacts
      .filter((c) => c.enabled)
      .map((c) => maskPhoneNumber(c.phone));

    const record = this.simulation.triggerSimulatedEmergency(contacts, (updated) => {
      this.db.upsertEmergencyEvent(updated);
      if (updated.stage === 'sms_sent' || updated.stage === 'sms_failed') {
        this.db.insertSmsLog({
          id: `sms_${Date.now()}`,
          timestamp: new Date().toISOString(),
          mode: 'demo',
          simulated: true,
          recipientMasked: contacts.join(', ') || 'None configured',
          messagePreview: '[SIMULATED] Emergency alert triggered in DEMO MODE (no real SMS sent)',
          status: updated.stage === 'sms_sent' ? 'SIMULATED_LOGGED' : 'SIMULATED_GSM_OFFLINE',
          response: updated.smsStatus,
        });
      }
      this.emit('emergency', updated);
      this.emitUpdate();
    });

    this.logActivity(
      'demo',
      'emergency',
      'critical',
      'Simulated emergency triggered in DEMO MODE (no real SMS transmitted)',
    );
    return record;
  }

  clearSimulationEmergency(): void {
    this.simulation.clearEmergency();
    const events = this.db.getEmergencyEvents(10).filter((e) => e.mode === 'demo' && e.active);
    for (const ev of events) {
      this.db.upsertEmergencyEvent({
        ...ev,
        active: false,
        stage: 'cleared',
        acknowledged: true,
        acknowledgedAt: new Date().toISOString(),
      });
    }
    this.logActivity('demo', 'emergency', 'info', 'Cleared simulated emergency state');
    this.emitUpdate();
  }

  acknowledgeEmergency(id: string): EmergencyEventRecord | null {
    const list = this.db.getEmergencyEvents(100);
    const target = list.find((e) => e.id === id);
    if (!target) return null;
    const updated: EmergencyEventRecord = {
      ...target,
      active: false,
      acknowledged: true,
      acknowledgedAt: new Date().toISOString(),
    };
    this.db.upsertEmergencyEvent(updated);
    if (this.mode === 'demo') {
      this.simulation.clearEmergency();
    } else {
      this.liveState.emergencyActive = false;
      this.liveState.emergencyStage = 'cleared';
    }
    this.logActivity(this.mode, 'emergency', 'info', `Emergency ${id} acknowledged by administrator`);
    this.emitUpdate();
    return updated;
  }

  async runDiagnostics(componentKey?: string): Promise<DiagnosticResultItem[]> {
    const activeState = this.mode === 'demo' ? this.simulation.getState() : this.liveState;
    const now = new Date().toISOString();

    if (this.mode === 'live' && this.serialManager.getStatus().connected) {
      try {
        await this.serialManager.sendCommand('GET_STATUS', undefined, 2500);
      } catch {
        // Proceed to evaluate live state honestly
      }
    }

    const evaluateOne = (key: string, component: string): DiagnosticResultItem => {
      switch (key) {
        case 'arduino': {
          const ok =
            this.mode === 'demo'
              ? true
              : activeState.connected && !activeState.isStale && activeState.lastMessageAt !== null;
          return {
            component,
            key,
            available: ok,
            status: ok ? 'pass' : 'fail',
            lastResponse: activeState.lastMessageAt,
            dataValid: ok,
            error: ok
              ? null
              : this.mode === 'live'
                ? 'Arduino Nano not connected or not reporting on USB Serial'
                : null,
            checkedAt: now,
          };
        }
        case 'us1': {
          const valid = activeState.us1DistanceCm !== null;
          return {
            component,
            key,
            available: valid && !activeState.isStale,
            status: valid ? (activeState.isStale ? 'warn' : 'pass') : 'fail',
            lastResponse: activeState.sensorTimestamps.us1,
            dataValid: valid,
            error: valid ? null : 'No ultrasonic 1 distance reading received',
            checkedAt: now,
          };
        }
        case 'us2': {
          const valid = activeState.us2DistanceCm !== null;
          return {
            component,
            key,
            available: valid && !activeState.isStale,
            status: valid ? (activeState.isStale ? 'warn' : 'pass') : 'fail',
            lastResponse: activeState.sensorTimestamps.us2,
            dataValid: valid,
            error: valid ? null : 'No ultrasonic 2 distance reading received',
            checkedAt: now,
          };
        }
        case 'rain': {
          const valid = activeState.rainAnalog !== null;
          return {
            component,
            key,
            available: valid && !activeState.isStale,
            status: valid ? 'pass' : 'fail',
            lastResponse: activeState.sensorTimestamps.rain,
            dataValid: valid,
            error: valid ? null : 'No rain sensor reading received',
            checkedAt: now,
          };
        }
        case 'gps': {
          const connected = activeState.gps.status !== 'unavailable';
          const acquired = activeState.gps.valid;
          return {
            component,
            key,
            available: connected,
            status: acquired ? 'pass' : connected ? 'warn' : 'fail',
            lastResponse: activeState.gps.lastUpdateAt,
            dataValid: acquired,
            error: acquired
              ? null
              : connected
                ? `GPS status: ${activeState.gps.status}`
                : 'GPS module disconnected or unavailable',
            checkedAt: now,
          };
        }
        case 'gsm': {
          const ok = activeState.gsm.connected;
          return {
            component,
            key,
            available: ok,
            status: ok && activeState.gsm.registered ? 'pass' : ok ? 'warn' : 'fail',
            lastResponse: activeState.gsm.lastUpdateAt,
            dataValid: ok,
            error: ok ? null : 'SIM800L GSM module disconnected or unregistered',
            checkedAt: now,
          };
        }
        case 'buzzer': {
          const ok = activeState.connected && this.config.enabledSensors.buzzer;
          return {
            component,
            key,
            available: ok,
            status: ok ? 'pass' : 'fail',
            lastResponse: activeState.sensorTimestamps.buzzer,
            dataValid: ok,
            error: ok ? null : 'Controller offline or buzzer disabled',
            checkedAt: now,
          };
        }
        case 'emergency_button': {
          const ok = activeState.connected && !activeState.isStale;
          return {
            component,
            key,
            available: ok,
            status: ok ? 'pass' : 'fail',
            lastResponse: activeState.sensorTimestamps.emergency ?? activeState.lastMessageAt,
            dataValid: ok,
            error: ok ? null : 'Controller offline — button state cannot be verified',
            checkedAt: now,
          };
        }
        case 'battery': {
          const ok = activeState.battery.measurementAvailable;
          return {
            component,
            key,
            available: ok,
            status: ok ? (activeState.battery.lowWarning ? 'warn' : 'pass') : 'warn',
            lastResponse: activeState.sensorTimestamps.battery,
            dataValid: ok,
            error: ok ? null : 'No battery voltage divider measurement source reported',
            checkedAt: now,
          };
        }
        default:
          return {
            component,
            key,
            available: false,
            status: 'untested',
            lastResponse: null,
            dataValid: false,
            error: 'Unknown component',
            checkedAt: now,
          };
      }
    };

    if (componentKey) {
      this.diagnostics = this.diagnostics.map((d) =>
        d.key === componentKey ? evaluateOne(d.key, d.component) : d,
      );
    } else {
      this.diagnostics = this.diagnostics.map((d) => evaluateOne(d.key, d.component));
    }

    this.logActivity(
      this.mode,
      'sensor',
      'info',
      `Ran diagnostics for ${componentKey ?? 'all 9 hardware components'}`,
    );
    this.emitUpdate();
    return [...this.diagnostics];
  }

  private wireSimulationEvents(): void {
    this.simulation.on('state', (demoState: TelemetryState) => {
      if (this.mode !== 'demo') return;
      const nowMs = Date.now();
      if (nowMs - this.lastTelemetryPersistMs >= 3000) {
        this.lastTelemetryPersistMs = nowMs;
        this.persistTelemetry('demo', demoState);
      }

      const contacts =
        this.config.emergencyContacts
          .filter((c) => c.enabled)
          .map((c) => maskPhoneNumber(c.phone))
          .join(', ') || 'None configured';

      const isObsWarn = demoState.obstacleStatus === 'warning';
      if (isObsWarn && !this.lastDemoObsAlert) {
        this.logActivity(
          'demo',
          'obstacle',
          'warning',
          `Simulated obstacle warning (US1=${demoState.us1DistanceCm}cm, US2=${demoState.us2DistanceCm}cm) — simulated alert queued for ${contacts}`,
        );
        this.db.insertSmsLog({
          id: `sms_demo_obs_${Date.now()}`,
          timestamp: new Date().toISOString(),
          mode: 'demo',
          simulated: true,
          recipientMasked: contacts,
          messagePreview: `[SIMULATED] Obstacle alert (no real SMS sent)`,
          status: 'SIMULATED_LOGGED',
          response: 'Demo Mode alert simulation',
        });
      }
      this.lastDemoObsAlert = isObsWarn;

      const isWet = Boolean(demoState.rainWet);
      if (isWet && !this.lastDemoWetAlert) {
        this.logActivity(
          'demo',
          'water',
          'warning',
          `Simulated water detection (ADC=${demoState.rainAnalog}) — simulated alert queued for ${contacts}`,
        );
        this.db.insertSmsLog({
          id: `sms_demo_wet_${Date.now()}`,
          timestamp: new Date().toISOString(),
          mode: 'demo',
          simulated: true,
          recipientMasked: contacts,
          messagePreview: `[SIMULATED] Water alert (no real SMS sent)`,
          status: 'SIMULATED_LOGGED',
          response: 'Demo Mode alert simulation',
        });
      }
      this.lastDemoWetAlert = isWet;

      this.emit('telemetry', { mode: 'demo', state: demoState });
      this.emitUpdate();
    });
  }

  private wireSerialEvents(): void {
    this.serialManager.on('status', (status) => {
      this.liveState.connected = status.connected;
      this.liveState.controllerStatus = status.connected
        ? 'online'
        : status.connecting
          ? 'connecting'
          : status.lastError
            ? 'error'
            : 'offline';
      this.emit('serial_status', status);
      this.emitUpdate();
    });

    this.serialManager.on('connected', ({ port, baudRate }) => {
      this.liveState.connected = true;
      this.liveState.controllerStatus = 'online';
      this.liveState.isStale = false;
      this.logActivity('live', 'connection', 'info', `Connected to Arduino Nano on ${port} @ ${baudRate} baud`);
      // Automatically request initial status on connect
      void this.serialManager.sendCommand('GET_STATUS', undefined, 2500).catch(() => {});
    });

    this.serialManager.on('disconnected', ({ reason, port }) => {
      this.liveState.connected = false;
      this.liveState.controllerStatus = 'offline';
      this.logActivity(
        'live',
        'connection',
        reason === 'unexpected' ? 'error' : 'info',
        `Serial port ${port ?? ''} disconnected (${reason})`,
      );
      this.emitUpdate();
    });

    this.serialManager.on('reconnecting', ({ port, attempt }) => {
      this.liveState.controllerStatus = 'connecting';
      this.pushConsole({
        direction: 'system',
        channel: 'usb_serial',
        raw: `Reconnecting to ${port} (attempt ${attempt})...`,
        status: 'pending',
      });
      this.emitUpdate();
    });

    this.serialManager.on('error_event', (errMsg: string) => {
      this.pushConsole({
        direction: 'error',
        channel: 'usb_serial',
        raw: `Serial Error: ${errMsg}`,
        status: 'error',
      });
      this.logActivity('live', 'connection', 'error', `Serial error: ${errMsg}`);
      this.emitUpdate();
    });

    this.serialManager.on('tx', ({ id, cmd, raw }) => {
      this.pushConsole({
        direction: 'out',
        channel: 'usb_serial',
        raw,
        parsedType: cmd,
        commandId: id,
        status: 'pending',
      });
      this.emitUpdate();
    });

    this.serialManager.on('ack', (ack: AckResult) => {
      this.pushConsole({
        direction: 'in',
        channel: 'usb_serial',
        raw: JSON.stringify(ack),
        parsedType: 'ack',
        commandId: ack.id,
        status: ack.ok ? 'ok' : 'error',
      });
      this.emitUpdate();
    });

    this.serialManager.on('command_timeout', (timeoutRes: AckResult) => {
      this.pushConsole({
        direction: 'error',
        channel: 'usb_serial',
        raw: timeoutRes.message,
        parsedType: timeoutRes.cmd,
        commandId: timeoutRes.id,
        status: 'timeout',
      });
      this.logActivity('live', 'command', 'warning', timeoutRes.message);
      this.emitUpdate();
    });

    this.serialManager.on('malformed', ({ raw, reason }) => {
      this.pushConsole({
        direction: 'error',
        channel: 'usb_serial',
        raw: `REJECTED: ${raw} | Reason: ${reason}`,
        status: 'error',
      });
      this.logActivity('live', 'connection', 'warning', `Malformed serial message rejected: ${reason}`);
      this.emitUpdate();
    });

    this.serialManager.on('message', (msg: IncomingSerialMessage, rawLine: string) => {
      this.handleLiveMessage(msg, rawLine);
    });
  }

  private handleLiveMessage(msg: IncomingSerialMessage, rawLine: string): void {
    const now = new Date().toISOString();
    this.liveState.lastMessageAt = now;
    this.liveState.isStale = false;
    this.liveState.connected = true;
    this.liveState.controllerStatus = 'online';

    const channel = msg.type === 'gps' ? 'gps' : msg.type === 'gsm' ? 'gsm' : 'usb_serial';
    if (msg.type !== 'ack') {
      this.pushConsole({
        direction: 'in',
        channel,
        raw: rawLine,
        parsedType: msg.type,
        status: 'ok',
      });
    }

    switch (msg.type) {
      case 'telemetry': {
        if (msg.us1 !== undefined) {
          this.liveState.us1DistanceCm = msg.us1;
          this.liveState.sensorTimestamps.us1 = now;
        }
        if (msg.us2 !== undefined) {
          this.liveState.us2DistanceCm = msg.us2;
          this.liveState.sensorTimestamps.us2 = now;
        }
        if (msg.rain !== undefined && msg.rain !== null) {
          this.liveState.rainWet = msg.rain.wet;
          this.liveState.rainAnalog = msg.rain.raw;
          this.liveState.sensorTimestamps.rain = now;
          if (msg.rain.wet) {
            this.logActivity('live', 'water', 'warning', `Water detected (analog=${msg.rain.raw})`);
          }
        }
        if (typeof msg.buzzer === 'boolean') {
          this.liveState.buzzerActive = msg.buzzer;
          this.liveState.sensorTimestamps.buzzer = now;
        }
        if (typeof msg.emergency === 'boolean') {
          this.liveState.emergencyActive = msg.emergency;
          this.liveState.sensorTimestamps.emergency = now;
        }
        if (msg.battery !== undefined && msg.battery !== null) {
          const hasVoltage = typeof msg.battery.voltage === 'number';
          const hasPercent = typeof msg.battery.percent === 'number';
          this.liveState.battery = {
            voltage: msg.battery.voltage ?? null,
            percent: msg.battery.percent ?? null,
            charging: msg.battery.charging ?? null,
            lowWarning: hasPercent ? (msg.battery.percent ?? 100) <= 20 : false,
            measurementAvailable: hasVoltage || hasPercent,
          };
          if (hasVoltage || hasPercent) {
            this.liveState.sensorTimestamps.battery = now;
          }
        }

        const prevObs = this.liveState.obstacleStatus;
        this.liveState.obstacleStatus = evaluateObstacleLevel(
          this.liveState.us1DistanceCm,
          this.liveState.us2DistanceCm,
          this.config.safeDistanceCm,
          this.config.cautionDistanceCm,
        );
        if (this.liveState.obstacleStatus === 'warning' && prevObs !== 'warning') {
          this.logActivity(
            'live',
            'obstacle',
            'warning',
            `Obstacle warning: US1=${this.liveState.us1DistanceCm ?? 'N/A'}cm, US2=${this.liveState.us2DistanceCm ?? 'N/A'}cm`,
          );
        }

        this.liveState.history = [
          ...this.liveState.history.slice(-59),
          {
            timestamp: now,
            us1: this.liveState.us1DistanceCm,
            us2: this.liveState.us2DistanceCm,
            rainRaw: this.liveState.rainAnalog,
            batteryVoltage: this.liveState.battery.voltage,
          },
        ];

        this.persistTelemetry('live', this.liveState);
        break;
      }

      case 'gps': {
        this.liveState.gps.status = msg.status;
        this.liveState.gps.valid = msg.valid;
        this.liveState.gps.lat = msg.valid && msg.lat !== undefined ? msg.lat : null;
        this.liveState.gps.lng = msg.valid && msg.lng !== undefined ? msg.lng : null;
        this.liveState.gps.satellites = msg.satellites ?? null;
        this.liveState.gps.hdop = msg.hdop ?? null;
        this.liveState.gps.altitude = msg.altitude ?? null;
        this.liveState.gps.speed = msg.speed ?? null;
        this.liveState.gps.lastUpdateAt = now;
        this.liveState.sensorTimestamps.gps = now;

        if (msg.valid && msg.lat != null && msg.lng != null) {
          this.liveState.gps.history = [
            ...this.liveState.gps.history.slice(-49),
            {
              timestamp: now,
              lat: msg.lat,
              lng: msg.lng,
              satellites: msg.satellites ?? null,
              hdop: msg.hdop ?? null,
            },
          ];
          this.logActivity(
            'live',
            'gps',
            'info',
            `GPS fix acquired: ${msg.lat.toFixed(5)}, ${msg.lng.toFixed(5)}`,
          );
        }
        break;
      }

      case 'gsm': {
        this.liveState.gsm.connected = msg.connected;
        this.liveState.gsm.registered = msg.registered ?? false;
        this.liveState.gsm.operator = msg.operator ?? null;
        this.liveState.gsm.signal = msg.signal ?? null;
        this.liveState.gsm.rssiDbm =
          typeof msg.rssiDbm === 'number'
            ? msg.rssiDbm
            : typeof msg.signal === 'number'
              ? -113 + msg.signal * 2
              : null;
        this.liveState.gsm.lastSmsStatus = msg.lastSmsStatus ?? this.liveState.gsm.lastSmsStatus;
        this.liveState.gsm.lastUpdateAt = now;
        this.liveState.sensorTimestamps.gsm = now;
        break;
      }

      case 'alert': {
        const severity: LogSeverity = msg.level === 'critical' ? 'critical' : msg.level;
        const cat: LogCategory =
          msg.source === 'water'
            ? 'water'
            : msg.source === 'obstacle'
              ? 'obstacle'
              : msg.source === 'emergency'
                ? 'emergency'
                : 'sensor';
        const contacts =
          this.config.emergencyContacts
            .filter((c) => c.enabled)
            .map((c) => maskPhoneNumber(c.phone))
            .join(', ') || 'Configured in firmware';
        const maskedMsg = msg.message.replace(/\+?\d[\d\s-]{7,15}\d/g, (m) => maskPhoneNumber(m));
        if (/sms alert sent/i.test(msg.message)) {
          this.liveState.gsm.lastSmsStatus = `Alert SMS sent to ${contacts}`;
          this.db.insertSmsLog({
            id: `sms_live_alert_${Date.now()}`,
            timestamp: now,
            mode: 'live',
            simulated: false,
            recipientMasked: contacts,
            messagePreview: maskedMsg,
            status: 'SENT_BY_SIM800L',
            response: 'Arduino SIM800L alert dispatch',
          });
        }
        this.logActivity('live', cat, severity, maskedMsg);
        break;
      }

      case 'emergency': {
        this.liveState.emergencyActive = msg.active;
        this.liveState.emergencyStage = msg.stage;
        this.liveState.sensorTimestamps.emergency = now;
        const contacts = this.config.emergencyContacts
          .filter((c) => c.enabled)
          .map((c) => maskPhoneNumber(c.phone));

        const record: EmergencyEventRecord = {
          id: `emg_live_${Date.now()}`,
          timestamp: now,
          mode: 'live',
          simulated: Boolean(msg.simulated),
          stage: msg.stage,
          active: msg.active,
          lat: msg.lat ?? this.liveState.gps.lat,
          lng: msg.lng ?? this.liveState.gps.lng,
          gpsValid: Boolean(msg.gpsValid ?? this.liveState.gps.valid),
          smsStatus: msg.smsStatus ?? msg.stage,
          contactsNotified: contacts,
          acknowledged: !msg.active,
          acknowledgedAt: msg.active ? null : now,
          notes: msg.message ?? `Hardware emergency event (${msg.stage})`,
        };
        this.db.upsertEmergencyEvent(record);
        if (msg.stage === 'sms_sent' || msg.stage === 'sms_failed') {
          this.db.insertSmsLog({
            id: `sms_live_${Date.now()}`,
            timestamp: now,
            mode: 'live',
            simulated: Boolean(msg.simulated),
            recipientMasked: contacts.join(', ') || 'Configured in firmware',
            messagePreview: msg.message ?? 'Hardware Emergency SMS',
            status: msg.stage === 'sms_sent' ? 'SENT_BY_SIM800L' : 'FAILED',
            response: msg.smsStatus ?? null,
          });
        }
        this.logActivity(
          'live',
          'emergency',
          msg.active ? 'critical' : 'info',
          `Hardware Emergency [${msg.stage}]: ${msg.message ?? msg.smsStatus ?? 'event received'}`,
        );
        this.emit('emergency', record);
        break;
      }

      case 'device_status': {
        this.liveState.deviceId = msg.deviceId ?? this.liveState.deviceId;
        this.liveState.firmwareVersion = msg.firmware ?? this.liveState.firmwareVersion;
        this.liveState.uptimeMs = msg.uptimeMs ?? this.liveState.uptimeMs;
        break;
      }

      case 'ack':
        break;
    }

    if (this.mode === 'live') {
      this.emit('telemetry', { mode: 'live', state: structuredClone(this.liveState) });
    }
    this.emitUpdate();
  }

  private checkLiveStaleness(): void {
    if (!this.liveState.connected || !this.liveState.lastMessageAt) {
      return;
    }
    const elapsed = Date.now() - Date.parse(this.liveState.lastMessageAt);
    const shouldBeStale = elapsed > this.config.staleTimeoutMs;
    if (shouldBeStale !== this.liveState.isStale) {
      this.liveState.isStale = shouldBeStale;
      if (shouldBeStale) {
        this.logActivity(
          'live',
          'connection',
          'warning',
          `Live controller data became stale (no message for ${Math.round(elapsed / 1000)}s)`,
        );
      }
      this.emitUpdate();
    }
  }

  private persistTelemetry(mode: OperatingMode, state: TelemetryState): void {
    this.db.insertTelemetrySample({
      timestamp: new Date().toISOString(),
      mode,
      us1: state.us1DistanceCm,
      us2: state.us2DistanceCm,
      rainWet: state.rainWet,
      rainRaw: state.rainAnalog,
      buzzer: state.buzzerActive,
      emergency: state.emergencyActive,
      batteryVoltage: state.battery.voltage,
      batteryPercent: state.battery.percent,
      gpsValid: state.gps.valid,
      gpsLat: state.gps.lat,
      gpsLng: state.gps.lng,
      gsmConnected: state.gsm.connected,
      gsmSignal: state.gsm.signal,
    });
  }

  private logActivity(
    mode: OperatingMode,
    category: LogCategory,
    severity: LogSeverity,
    description: string,
  ): void {
    const record: ActivityLogRecord = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      mode,
      category,
      severity,
      description,
      deviceStatus:
        mode === 'demo'
          ? 'DEMO_SIMULATED'
          : this.liveState.connected
            ? this.liveState.isStale
              ? 'LIVE_STALE'
              : 'LIVE_CONNECTED'
            : 'LIVE_OFFLINE',
    };
    this.db.insertActivityLog(record);
    this.emit('activity', record);
  }

  private pushConsole(
    entry: Omit<SerialConsoleEntry, 'id' | 'timestamp' | 'mode'>,
  ): void {
    const item: SerialConsoleEntry = {
      ...entry,
      id: `con_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      mode: this.mode,
    };
    this.consoleEntries = [item, ...this.consoleEntries].slice(0, 150);
    this.emit('console', item);
  }

  private emitUpdate(): void {
    this.emit('snapshot', this.getSnapshot());
  }

  private createInitialDiagnostics(): DiagnosticResultItem[] {
    return [
      { key: 'arduino', component: 'Arduino Nano Controller', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'us1', component: 'Ultrasonic Sensor 1 (Front)', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'us2', component: 'Ultrasonic Sensor 2 (Lower)', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'rain', component: 'Rain / Water Sensor', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'gps', component: 'NEO-6M GPS Module', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'gsm', component: 'SIM800L GSM Module', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'buzzer', component: 'Piezo Buzzer Alert', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'emergency_button', component: 'Emergency Push Button', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
      { key: 'battery', component: 'Battery & Power Monitor', available: false, status: 'untested', lastResponse: null, dataValid: false, error: null, checkedAt: null },
    ];
  }
}
