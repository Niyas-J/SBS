import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as socketClient } from 'socket.io-client';
import { DatabaseService } from '../src/db/database.ts';
import {
  SerialManager,
  type SerialTransport,
  type SerialTransportProvider,
} from '../src/serial/SerialManager.ts';
import { CommandCentreService } from '../src/services/CommandCentreService.ts';
import { createApiRouter } from '../src/routes/api.ts';
import type { CommandCentreSnapshot, SerialPortInfoItem } from '../src/types/protocol.ts';

class VirtualArduinoTransport extends EventEmitter implements SerialTransport {
  isOpen = false;
  writtenLines: string[] = [];
  autoAck = true;

  open(callback: (err?: Error | null) => void): void {
    setTimeout(() => {
      this.isOpen = true;
      callback(null);
    }, 5);
  }

  close(callback: (err?: Error | null) => void): void {
    setTimeout(() => {
      this.isOpen = false;
      this.emit('close');
      callback(null);
    }, 5);
  }

  write(data: string | Buffer, callback?: (err?: Error | null) => void): boolean {
    const text = typeof data === 'string' ? data : data.toString('utf8');
    this.writtenLines.push(text);
    callback?.(null);

    if (this.autoAck) {
      try {
        const parsed = JSON.parse(text.trim()) as { id: string; cmd: string };
        setTimeout(() => {
          if (this.isOpen) {
            this.pushFromArduino(
              JSON.stringify({
                type: 'ack',
                id: parsed.id,
                ok: true,
                cmd: parsed.cmd,
                message: `Virtual Arduino ACK for ${parsed.cmd}`,
              }) + '\n',
            );
          }
        }, 10);
      } catch {
        // Ignore non-JSON writes in test
      }
    }
    return true;
  }

  pushFromArduino(chunk: string): void {
    this.emit('data', Buffer.from(chunk, 'utf8'));
  }

  simulateCableUnplug(): void {
    this.isOpen = false;
    this.emit('error', new Error('USB device unplugged'));
    this.emit('close');
  }
}

class VirtualSerialProvider implements SerialTransportProvider {
  lastTransport: VirtualArduinoTransport | null = null;
  ports: SerialPortInfoItem[] = [
    {
      path: 'COM3',
      manufacturer: 'wch.cn',
      friendlyName: 'USB-SERIAL CH340 (COM3)',
      vendorId: '1A86',
      productId: '7523',
    },
    {
      path: 'COM7',
      manufacturer: 'FTDI',
      friendlyName: 'USB Serial Port (COM7)',
      vendorId: '0403',
      productId: '6001',
    },
  ];

  async listPorts(): Promise<SerialPortInfoItem[]> {
    return this.ports;
  }

  createTransport(): SerialTransport {
    this.lastTransport = new VirtualArduinoTransport();
    return this.lastTransport;
  }
}

