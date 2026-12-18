import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SerialPort } from 'serialport';
import {
  IncomingSerialMessageSchema,
  type AckMessageSchema,
  type IncomingSerialMessage,
  type OutgoingCommand,
  type OutgoingCommandName,
  type SerialGatewayStatus,
  type SerialPortInfoItem,
} from '../types/protocol.js';
import type { z } from 'zod';

export type AckResult = {
  id: string;
  cmd: OutgoingCommandName;
  ok: boolean;
  timedOut: boolean;
  message: string;
  data?: Record<string, unknown>;
  latencyMs: number;
};

export interface SerialTransport extends EventEmitter {
  readonly isOpen: boolean;
  open(callback: (err?: Error | null) => void): void;
  close(callback: (err?: Error | null) => void): void;
  write(data: string | Buffer, callback?: (err?: Error | null) => void): boolean;
}

export interface SerialTransportProvider {
  listPorts(): Promise<SerialPortInfoItem[]>;
  createTransport(path: string, baudRate: number): SerialTransport;
}

const execFileAsync = promisify(execFile);

async function getWindowsActiveComPorts(): Promise<Set<string> | null> {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execFileAsync('reg', [
      'query',
      'HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM',
    ]);
    const active = new Set<string>();
    const matches = stdout.match(/\bCOM\d+\b/gi) ?? [];
    for (const m of matches) {
      active.add(m.toUpperCase());
    }
    return active;
  } catch {
    return null;
  }
}

class NodeSerialPortProvider implements SerialTransportProvider {
  async listPorts(): Promise<SerialPortInfoItem[]> {
    const [ports, activeWinPorts] = await Promise.all([
      SerialPort.list(),
      getWindowsActiveComPorts(),
    ]);
    const filtered =
      activeWinPorts !== null
        ? ports.filter((p) => activeWinPorts.has(p.path.toUpperCase()))
        : ports;

    return filtered.map((p) => {
      const record = p as unknown as Record<string, unknown>;
      return {
        path: p.path,
        manufacturer: p.manufacturer,
        serialNumber: p.serialNumber,
        pnpId: p.pnpId,
        locationId: p.locationId,
        vendorId: p.vendorId,
        productId: p.productId,
        friendlyName: typeof record.friendlyName === 'string' ? record.friendlyName : undefined,
      };
    });
  }

  createTransport(path: string, baudRate: number): SerialTransport {
    const port = new SerialPort({
      path,
      baudRate,
      autoOpen: false,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
    });
    return port as unknown as SerialTransport;
  }
}

interface PendingCommand {
  id: string;
  cmd: OutgoingCommandName;
  sentAt: number;
  timer: NodeJS.Timeout;
  resolve: (result: AckResult) => void;
}

export class SerialManager extends EventEmitter {
  private provider: SerialTransportProvider;
  private transport: SerialTransport | null = null;
  private rxBuffer = '';
  private cmdSeq = 0;
  private pendingCommands = new Map<string, PendingCommand>();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private intentionalDisconnect = false;
  private lastTargetPort: string | null = null;
  private lastTargetBaud = 115200;

  private status: SerialGatewayStatus = {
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
  };

  constructor(provider?: SerialTransportProvider) {
    super();
    this.provider = provider ?? new NodeSerialPortProvider();
  }

  getStatus(): SerialGatewayStatus {
    return { ...this.status };
  }

  setAutoReconnect(enabled: boolean): void {
    this.status.autoReconnect = enabled;
    this.emit('status', this.getStatus());
  }

  async listPorts(): Promise<SerialPortInfoItem[]> {
    return this.provider.listPorts();
  }

