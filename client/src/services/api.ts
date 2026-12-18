import type {
  AckResult,
  ActivityLogRecord,
  CommandCentreSnapshot,
  DeviceConfig,
  DiagnosticResultItem,
  EmergencyEventRecord,
  OperatingMode,
  OutgoingCommandName,
  SerialGatewayStatus,
  SerialPortInfoItem,
  SmsLogRecord,
  TelemetryState,
} from '../types/protocol';
import { cloudDemoStore } from './cloudFallback';

let cloudFallbackActive = false;

export function isCloudPreviewMode(): boolean {
  return cloudFallbackActive;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Non-JSON response (${res.status})`);
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getState: async () => {
    try {
      const snap = await request<CommandCentreSnapshot>('/api/state');
      cloudFallbackActive = false;
      return snap;
    } catch {
      cloudFallbackActive = true;
      return cloudDemoStore.getSnapshot();
    }
  },
  setMode: (mode: OperatingMode) =>
    cloudFallbackActive
      ? Promise.resolve(cloudDemoStore.setMode(mode))
      : request<CommandCentreSnapshot>('/api/mode', {
          method: 'POST',
          body: JSON.stringify({ mode }),
        }),
  listPorts: () =>
    cloudFallbackActive
      ? Promise.resolve({ ports: [] as SerialPortInfoItem[] })
      : request<{ ports: SerialPortInfoItem[] }>('/api/serial/ports'),
  connectSerial: (port: string, baudRate: number, autoReconnect = true) =>
    cloudFallbackActive
      ? Promise.reject(
          new Error(
            'USB Serial COM port access requires running the local Windows Node.js gateway (npm run dev).',
          ),
        )
      : request<{ status: SerialGatewayStatus }>('/api/serial/connect', {
          method: 'POST',
          body: JSON.stringify({ port, baudRate, autoReconnect }),
        }),
  disconnectSerial: () =>
    cloudFallbackActive
      ? Promise.resolve({ status: cloudDemoStore.getSnapshot().serial })
      : request<{ status: SerialGatewayStatus }>('/api/serial/disconnect', {
          method: 'POST',
        }),
  reconnectSerial: () =>
    cloudFallbackActive
      ? Promise.reject(
          new Error('USB Serial reconnect requires the local Windows Node.js gateway.'),
        )
      : request<{ status: SerialGatewayStatus }>('/api/serial/reconnect', {
          method: 'POST',
        }),
  sendCommand: (cmd: OutgoingCommandName, params?: Record<string, unknown>) =>
    cloudFallbackActive
      ? Promise.resolve({ result: cloudDemoStore.sendCommand(cmd) })
      : request<{ result: AckResult }>('/api/serial/command', {
          method: 'POST',
          body: JSON.stringify({ cmd, params }),
        }),
  updateSimulation: (payload: Record<string, unknown>) =>
    cloudFallbackActive
      ? Promise.resolve({ state: cloudDemoStore.updateSimulation(payload) })
      : request<{ state: TelemetryState }>('/api/simulation/update', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
  triggerSimEmergency: () =>
    cloudFallbackActive
      ? Promise.resolve({ event: cloudDemoStore.triggerEmergency() })
      : request<{ event: EmergencyEventRecord }>('/api/simulation/emergency', {
          method: 'POST',
        }),
  clearSimEmergency: () =>
    cloudFallbackActive
      ? (cloudDemoStore.clearEmergency(), Promise.resolve({ ok: true }))
      : request<{ ok: boolean }>('/api/simulation/emergency/clear', {
          method: 'POST',
        }),
  resetSimulation: () =>
    cloudFallbackActive
      ? Promise.resolve({ state: cloudDemoStore.resetSimulation() })
      : request<{ state: TelemetryState }>('/api/simulation/reset', {
          method: 'POST',
        }),
  updateConfig: (partial: Partial<DeviceConfig>) =>
    cloudFallbackActive
      ? Promise.resolve({ config: cloudDemoStore.updateConfig(partial) })
      : request<{ config: DeviceConfig }>('/api/config', {
          method: 'PUT',
          body: JSON.stringify(partial),
        }),
  verifyAdmin: (passcode: string) =>
    cloudFallbackActive
      ? passcode === '1234'
        ? Promise.resolve({ authorized: true })
        : Promise.reject(new Error('Invalid passcode'))
      : request<{ authorized: boolean }>('/api/admin/verify', {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        }),
  acknowledgeEmergency: (id: string) =>
    cloudFallbackActive
      ? (cloudDemoStore.clearEmergency(),
        Promise.resolve({ event: cloudDemoStore.getSnapshot().emergencies[0] }))
      : request<{ event: EmergencyEventRecord }>(`/api/emergencies/${id}/acknowledge`, {
          method: 'POST',
        }),
  getLogs: (params?: {
    mode?: string;
    category?: string;
    severity?: string;
    search?: string;
  }) => {
    if (cloudFallbackActive) {
      return Promise.resolve({ logs: cloudDemoStore.getLogs() });
    }
    const qs = new URLSearchParams();
    if (params?.mode) qs.set('mode', params.mode);
    if (params?.category) qs.set('category', params.category);
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.search) qs.set('search', params.search);
    return request<{ logs: ActivityLogRecord[] }>(`/api/logs?${qs.toString()}`);
  },
  getSmsLogs: () =>
    cloudFallbackActive
      ? Promise.resolve({ logs: [] as SmsLogRecord[] })
      : request<{ logs: SmsLogRecord[] }>('/api/sms-logs'),
  runDiagnostics: (component?: string) =>
    cloudFallbackActive
      ? Promise.resolve({ diagnostics: cloudDemoStore.runDiagnostics() })
      : request<{ diagnostics: DiagnosticResultItem[] }>('/api/diagnostics/run', {
          method: 'POST',
          body: JSON.stringify({ component }),
        }),
};