describe('Smart Blind Assistance USB Serial Gateway & Command Centre', () => {
  let tmpDir: string;
  let db: DatabaseService;
  let provider: VirtualSerialProvider;
  let serialManager: SerialManager;
  let service: CommandCentreService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sbs-test-'));
    db = new DatabaseService(path.join(tmpDir, 'test.db'));
    provider = new VirtualSerialProvider();
    serialManager = new SerialManager(provider);
    service = new CommandCentreService(db, serialManager, 'demo');
  });

  afterEach(async () => {
    service.shutdown();
    await serialManager.disconnect().catch(() => {});
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Starts backend API & Socket.IO cleanly', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter(service, db, '1234'));
    const server = http.createServer(app);
    const io = new SocketIOServer(server);
    io.on('connection', (s) => s.emit('snapshot', service.getSnapshot()));

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
    const body = (await res.json()) as { ok: boolean; mode: string };

    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.mode, 'demo');

    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('2. Discovers COM ports with metadata and does not auto-select any port', async () => {
    const ports = await service.listPorts();
    assert.equal(ports.length, 2);
    assert.equal(ports[0].path, 'COM3');
    assert.equal(ports[0].manufacturer, 'wch.cn');
    assert.equal(serialManager.getStatus().connected, false);
    assert.equal(serialManager.getStatus().port, null);
  });

  it('3. Connects safely and prevents duplicate connections to same or another COM port', async () => {
    const status = await service.connectSerial('COM3', 115200);
    assert.equal(status.connected, true);
    assert.equal(status.port, 'COM3');
    assert.equal(status.baudRate, 115200);

    await assert.rejects(() => service.connectSerial('COM3', 115200), /Already connected to COM3/);
    await assert.rejects(() => service.connectSerial('COM7', 115200), /currently open/);
  });

  it('4. Parses partial serial chunks and multiple JSON messages arriving in one chunk', async () => {
    service.setMode('live');
    await service.connectSerial('COM3', 115200);
    const transport = provider.lastTransport!;

    // Split a single JSON message across two chunks
    transport.pushFromArduino('{"type":"telemetry","us1":88,"us2":');
    assert.equal(service.getSnapshot().live.us1DistanceCm, null);
    transport.pushFromArduino('140,"rain":{"wet":false,"raw":910},"buzzer":false,"emergency":false}\n');

    assert.equal(service.getSnapshot().live.us1DistanceCm, 88);
    assert.equal(service.getSnapshot().live.us2DistanceCm, 140);
    assert.equal(service.getSnapshot().live.obstacleStatus, 'caution');

    // Multiple JSON messages in a single chunk
    transport.pushFromArduino(
      '{"type":"gps","status":"acquired","valid":true,"lat":28.6139,"lng":77.209,"satellites":9}\r\n' +
        '{"type":"gsm","connected":true,"registered":true,"signal":24}\n',
    );

    const live = service.getSnapshot().live;
    assert.equal(live.gps.valid, true);
    assert.equal(live.gps.lat, 28.6139);
    assert.equal(live.gsm.connected, true);
    assert.equal(live.gsm.signal, 24);
  });

  it('5. Rejects malformed JSON and invalid protocol payloads without crashing', async () => {
    service.setMode('live');
    await service.connectSerial('COM3', 115200);
    const transport = provider.lastTransport!;

    transport.pushFromArduino('{not valid json}\n');
    transport.pushFromArduino('{"type":"unknown_msg","foo":123}\n');
    transport.pushFromArduino('{"type":"gps","status":"acquired","valid":true,"lat":999}\n');

    const status = serialManager.getStatus();
    assert.equal(status.malformedCount, 3);
    assert.equal(status.messagesReceived, 0);
  });

  it('6. Broadcasts live serial telemetry over Socket.IO in real time', async () => {
    const app = express();
    const server = http.createServer(app);
    const io = new SocketIOServer(server);
    io.on('connection', (s) => s.emit('snapshot', service.getSnapshot()));
    service.on('snapshot', (snap) => io.emit('snapshot', snap));

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const client = socketClient(`http://127.0.0.1:${addr.port}`);

    await new Promise<void>((resolve) => client.on('connect', () => resolve()));

    service.setMode('live');
    await service.connectSerial('COM3', 115200);

    const receivedSnapshot = await new Promise<CommandCentreSnapshot>((resolve) => {
      client.on('snapshot', (snap: CommandCentreSnapshot) => {
        if (snap.live.us1DistanceCm === 34) {
          resolve(snap);
        }
      });
      provider.lastTransport!.pushFromArduino(
        '{"type":"telemetry","us1":34,"us2":120,"rain":{"wet":true,"raw":250},"buzzer":true,"emergency":false}\n',
      );
    });

    assert.equal(receivedSnapshot.mode, 'live');
    assert.equal(receivedSnapshot.live.us1DistanceCm, 34);
    assert.equal(receivedSnapshot.live.obstacleStatus, 'warning');
    assert.equal(receivedSnapshot.live.rainWet, true);

    client.disconnect();
    io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('7 & 8. Transmits commands with unique IDs and handles ACKs and timeouts', async () => {
    service.setMode('live');
    await service.connectSerial('COM3', 115200);
    const transport = provider.lastTransport!;

    const ack1 = await serialManager.sendCommand('PING', undefined, 500);
    const ack2 = await serialManager.sendCommand('SET_THRESHOLD', { safeCm: 110, cautionCm: 55 }, 500);

    assert.equal(ack1.ok, true);
    assert.equal(ack1.timedOut, false);
    assert.equal(ack2.ok, true);
    assert.notEqual(ack1.id, ack2.id);

    // Test timeout when controller stops ACKing
    transport.autoAck = false;
    const timeoutRes = await serialManager.sendCommand('REQUEST_GPS', undefined, 80);
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.timedOut, true);
  });

  it('9 & 10. Handles unexpected disconnection and supports clean reconnection', async () => {
    service.setMode('live');
    await service.connectSerial('COM3', 115200, false);
    assert.equal(serialManager.getStatus().connected, true);

    provider.lastTransport!.simulateCableUnplug();
    assert.equal(serialManager.getStatus().connected, false);
    assert.match(serialManager.getStatus().lastError ?? '', /disconnected unexpectedly/i);

    const reconnected = await service.reconnectSerial();
    assert.equal(reconnected.connected, true);
    assert.equal(reconnected.port, 'COM3');
  });

  it('11. Keeps Simulation Mode strictly isolated from Live Hardware readings', async () => {
    // Live mode starts offline with null sensor values
    service.setMode('live');
    assert.equal(service.getSnapshot().live.us1DistanceCm, null);

    // Update simulation values in demo mode — must not leak into live!
    service.setMode('demo');
    service.updateSimulation({ us1DistanceCm: 42, rainWet: true });
    const emergency = service.triggerSimulationEmergency();

    const snap = service.getSnapshot();
    assert.equal(snap.demo.us1DistanceCm, 42);
    assert.equal(snap.demo.rainWet, true);
    assert.equal(emergency.simulated, true);
    assert.match(emergency.smsStatus, /NO real SMS/i);
    assert.equal(snap.live.us1DistanceCm, null);
    assert.equal(snap.live.rainWet, null);
  });

  it('12. Persists telemetry samples, emergencies, and activity logs in SQLite', async () => {
    service.setMode('live');
    await service.connectSerial('COM3', 115200);
    provider.lastTransport!.pushFromArduino(
      '{"type":"telemetry","us1":29,"us2":110,"rain":{"wet":false,"raw":900},"buzzer":true,"emergency":false}\n',
    );
    provider.lastTransport!.pushFromArduino(
      '{"type":"emergency","stage":"sms_sent","active":true,"lat":28.6139,"lng":77.209,"gpsValid":true,"smsStatus":"Sent to 1 contact"}\n',
    );

    assert.ok(db.getTelemetryCount('live') >= 1);
    const emergencies = db.getEmergencyEvents(10);
    assert.ok(emergencies.length >= 1);
    assert.equal(emergencies[0].mode, 'live');
    assert.equal(emergencies[0].simulated, false);

    const logs = db.getActivityLogs({ mode: 'live' });
    assert.ok(logs.some((l) => l.category === 'emergency'));
    assert.ok(logs.some((l) => l.category === 'obstacle'));
  });
});
