import type { GatewayType, OutgoingCommandName } from '../types/protocol.js';
import type { AckResult, SerialManager } from '../serial/SerialManager.js';

export interface HardwareGatewayAdapter {
  readonly type: GatewayType;
  readonly label: string;
  readonly supported: boolean;
  connect(options: Record<string, unknown>): Promise<void>;
  disconnect(): Promise<void>;
  sendCommand(cmd: OutgoingCommandName, params?: Record<string, unknown>): Promise<AckResult>;
  getMetadata(): Record<string, unknown>;
}

export class UsbSerialGatewayAdapter implements HardwareGatewayAdapter {
  readonly type: GatewayType = 'usb_serial';
  readonly label = 'USB Serial Gateway (Windows COM Port -> Node.js SerialPort)';
  readonly supported = true;

  constructor(private readonly serialManager: SerialManager) {}

  async connect(options: Record<string, unknown>): Promise<void> {
    const port = String(options.port ?? '');
    const baudRate = Number(options.baudRate ?? 115200);
    const autoReconnect = options.autoReconnect !== false;
    await this.serialManager.connect(port, baudRate, autoReconnect);
  }

  async disconnect(): Promise<void> {
    await this.serialManager.disconnect();
  }

  async sendCommand(cmd: OutgoingCommandName, params?: Record<string, unknown>): Promise<AckResult> {
    return this.serialManager.sendCommand(cmd, params);
  }

  getMetadata(): Record<string, unknown> {
    return {
      type: this.type,
      label: this.label,
      supported: this.supported,
      status: this.serialManager.getStatus(),
    };
  }
}

export class EspWifiGatewayAdapter implements HardwareGatewayAdapter {
  readonly type: GatewayType = 'wifi_esp';
  readonly label = 'ESP8266 / ESP32 Wi-Fi Bridge (WebSocket JSON Lines)';
  readonly supported = false;

  async connect(): Promise<void> {
    throw new Error(
      'ESP8266/ESP32 Wi-Fi Gateway requires an external ESP bridge flashed with the WebSocket-to-Serial relay. Switch adapter to USB Serial for direct Arduino Nano connection.',
    );
  }

  async disconnect(): Promise<void> {
    // No-op when bridge is not active
  }

  async sendCommand(): Promise<AckResult> {
    throw new Error('ESP Wi-Fi bridge is not connected.');
  }

  getMetadata(): Record<string, unknown> {
    return {
      type: this.type,
      label: this.label,
      supported: this.supported,
      note: 'Optional future gateway: Arduino Nano TX/RX -> ESP8266/ESP32 -> WebSocket JSON Lines.',
    };
  }
}

export class BluetoothGatewayAdapter implements HardwareGatewayAdapter {
  readonly type: GatewayType = 'bluetooth';
  readonly label = 'Bluetooth SPP / HC-05 Gateway';
  readonly supported = false;

  async connect(): Promise<void> {
    throw new Error(
      'Bluetooth SPP on Windows binds as a virtual COM port. Pair HC-05/HC-06 in Windows Bluetooth Settings and connect via its outgoing COM port in USB Serial Gateway.',
    );
  }

  async disconnect(): Promise<void> {
    // No-op
  }

  async sendCommand(): Promise<AckResult> {
    throw new Error('Bluetooth adapter is not directly active; use mapped COM port.');
  }

  getMetadata(): Record<string, unknown> {
    return {
      type: this.type,
      label: this.label,
      supported: this.supported,
      note: 'Windows maps paired HC-05 Bluetooth modules to standard COM ports selectable in USB Serial.',
    };
  }
}