  async connect(portPath: string, baudRate = 115200, autoReconnect = true): Promise<SerialGatewayStatus> {
    const cleanPath = portPath.trim();
    if (!cleanPath) {
      throw new Error('COM port path is required. Select a specific Windows COM port.');
    }

    if (this.status.connecting) {
      throw new Error(`Connection attempt already in progress for ${this.status.port ?? cleanPath}.`);
    }

    if (this.status.connected) {
      if (this.status.port === cleanPath) {
        throw new Error(`Already connected to ${cleanPath}. Disconnect before reconnecting.`);
      }
      throw new Error(
        `Serial port ${this.status.port} is currently open. Disconnect it before connecting to ${cleanPath}.`,
      );
    }

    this.clearReconnectTimer();
    this.intentionalDisconnect = false;
    this.lastTargetPort = cleanPath;
    this.lastTargetBaud = baudRate;
    this.status.connecting = true;
    this.status.port = cleanPath;
    this.status.baudRate = baudRate;
    this.status.autoReconnect = autoReconnect;
    this.status.lastError = null;
    this.rxBuffer = '';
    this.emit('status', this.getStatus());

    const transport = this.provider.createTransport(cleanPath, baudRate);
    this.transport = transport;
    this.attachTransportListeners(transport, cleanPath);

    await new Promise<void>((resolve, reject) => {
      transport.open((err) => {
        if (err) {
          const msg = /file not found/i.test(err.message)
            ? `${cleanPath} is not physically connected. Plug in the Arduino Nano USB data cable and click Refresh.`
            : err.message;
          this.status.connecting = false;
          this.status.connected = false;
          this.status.lastError = msg;
          this.detachTransport(transport);
          this.transport = null;
          this.emit('error_event', msg);
          this.emit('status', this.getStatus());
          reject(new Error(msg));
          return;
        }
        this.status.connecting = false;
        this.status.connected = true;
        this.status.reconnectAttempts = 0;
        this.status.lastError = null;
        this.emit('connected', { port: cleanPath, baudRate });
        this.emit('status', this.getStatus());
        resolve();
      });
    });

    return this.getStatus();
  }

  async disconnect(): Promise<SerialGatewayStatus> {
    this.intentionalDisconnect = true;
    this.clearReconnectTimer();
    this.rejectAllPending('Serial port disconnected by administrator');

    const transport = this.transport;
    if (!transport) {
      this.status.connected = false;
      this.status.connecting = false;
      this.emit('status', this.getStatus());
      return this.getStatus();
    }

    await new Promise<void>((resolve) => {
      if (!transport.isOpen) {
        this.detachTransport(transport);
        this.transport = null;
        resolve();
        return;
      }
      transport.close(() => {
        this.detachTransport(transport);
        this.transport = null;
        resolve();
      });
    });

    this.status.connected = false;
    this.status.connecting = false;
    this.rxBuffer = '';
    this.emit('disconnected', { reason: 'manual', port: this.status.port });
    this.emit('status', this.getStatus());
    return this.getStatus();
  }

  async reconnect(): Promise<SerialGatewayStatus> {
    if (!this.lastTargetPort) {
      throw new Error('No previous COM port selected to reconnect.');
    }
    if (this.status.connected) {
      await this.disconnect();
    }
    return this.connect(this.lastTargetPort, this.lastTargetBaud, this.status.autoReconnect);
  }

  async sendCommand(
    cmd: OutgoingCommandName,
    params?: Record<string, unknown>,
    timeoutMs = 4000,
  ): Promise<AckResult> {
    if (!this.transport || !this.status.connected || !this.transport.isOpen) {
      throw new Error('Cannot send command: Arduino Nano serial port is not connected.');
    }

    const id = `cmd_${Date.now()}_${++this.cmdSeq}`;
    const payload: OutgoingCommand = {
      id,
      cmd,
      ...(params ? { params } : {}),
      ts: Date.now(),
    };

    const jsonLine = `${JSON.stringify(payload)}\n`;

    return new Promise<AckResult>((resolve, reject) => {
      const sentAt = Date.now();
      const timer = setTimeout(() => {
        this.pendingCommands.delete(id);
        const timeoutResult: AckResult = {
          id,
          cmd,
          ok: false,
          timedOut: true,
          message: `Command ${cmd} (${id}) timed out after ${timeoutMs}ms without acknowledgement`,
          latencyMs: Date.now() - sentAt,
        };
        this.emit('command_timeout', timeoutResult);
        resolve(timeoutResult);
      }, timeoutMs);

      this.pendingCommands.set(id, { id, cmd, sentAt, timer, resolve });

      this.transport!.write(jsonLine, (err) => {
        if (err) {
          clearTimeout(timer);
          this.pendingCommands.delete(id);
          this.status.lastError = err.message;
          this.emit('error_event', err.message);
          reject(err);
          return;
        }
        this.status.commandsSent += 1;
        this.emit('tx', { id, cmd, raw: jsonLine.trim() });
        this.emit('status', this.getStatus());
      });
    });
  }

  private attachTransportListeners(transport: SerialTransport, portPath: string): void {
    transport.on('data', this.onData);
    transport.on('error', this.onTransportError);
    transport.on('close', () => this.onTransportClose(portPath));
  }

  private detachTransport(transport: SerialTransport): void {
    transport.removeAllListeners('data');
    transport.removeAllListeners('error');
    transport.removeAllListeners('close');
  }

