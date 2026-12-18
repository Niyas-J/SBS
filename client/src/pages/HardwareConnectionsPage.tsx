import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  Cpu,
  PlugZap,
  RefreshCw,
  Send,
  Terminal,
  Unplug,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  AckResult,
  DeviceConfig,
  GatewayType,
  OutgoingCommandName,
  PinMappingConfig,
  SerialConsoleEntry,
  SerialGatewayStatus,
  SerialPortInfoItem,
  TelemetryState,
} from '../types/protocol';

interface HardwareConnectionsPageProps {
  serial: SerialGatewayStatus;
  telemetry: TelemetryState;
  config: DeviceConfig;
  consoleEntries: SerialConsoleEntry[];
}

interface HardwareNodeMeta {
  id: string;
  name: string;
  ioType: string;
  description: string;
  pins: string;
  status: string;
  latestData: string;
  lastComm: string | null;
  diagnostic: string;
}

export const HardwareConnectionsPage: React.FC<HardwareConnectionsPageProps> = ({
  serial,
  telemetry,
  config,
  consoleEntries,
}) => {
  const [ports, setPorts] = useState<SerialPortInfoItem[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [baudRate, setBaudRate] = useState<number>(config.baudRate || 115200);
  const [loadingPorts, setLoadingPorts] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('nano');
  const [selectedCmd, setSelectedCmd] = useState<OutgoingCommandName>('PING');
  const [cmdResult, setCmdResult] = useState<AckResult | null>(null);
  const [pins, setPins] = useState<PinMappingConfig>(config.pinMapping);

  const refreshPorts = async () => {
    setLoadingPorts(true);
    try {
      const res = await api.listPorts();
      setPorts(res.ports);
      if (selectedPort && !res.ports.some((p) => p.path === selectedPort)) {
        setSelectedPort('');
      }
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to list COM ports',
      });
    } finally {
      setLoadingPorts(false);
    }
  };

  useEffect(() => {
    void refreshPorts();
  }, []);

  useEffect(() => {
    setPins(config.pinMapping);
  }, [config.pinMapping]);

  const handleConnect = async () => {
    if (!selectedPort) {
      setActionMsg({ type: 'err', text: 'Select a Windows COM port explicitly before connecting.' });
      return;
    }
    setBusyAction(true);
    setActionMsg(null);
    try {
      await api.connectSerial(selectedPort, baudRate, true);
      setActionMsg({ type: 'ok', text: `Connected to ${selectedPort} @ ${baudRate} baud` });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDisconnect = async () => {
    setBusyAction(true);
    setActionMsg(null);
    try {
      await api.disconnectSerial();
      setActionMsg({ type: 'ok', text: 'Disconnected cleanly from USB Serial port.' });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Disconnect failed',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendCommand = async (cmdOverride?: OutgoingCommandName) => {
    const cmd = cmdOverride ?? selectedCmd;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const params =
        cmd === 'SET_THRESHOLD'
          ? {
              safeCm: config.safeDistanceCm,
              cautionCm: config.cautionDistanceCm,
              rainThreshold: config.rainAnalogThreshold,
            }
          : cmd === 'BUZZER_TEST'
            ? { frequencyHz: config.buzzerFrequencyHz, durationMs: 600 }
            : undefined;
      const { result } = await api.sendCommand(cmd, params);
      setCmdResult(result);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Command failed',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const savePinMapping = async () => {
    setBusyAction(true);
    try {
      await api.updateConfig({ pinMapping: pins });
      setActionMsg({ type: 'ok', text: 'Pin mapping configuration saved to SQLite.' });
    } finally {
      setBusyAction(false);
    }
  };

  const nodes: HardwareNodeMeta[] = [
    {
      id: 'nano',
      name: 'Arduino Nano (ATmega328P)',
      ioType: 'USB CDC / UART Controller (115200 baud)',
      description: 'Central embedded microcontroller running non-blocking sensor polling & JSON Lines serial protocol.',
      pins: 'USB Mini-B / D0 (RX) & D1 (TX) reserved strictly for USB Serial',
      status: telemetry.connected ? 'Online' : 'Offline',
      latestData: telemetry.deviceId ? `${telemetry.deviceId} (${telemetry.firmwareVersion ?? 'fw'})` : 'Awaiting handshake',
      lastComm: telemetry.lastMessageAt,
      diagnostic: serial.connected ? `Messages RX: ${serial.messagesReceived}, Malformed: ${serial.malformedCount}` : 'Connect USB port to inspect',
    },
    {
      id: 'us1',
      name: 'Ultrasonic Sensor 1 (HC-SR04)',
      ioType: 'Digital Trigger (Out) / Echo (In)',
      description: 'Forward obstacle ranging sensor detecting chest/head-level obstacles.',
      pins: `TRIG: ${pins.us1Trig}, ECHO: ${pins.us1Echo}`,
      status: telemetry.us1DistanceCm !== null ? 'Reporting' : 'No Data',
      latestData: telemetry.us1DistanceCm !== null ? `${telemetry.us1DistanceCm} cm` : 'Unavailable',
      lastComm: telemetry.sensorTimestamps.us1,
      diagnostic: config.enabledSensors.ultrasonic1 ? 'Enabled in telemetry loop' : 'Disabled',
    },
    {
      id: 'us2',
      name: 'Ultrasonic Sensor 2 (HC-SR04)',
      ioType: 'Digital Trigger (Out) / Echo (In)',
      description: 'Lower path & curb detection ultrasonic sensor.',
      pins: `TRIG: ${pins.us2Trig}, ECHO: ${pins.us2Echo}`,
      status: telemetry.us2DistanceCm !== null ? 'Reporting' : 'No Data',
      latestData: telemetry.us2DistanceCm !== null ? `${telemetry.us2DistanceCm} cm` : 'Unavailable',
      lastComm: telemetry.sensorTimestamps.us2,
      diagnostic: config.enabledSensors.ultrasonic2 ? 'Enabled in telemetry loop' : 'Disabled',
    },
    {
      id: 'rain',
      name: 'Rain / Water Sensor',
      ioType: 'Analog ADC Input + Optional Digital Threshold',
      description: 'Detects wet surfaces, rain, or shallow puddles on the stick tip.',
      pins: `AO: ${pins.rainAnalog}, DO: ${pins.rainDigital}`,
      status: telemetry.rainAnalog !== null ? 'Reporting' : 'No Data',
      latestData:
        telemetry.rainAnalog !== null
          ? `${telemetry.rainWet ? 'WET' : 'DRY'} (ADC ${telemetry.rainAnalog})`
          : 'Unavailable',
      lastComm: telemetry.sensorTimestamps.rain,
      diagnostic: `Threshold <= ${config.rainAnalogThreshold}`,
    },
    {
      id: 'buzzer',
      name: 'Piezo Buzzer',
      ioType: 'Digital PWM / Tone Output',
      description: 'Hardware acoustic alert transducer for obstacle, water, and SOS tones.',
      pins: `Signal: ${pins.buzzer}`,
      status: config.enabledSensors.buzzer ? (telemetry.buzzerActive ? 'Active' : 'Standby') : 'Disabled',
      latestData: telemetry.buzzerActive ? `Sounding (${config.buzzerFrequencyHz} Hz)` : 'Silent',
      lastComm: telemetry.sensorTimestamps.buzzer,
      diagnostic: 'Non-blocking millis() tone scheduler',
    },
    {
      id: 'emergency',
      name: 'Emergency Push Button',
      ioType: 'Digital Input (INPUT_PULLUP)',
      description: 'Physical tactile SOS switch triggering GPS capture and GSM alert.',
      pins: `Input: ${pins.emergencyButton}`,
      status: telemetry.emergencyActive ? 'TRIGGERED' : 'Ready',
      latestData: telemetry.emergencyStage,
      lastComm: telemetry.sensorTimestamps.emergency,
      diagnostic: 'Debounced active-low interrupt/poll',
    },
    {
      id: 'gps',
      name: 'NEO-6M GPS Module',
      ioType: 'SoftwareSerial UART (9600 baud)',
      description: 'Satellite positioning module parsed continuously via TinyGPS++ without blocking obstacle detection.',
      pins: `RX: ${pins.gpsRx} | TX: ${pins.gpsTx}`,
      status: telemetry.gps.status,
      latestData:
        telemetry.gps.valid && telemetry.gps.lat !== null
          ? `${telemetry.gps.lat.toFixed(5)}, ${telemetry.gps.lng?.toFixed(5)}`
          : 'Fix unavailable',
      lastComm: telemetry.gps.lastUpdateAt,
      diagnostic: `Satellites: ${telemetry.gps.satellites ?? '--'}, HDOP: ${telemetry.gps.hdop ?? '--'}`,
    },
    {
      id: 'gsm',
      name: 'SIM800L GSM Module',
      ioType: 'SoftwareSerial UART (9600 baud)',
      description: 'Cellular modem for emergency SMS dispatch over AT commands.',
      pins: `RX: ${pins.gsmRx} | TX: ${pins.gsmTx}`,
      status: telemetry.gsm.connected ? 'Connected' : 'Disconnected',
      latestData:
        telemetry.gsm.signal !== null ? `CSQ ${telemetry.gsm.signal} (${telemetry.gsm.rssiDbm} dBm)` : 'No signal',
      lastComm: telemetry.gsm.lastUpdateAt,
      diagnostic: telemetry.gsm.lastSmsStatus ?? 'Awaiting AT+CREG?',
    },
    {
      id: 'battery',
      name: 'Battery & Power Supply',
      ioType: 'Analog Voltage Divider Input',
      description: 'Li-Ion pack & buck regulator supply rail monitor.',
      pins: `Sense: ${pins.batterySense}`,
      status: telemetry.battery.measurementAvailable ? 'Measured' : 'Not Measured',
      latestData:
        telemetry.battery.measurementAvailable
          ? `${telemetry.battery.voltage ?? '--'}V (${telemetry.battery.percent ?? '--'}%)`
          : 'Unavailable',
      lastComm: telemetry.sensorTimestamps.battery,
      diagnostic: telemetry.battery.lowWarning ? 'Low battery threshold reached' : 'Normal rail status',
    },
  ];

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];

  return (
    <div className="space-y-6">
      {/* USB Serial Gateway Control Panel */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
              <Cable className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold">Windows USB Serial Gateway</h2>
              <p className="text-[12.5px] text-[#6E6E73]">
                Arduino Nano &rarr; USB Cable &rarr; Windows COM Port &rarr; Node.js SerialPort &rarr; Socket.IO
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border ${
              serial.connected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : serial.connecting
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-[#F5F5F7] text-[#6E6E73] border-black/10'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                serial.connected
                  ? 'bg-emerald-500'
                  : serial.connecting
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-gray-400'
              }`}
            />
            {serial.connected
              ? `Connected (${serial.port} @ ${serial.baudRate})`
              : serial.connecting
                ? 'Connecting...'
                : 'Disconnected'}
          </div>
        </div>

        {actionMsg && (
          <div
            className={`px-4 py-2.5 rounded-xl text-[13px] border ${
              actionMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {actionMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-5">
            <label className="block text-[12px] font-medium text-[#6E6E73] mb-1">
              Windows COM Port (Manual Selection Required)
            </label>
            <div className="flex gap-2">
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                disabled={serial.connected}
                className="flex-1 px-3 py-2.5 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13.5px] font-medium disabled:opacity-60"
              >
                <option value="">-- Select COM Port --</option>
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.path} — {p.friendlyName || p.manufacturer || 'Serial Device'}
                  </option>
                ))}
              </select>
              <button
                onClick={() => void refreshPorts()}
                disabled={loadingPorts}
                title="Refresh COM ports"
                className="px-3 py-2.5 rounded-xl bg-[#F5F5F7] border border-black/10 hover:bg-black/[0.06]"
              >
                <RefreshCw className={`w-4 h-4 ${loadingPorts ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[12px] font-medium text-[#6E6E73] mb-1">Baud Rate</label>
            <select
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              disabled={serial.connected}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13.5px] font-medium disabled:opacity-60"
            >
              <option value={115200}>115200 (Default)</option>
              <option value={57600}>57600</option>
              <option value={38400}>38400</option>
              <option value={19200}>19200</option>
              <option value={9600}>9600</option>
            </select>
          </div>

          <div className="md:col-span-5 flex flex-wrap gap-2">
            <button
              onClick={() => void handleConnect()}
              disabled={serial.connected || busyAction || !selectedPort}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4] disabled:opacity-45"
            >
              <PlugZap className="w-4 h-4" />
              Connect
            </button>
            <button
              onClick={() => void handleDisconnect()}
              disabled={!serial.connected || busyAction}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 text-white text-[13px] font-semibold hover:bg-red-700 disabled:opacity-45"
            >
              <Unplug className="w-4 h-4" />
              Disconnect
            </button>
          </div>
        </div>

        {/* Port Metadata & Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12.5px]">
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Detected Ports</div>
            <div className="font-semibold mt-0.5">{ports.length} Windows COM port(s)</div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Latest Message</div>
            <div className="font-semibold tabular-nums mt-0.5">
              {serial.lastMessageAt ? new Date(serial.lastMessageAt).toLocaleTimeString() : 'None yet'}
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Valid / Malformed RX</div>
            <div className="font-semibold tabular-nums mt-0.5">
              {serial.messagesReceived} / <span className="text-amber-700">{serial.malformedCount}</span>
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Gateway Adapter</div>
            <select
              value={config.gatewayType}
              onChange={(e) => void api.updateConfig({ gatewayType: e.target.value as GatewayType })}
              className="mt-0.5 w-full bg-transparent font-semibold outline-none"
            >
              <option value="usb_serial">USB Serial (Active)</option>
              <option value="wifi_esp">ESP8266/ESP32 Wi-Fi (Stub)</option>
              <option value="bluetooth">Bluetooth HC-05 (COM)</option>
            </select>
          </div>
        </div>

        {ports.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-black/[0.06]">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F5F5F7] text-[#6E6E73]">
                <tr>
                  <th className="px-3 py-2 font-medium">Port</th>
                  <th className="px-3 py-2 font-medium">Manufacturer / Friendly Name</th>
                  <th className="px-3 py-2 font-medium">VID / PID</th>
                  <th className="px-3 py-2 font-medium">Serial / PnP ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {ports.map((p) => (
                  <tr
                    key={p.path}
                    onClick={() => !serial.connected && setSelectedPort(p.path)}
                    className={`cursor-pointer hover:bg-black/[0.02] ${
                      selectedPort === p.path ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-semibold">{p.path}</td>
                    <td className="px-3 py-2">{p.friendlyName || p.manufacturer || 'Unknown'}</td>
                    <td className="px-3 py-2 font-mono text-[11.5px]">
                      {p.vendorId ? `${p.vendorId}:${p.productId ?? ''}` : '--'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11.5px] truncate max-w-[260px]">
                      {p.serialNumber || p.pnpId || '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Incoming & Outgoing Serial Consoles */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold flex items-center gap-2">
              <Send className="w-4 h-4 text-[#0071E3]" /> Outgoing Command Console
            </h3>
            <span className="text-[12px] text-[#6E6E73]">JSON Lines + Unique ID + ACK</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['PING', 'GET_STATUS', 'REQUEST_GPS', 'BUZZER_TEST', 'SET_THRESHOLD'] as OutgoingCommandName[]).map(
              (cmd) => (
                <button
                  key={cmd}
                  onClick={() => void handleSendCommand(cmd)}
                  disabled={busyAction}
                  className="px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-[#0071E3] hover:text-white text-[12px] font-semibold transition-colors"
                >
                  {cmd}
                </button>
              ),
            )}
          </div>

          <div className="flex gap-2">
            <select
              value={selectedCmd}
              onChange={(e) => setSelectedCmd(e.target.value as OutgoingCommandName)}
              className="flex-1 px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-medium"
            >
              <option value="PING">PING</option>
              <option value="GET_STATUS">GET_STATUS</option>
              <option value="REQUEST_GPS">REQUEST_GPS</option>
              <option value="BUZZER_TEST">BUZZER_TEST</option>
              <option value="SET_THRESHOLD">SET_THRESHOLD</option>
              <option value="EMERGENCY_TEST">EMERGENCY_TEST (Simulated Flag)</option>
            </select>
            <button
              onClick={() => void handleSendCommand()}
              disabled={busyAction}
              className="px-4 py-2 rounded-xl bg-[#1D1D1F] text-white text-[13px] font-semibold hover:bg-black"
            >
              Send
            </button>
          </div>

          {cmdResult && (
            <div
              className={`p-3 rounded-xl text-[12.5px] border ${
                cmdResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="font-semibold">
                {cmdResult.cmd} ({cmdResult.id}) — {cmdResult.ok ? 'ACK OK' : cmdResult.timedOut ? 'TIMEOUT' : 'FAILED'} ({cmdResult.latencyMs}ms)
              </div>
              <div className="mt-0.5">{cmdResult.message}</div>
            </div>
          )}
        </div>

        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#1D1D1F]" /> Live Serial Stream Console
            </h3>
            <span className="text-[12px] text-[#6E6E73]">Latest {consoleEntries.length} lines</span>
          </div>
          <div className="h-[220px] overflow-y-auto rounded-xl bg-[#1D1D1F] text-gray-100 p-3 font-mono text-[11.5px] space-y-1.5">
            {consoleEntries.length === 0 ? (
              <div className="text-gray-400">No serial traffic captured yet.</div>
            ) : (
              consoleEntries.slice(0, 60).map((entry) => (
                <div key={entry.id} className="leading-relaxed break-all">
                  <span className="text-gray-400">[{new Date(entry.timestamp).toLocaleTimeString()}]</span>{' '}
                  <span
                    className={
                      entry.direction === 'out'
                        ? 'text-sky-400'
                        : entry.direction === 'error'
                          ? 'text-red-400'
                          : entry.direction === 'system'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                    }
                  >
                    {entry.direction.toUpperCase()}
                  </span>{' '}
                  <span>{entry.raw}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Interactive Hardware Architecture Diagram + Component Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="apple-card p-5 lg:col-span-7 space-y-4">
          <div>
            <h3 className="text-[16px] font-semibold">Interactive Hardware Architecture</h3>
            <p className="text-[12.5px] text-[#6E6E73]">
              Click any hardware node to inspect live status, pin assignment, I/O type, and diagnostics.
            </p>
          </div>

          <div className="apple-subcard p-4 space-y-4">
            {/* Root Controller */}
            <button
              onClick={() => setSelectedNodeId('nano')}
              className={`w-full p-4 rounded-2xl border text-left transition-all flex items-center justify-between ${
                selectedNodeId === 'nano'
                  ? 'bg-[#0071E3] text-white border-[#0071E3] shadow-sm'
                  : 'bg-white border-black/10 hover:border-[#0071E3]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Cpu className="w-6 h-6 shrink-0" />
                <div>
                  <div className="font-semibold text-[14.5px]">Arduino Nano (ATmega328P)</div>
                  <div className={`text-[12px] ${selectedNodeId === 'nano' ? 'text-blue-100' : 'text-[#6E6E73]'}`}>
                    USB Serial Gateway &middot; D0/D1 reserved for USB
                  </div>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  selectedNodeId === 'nano'
                    ? 'bg-white/20 text-white'
                    : telemetry.connected
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-gray-100 text-gray-600'
                }`}
              >
                {telemetry.connected ? 'Online' : 'Offline'}
              </span>
            </button>

            {/* Peripheral Tree Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-3 border-l-2 border-[#0071E3]/30">
              {nodes
                .filter((n) => n.id !== 'nano')
                .map((node) => {
                  const active = selectedNodeId === node.id;
                  return (
                    <button
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-[#0071E3] text-white border-[#0071E3] shadow-xs'
                          : 'bg-white border-black/[0.08] hover:border-[#0071E3]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[13px] truncate">{node.name}</span>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            active ? 'text-blue-100' : 'text-[#6E6E73]'
                          }`}
                        >
                          {node.status}
                        </span>
                      </div>
                      <div
                        className={`text-[11.5px] mt-1 truncate ${
                          active ? 'text-blue-100' : 'text-[#6E6E73]'
                        }`}
                      >
                        {node.pins}
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Component Inspector */}
        <div className="apple-card p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-semibold">Component Inspector</h3>
            <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#0071E3] text-[12px] font-semibold">
              {selectedNode.status}
            </span>
          </div>

          <div className="space-y-3 text-[13px]">
            <div>
              <div className="text-[16px] font-semibold text-[#1D1D1F]">{selectedNode.name}</div>
              <p className="text-[#6E6E73] mt-1">{selectedNode.description}</p>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[11.5px] text-[#6E6E73]">Pin Configuration</div>
              <div className="font-mono font-semibold mt-0.5">{selectedNode.pins}</div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[11.5px] text-[#6E6E73]">Input / Output Type</div>
              <div className="font-medium mt-0.5">{selectedNode.ioType}</div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[11.5px] text-[#6E6E73]">Latest Received Data</div>
              <div className="font-semibold mt-0.5">{selectedNode.latestData}</div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[11.5px] text-[#6E6E73]">Last Successful Communication</div>
              <div className="font-medium mt-0.5">
                {selectedNode.lastComm ? new Date(selectedNode.lastComm).toLocaleString() : 'Not received yet'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[11.5px] text-[#6E6E73]">Diagnostic Information</div>
              <div className="font-medium mt-0.5">{selectedNode.diagnostic}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Editable Pin Mapping System with Legacy Wiring Conflict Warning */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-semibold">Editable Pin Mapping &amp; Wiring Verification</h3>
            <p className="text-[12.5px] text-[#6E6E73]">
              Reconciles conflicting pin assignments between legacy documentation and firmware. D0/D1 are locked for USB Serial.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5F5F7] border border-black/10 text-[12.5px] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={pins.wiringVerified}
              onChange={(e) => setPins({ ...pins, wiringVerified: e.target.checked })}
            />
            {pins.wiringVerified ? (
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Physical Wiring Verified
              </span>
            ) : (
              <span className="text-amber-700">Wiring Unverified</span>
            )}
          </label>
        </div>

        {!pins.wiringVerified && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[12.5px]">
            <AlertTriangle className="w-4.5 h-4.5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Physical Wiring Verification Required:</strong> {pins.notes}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {(
            [
              ['us1Trig', 'US1 Trigger'],
              ['us1Echo', 'US1 Echo'],
              ['us2Trig', 'US2 Trigger'],
              ['us2Echo', 'US2 Echo'],
              ['rainAnalog', 'Rain Analog'],
              ['rainDigital', 'Rain Digital'],
              ['buzzer', 'Piezo Buzzer'],
              ['emergencyButton', 'Emergency Button'],
              ['gpsRx', 'GPS SoftwareSerial RX'],
              ['gpsTx', 'GPS SoftwareSerial TX'],
              ['gsmRx', 'GSM SoftwareSerial RX'],
              ['gsmTx', 'GSM SoftwareSerial TX'],
              ['batterySense', 'Battery Voltage ADC'],
            ] as Array<[keyof PinMappingConfig, string]>
          ).map(([field, label]) => (
            <label key={field} className="apple-subcard p-3 block">
              <span className="text-[11.5px] text-[#6E6E73]">{label}</span>
              <input
                type="text"
                value={String(pins[field])}
                onChange={(e) => setPins({ ...pins, [field]: e.target.value })}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg bg-white border border-black/10 text-[12.5px] font-mono font-semibold"
              />
            </label>
          ))}
        </div>

        <button
          onClick={() => void savePinMapping()}
          disabled={busyAction}
          className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4]"
        >
          Save Pin Mapping
        </button>
      </div>
    </div>
  );
};
