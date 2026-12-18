import React from 'react';
import {
  Activity,
  Battery,
  BatteryCharging,
  CheckCircle2,
  Clock,
  Cpu,
  Droplets,
  MapPin,
  Radio,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DemoControlBar } from '../components/DemoControlBar';
import type {
  DeviceConfig,
  NavSectionId,
  OperatingMode,
  SerialGatewayStatus,
  TelemetryState,
} from '../types/protocol';

interface OverviewPageProps {
  mode: OperatingMode;
  telemetry: TelemetryState;
  serial: SerialGatewayStatus;
  config: DeviceConfig;
  onNavigate: (nav: NavSectionId) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  mode,
  telemetry,
  serial,
  config,
  onNavigate,
}) => {
  const activeSensorsCount = Object.values(config.enabledSensors).filter(Boolean).length;

  const formatTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleTimeString() : 'No signal yet';

  const obstacleBadge = {
    safe: { label: 'Safe', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    caution: { label: 'Caution', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    warning: { label: 'Warning', cls: 'bg-red-50 text-red-700 border-red-200' },
    unavailable: { label: 'Unavailable', cls: 'bg-gray-100 text-gray-600 border-gray-200' },
  }[telemetry.obstacleStatus];

  const chartData = telemetry.history.slice(-24).map((p) => ({
    time: new Date(p.timestamp).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }),
    us1: p.us1,
    us2: p.us2,
  }));

  return (
    <div className="space-y-6">
      {mode === 'demo' && <DemoControlBar demo={telemetry} compact />}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="apple-card p-4">
          <div className="flex items-center justify-between text-[#6E6E73] text-[12px] font-medium">
            <span>Device Status</span>
            <Cpu className="w-4 h-4" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                telemetry.connected ? 'bg-emerald-500' : 'bg-gray-400'
              }`}
            />
            <span className="text-[16px] font-semibold capitalize">
              {telemetry.controllerStatus}
            </span>
          </div>
          <div className="text-[11.5px] text-[#6E6E73] mt-1 truncate">
            {mode === 'demo'
              ? 'Virtual Nano Simulator'
              : serial.connected
                ? `Port ${serial.port} (${serial.baudRate})`
                : 'No COM port connected'}
          </div>
        </div>

        <div className="apple-card p-4">
          <div className="flex items-center justify-between text-[#6E6E73] text-[12px] font-medium">
            <span>Active Sensors</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="mt-2 text-[22px] font-semibold tabular-nums">
            {activeSensorsCount} <span className="text-[13px] font-normal text-[#6E6E73]">/ 8 enabled</span>
          </div>
          <div className="text-[11.5px] text-[#6E6E73] mt-1">
            {config.monitoringActive ? 'Monitoring active' : 'Monitoring paused'}
          </div>
        </div>

        <div className="apple-card p-4">
          <div className="flex items-center justify-between text-[#6E6E73] text-[12px] font-medium">
            <span>GPS Module</span>
            <MapPin className="w-4 h-4" />
          </div>
          <div className="mt-2 text-[16px] font-semibold capitalize">{telemetry.gps.status}</div>
          <div className="text-[11.5px] text-[#6E6E73] mt-1 tabular-nums">
            {telemetry.gps.valid && telemetry.gps.lat !== null
              ? `${telemetry.gps.lat.toFixed(4)}, ${telemetry.gps.lng?.toFixed(4)}`
              : 'Coordinates unavailable'}
          </div>
        </div>

        <div className="apple-card p-4">
          <div className="flex items-center justify-between text-[#6E6E73] text-[12px] font-medium">
            <span>GSM Network</span>
            <Radio className="w-4 h-4" />
          </div>
          <div className="mt-2 text-[16px] font-semibold">
            {telemetry.gsm.connected
              ? telemetry.gsm.registered
                ? 'Registered'
                : 'Connected'
              : 'Disconnected'}
          </div>
          <div className="text-[11.5px] text-[#6E6E73] mt-1">
            {telemetry.gsm.signal !== null
              ? `Signal CSQ ${telemetry.gsm.signal}/31`
              : 'Signal not measured'}
          </div>
        </div>

        <div className="apple-card p-4 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-[#6E6E73] text-[12px] font-medium">
            <span>Last Communication</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="mt-2 text-[15px] font-semibold tabular-nums">
            {formatTime(telemetry.lastMessageAt)}
          </div>
          <div className="text-[11.5px] mt-1">
            {telemetry.isStale ? (
              <span className="text-amber-600 font-medium">Stale data warning</span>
            ) : telemetry.connected ? (
              <span className="text-emerald-600 font-medium">Stream healthy</span>
            ) : (
              <span className="text-[#6E6E73]">Awaiting connection</span>
            )}
          </div>
        </div>
      </div>

      {/* Main 5 Domain Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Obstacle Detection Card (2 cols) */}
        <div className="apple-card p-5 lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
                <Waves className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold">Obstacle Detection</h2>
                <p className="text-[12.5px] text-[#6E6E73]">
                  Dual HC-SR04 Ultrasonic Sensors &middot; Safe &gt; {config.safeDistanceCm}cm, Warning &lt; {config.cautionDistanceCm}cm
                </p>
              </div>
            </div>
            <span className={`px-3 py-1 rounded-full text-[12px] font-semibold border ${obstacleBadge.cls}`}>
              {obstacleBadge.label}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[
              { label: 'Ultrasonic Sensor 1 (Front)', value: telemetry.us1DistanceCm },
              { label: 'Ultrasonic Sensor 2 (Lower)', value: telemetry.us2DistanceCm },
            ].map((s) => {
              const pct = s.value !== null ? Math.min(100, Math.round((s.value / 250) * 100)) : 0;
              const barColor =
                s.value === null
                  ? 'bg-gray-300'
                  : s.value < config.cautionDistanceCm
                    ? 'bg-red-500'
                    : s.value <= config.safeDistanceCm
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
              return (
                <div key={s.label} className="apple-subcard p-4 space-y-2">
                  <div className="text-[12.5px] text-[#6E6E73] font-medium">{s.label}</div>
                  <div className="text-[28px] font-semibold tracking-tight tabular-nums">
                    {s.value !== null ? `${s.value} cm` : 'Unavailable'}
                  </div>
                  <div className="h-2 rounded-full bg-black/[0.06] overflow-hidden">
                    <div className={`h-full transition-all duration-300 ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="h-[190px] w-full pt-1">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="us1Grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0071E3" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#0071E3" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#6E6E73' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6E6E73' }} unit="cm" />
                  <Tooltip />
                  <Area type="monotone" dataKey="us1" name="Sensor 1 (cm)" stroke="#0071E3" fill="url(#us1Grad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="us2" name="Sensor 2 (cm)" stroke="#34C759" fill="transparent" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[13px] text-[#6E6E73] bg-[#F5F5F7] rounded-xl">
                Waiting for ultrasonic distance samples...
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Water + Emergency + Battery */}
        <div className="space-y-5">
          {/* Water Detection */}
          <div className="apple-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold">Water Detection</h3>
                  <p className="text-[12px] text-[#6E6E73]">Rain / Puddle Sensor</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[12px] font-semibold ${
                  telemetry.rainWet === null
                    ? 'bg-gray-100 text-gray-600'
                    : telemetry.rainWet
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {telemetry.rainWet === null ? 'Unavailable' : telemetry.rainWet ? 'WET' : 'DRY'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
              <div className="apple-subcard p-3">
                <div className="text-[#6E6E73]">Analog Reading</div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  {telemetry.rainAnalog !== null ? telemetry.rainAnalog : '--'}
                </div>
              </div>
              <div className="apple-subcard p-3">
                <div className="text-[#6E6E73]">Threshold</div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  &le; {config.rainAnalogThreshold}
                </div>
              </div>
            </div>
          </div>

          {/* Emergency Card */}
          <div className="apple-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    telemetry.emergencyActive
                      ? 'bg-red-100 text-red-600'
                      : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  {telemetry.emergencyActive ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold">Emergency Status</h3>
                  <p className="text-[12px] text-[#6E6E73]">
                    {telemetry.emergencyActive ? 'Active SOS Workflow' : 'Normal Standby'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('emergency-centre')}
                className="text-[12.5px] font-medium text-[#0071E3] hover:underline"
              >
                Open Centre
              </button>
            </div>
            <div className="text-[12.5px] text-[#6E6E73]">
              Current stage: <span className="font-medium text-[#1D1D1F]">{telemetry.emergencyStage}</span>
            </div>
          </div>

          {/* Battery Card */}
          <div className="apple-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  {telemetry.battery.charging ? (
                    <BatteryCharging className="w-5 h-5" />
                  ) : (
                    <Battery className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold">Battery & Power</h3>
                  <p className="text-[12px] text-[#6E6E73]">
                    {telemetry.battery.measurementAvailable
                      ? 'Voltage Divider Active'
                      : 'No voltage measurement source'}
                  </p>
                </div>
              </div>
              {telemetry.battery.lowWarning && (
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[11px] font-semibold">
                  LOW
                </span>
              )}
            </div>
            {telemetry.battery.measurementAvailable ? (
              <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
                <div className="apple-subcard p-3">
                  <div className="text-[#6E6E73]">Charge Level</div>
                  <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                    {telemetry.battery.percent !== null ? `${telemetry.battery.percent}%` : '--'}
                  </div>
                </div>
                <div className="apple-subcard p-3">
                  <div className="text-[#6E6E73]">Voltage</div>
                  <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                    {telemetry.battery.voltage !== null ? `${telemetry.battery.voltage} V` : '--'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="apple-subcard p-3 text-[12.5px] text-[#6E6E73]">
                Battery percentage and voltage are hidden because no valid measurement has been reported by the controller.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom GPS & GSM Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold">GPS (NEO-6M)</h3>
            <button
              onClick={() => onNavigate('gps-tracking')}
              className="text-[12.5px] font-medium text-[#0071E3] hover:underline"
            >
              View Live Map
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12.5px]">
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Status</div>
              <div className="font-semibold capitalize mt-0.5">{telemetry.gps.status}</div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Latitude</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {telemetry.gps.valid && telemetry.gps.lat !== null
                  ? telemetry.gps.lat.toFixed(5)
                  : 'Unavailable'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Longitude</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {telemetry.gps.valid && telemetry.gps.lng !== null
                  ? telemetry.gps.lng.toFixed(5)
                  : 'Unavailable'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Satellites</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {telemetry.gps.satellites !== null ? telemetry.gps.satellites : '--'}
              </div>
            </div>
          </div>
        </div>

        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold">GSM (SIM800L)</h3>
            <button
              onClick={() => onNavigate('communication-centre')}
              className="text-[12.5px] font-medium text-[#0071E3] hover:underline"
            >
              AT Diagnostics
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12.5px]">
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Module</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gsm.connected ? 'Online' : 'Offline'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Network</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gsm.registered ? 'Registered' : 'Not Registered'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Signal</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {telemetry.gsm.rssiDbm !== null ? `${telemetry.gsm.rssiDbm} dBm` : 'N/A'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">SMS Status</div>
              <div className="font-semibold truncate mt-0.5">
                {telemetry.gsm.lastSmsStatus ?? 'Idle'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