  private onData = (chunk: Buffer | string): void => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    this.status.bytesReceived += Buffer.byteLength(text, 'utf8');
    this.rxBuffer += text;

    // Prevent runaway buffer if device sends binary garbage without newlines
    if (this.rxBuffer.length > 65536) {
      this.status.malformedCount += 1;
      this.emit('malformed', {
        raw: this.rxBuffer.slice(0, 200),
        reason: 'Serial line buffer exceeded 64KB without newline delimiter; buffer cleared.',
      });
      this.rxBuffer = '';
      return;
    }

    let newlineIndex = this.rxBuffer.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = this.rxBuffer.slice(0, newlineIndex).replace(/\r$/, '').trim();
      this.rxBuffer = this.rxBuffer.slice(newlineIndex + 1);
      if (line.length > 0) {
        this.processLine(line);
      }
      newlineIndex = this.rxBuffer.indexOf('\n');
    }
  };

  private processLine(line: string): void {
    this.emit('rx_raw', line);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(line);
    } catch (err) {
      this.status.malformedCount += 1;
      this.emit('malformed', {
        raw: line,
        reason: `Invalid JSON: ${err instanceof Error ? err.message : 'Parse error'}`,
      });
      this.emit('status', this.getStatus());
      return;
    }

    const validation = IncomingSerialMessageSchema.safeParse(parsedJson);
    if (!validation.success) {
      this.status.malformedCount += 1;
      this.emit('malformed', {
        raw: line,
        reason: `Protocol validation failed: ${validation.error.issues
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
          .join('; ')}`,
      });
      this.emit('status', this.getStatus());
      return;
    }

    const msg: IncomingSerialMessage = validation.data;
    this.status.messagesReceived += 1;
    this.status.lastMessageAt = new Date().toISOString();

    if (msg.type === 'ack') {
      this.resolveAck(msg);
    }

    this.emit('message', msg, line);
    this.emit('status', this.getStatus());
  }

  private resolveAck(ack: z.infer<typeof AckMessageSchema>): void {
    const pending = this.pendingCommands.get(ack.id);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pendingCommands.delete(ack.id);

    const result: AckResult = {
      id: ack.id,
      cmd: pending.cmd,
      ok: ack.ok,
      timedOut: false,
      message: ack.message ?? (ack.ok ? 'Command acknowledged' : 'Command failed on controller'),
      data: ack.data,
      latencyMs: Date.now() - pending.sentAt,
    };

    this.emit('ack', result);
    pending.resolve(result);
  }

  private onTransportError = (err: Error): void => {
    this.status.lastError = err.message;
    this.emit('error_event', err.message);
    this.emit('status', this.getStatus());
  };

  private onTransportClose(portPath: string): void {
    if (this.transport) {
      this.detachTransport(this.transport);
      this.transport = null;
    }

    const wasConnected = this.status.connected;
    this.status.connected = false;
    this.status.connecting = false;
    this.rxBuffer = '';
    this.rejectAllPending('Serial connection closed unexpectedly');

    if (!this.intentionalDisconnect && wasConnected) {
      this.status.lastError = `Port ${portPath} disconnected unexpectedly`;
      this.emit('disconnected', { reason: 'unexpected', port: portPath });
      this.scheduleReconnect();
    }

    this.emit('status', this.getStatus());
  }

  private scheduleReconnect(): void {
    if (!this.status.autoReconnect || this.intentionalDisconnect || !this.lastTargetPort) {
      return;
    }
    this.clearReconnectTimer();
    const delayMs = Math.min(2000 * Math.pow(1.5, Math.min(this.status.reconnectAttempts, 4)), 10000);
    this.reconnectTimer = setTimeout(async () => {
      if (this.intentionalDisconnect || this.status.connected || !this.lastTargetPort) return;
      this.status.reconnectAttempts += 1;
      this.emit('reconnecting', {
        port: this.lastTargetPort,
        attempt: this.status.reconnectAttempts,
      });
      try {
        await this.connect(this.lastTargetPort, this.lastTargetBaud, this.status.autoReconnect);
      } catch {
        // Error handler already records status; try again if autoReconnect stays enabled
        this.scheduleReconnect();
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private rejectAllPending(reason: string): void {
    for (const [id, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({
        id,
        cmd: pending.cmd,
        ok: false,
        timedOut: false,
        message: reason,
        latencyMs: Date.now() - pending.sentAt,
      });
    }
    this.pendingCommands.clear();
  }
}
