import React, { useState } from 'react';
import {
  Bell,
  Battery,
  Droplets,
  MapPin,
  Radio,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type { DeviceConfig, TelemetryState } from '../types/protocol';

interface LiveMonitoringPageProps {
  telemetry: TelemetryState;
  config: DeviceConfig;
}

export const LiveMonitoringPage: React.FC<LiveMonitoringPageProps> = ({ telemetry, config }) => {
  const [safeCm, setSafeCm] = useState(config.safeDistanceCm);
  const [cautionCm, setCautionCm] = useState(config.cautionDistanceCm);
  const [rainThreshold, setRainThreshold] = useState(config.rainAnalogThreshold);
  const [saving, setSaving] = useState(false);

  const saveThresholds = async () => {
    setSaving(true);
    try {
      await api.updateConfig({
        safeDistanceCm: safeCm,
        cautionDistanceCm: cautionCm,
        rainAnalogThreshold: rainThreshold,
      });
      await api.sendCommand('SET_THRESHOLD', {
        safeCm,
        cautionCm,
        rainThreshold,
      }).catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  const chartData = telemetry.history.map((p) => ({
    time: new Date(p.timestamp).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }),
    us1: p.us1,
    us2: p.us2,
    rainRaw: p.rainRaw,
  }));

  const renderUltrasonicMeter = (title: string, dist: number | null, ts: string | null) => {
    const pct = dist !== null ? Math.min(100, Math.max(4, Math.round((dist / 250) * 100))) : 0;
    const zone =
      dist === null
        ? 'Unavailable'
        : dist < config.cautionDistanceCm
          ? 'Warning Zone'
          : dist <= config.safeDistanceCm
            ? 'Caution Zone'
            : 'Safe Zone';
    const zoneCls =
      dist === null
        ? 'text-gray-500 bg-gray-100'
        : dist < config.cautionDistanceCm
          ? 'text-red-700 bg-red-50'
          : dist <= config.safeDistanceCm
            ? 'text-amber-700 bg-amber-50'
            : 'text-emerald-700 bg-emerald-50';

    return (
      <div className="apple-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Waves className="w-5 h-5 text-[#0071E3]" />
            <h3 className="text-[15px] font-semibold">{title}</h3>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[12px] font-semibold ${zoneCls}`}>
            {zone}
          </span>
        </div>

        <div className="flex items-baseline justify-between">
          <div className="text-[36px] font-semibold tracking-tight tabular-nums">
            {dist !== null ? `${dist}` : '--'}
            <span className="text-[16px] text-[#6E6E73] font-normal ml-1">cm</span>
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            {ts ? `Updated ${new Date(ts).toLocaleTimeString()}` : 'No reading'}
          </div>
        </div>

        {/* Animated Zone Bar */}
        <div className="space-y-1.5">
          <div className="h-3 rounded-full bg-[#F5F5F7] overflow-hidden relative border border-black/[0.05]">
            <div
              className={`h-full transition-all duration-300 ${
                dist === null
                  ? 'bg-gray-300'
                  : dist < config.cautionDistanceCm
                    ? 'bg-red-500'
                    : dist <= config.safeDistanceCm
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[#6E6E73]">
            <span>0 cm (Danger &lt;{config.cautionDistanceCm})</span>
            <span>{config.safeDistanceCm} cm (Safe)</span>
            <span>250+ cm</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Ultrasonic Meters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {renderUltrasonicMeter(
          'Ultrasonic Sensor 1 (Forward Path)',
          telemetry.us1DistanceCm,
          telemetry.sensorTimestamps.us1,
        )}
        {renderUltrasonicMeter(
          'Ultrasonic Sensor 2 (Lower Curb / Drop)',
          telemetry.us2DistanceCm,
          telemetry.sensorTimestamps.us2,
        )}
      </div>

      {/* Live Sensor Matrix (Rain, Buzzer, Emergency, GPS, GSM, Battery) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <Droplets className="w-4 h-4 text-sky-600" /> Rain / Water Sensor
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                telemetry.rainWet === null
                  ? 'bg-gray-100 text-gray-600'
                  : telemetry.rainWet
                    ? 'bg-sky-100 text-sky-800'
                    : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {telemetry.rainWet === null ? 'N/A' : telemetry.rainWet ? 'WET DETECTED' : 'DRY'}
            </span>
          </div>
          <div className="text-[26px] font-semibold tabular-nums">
            {telemetry.rainAnalog !== null ? telemetry.rainAnalog : '--'}{' '}
            <span className="text-[13px] font-normal text-[#6E6E73]">/ 1023 ADC</span>
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            Triggers wet warning when ADC &le; {config.rainAnalogThreshold}
          </div>
        </div>

        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#0071E3]" /> Piezo Buzzer
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                telemetry.buzzerActive
                  ? 'bg-amber-100 text-amber-800 animate-pulse'
                  : 'bg-gray-100 text-gray-700'
              }`}
            >
              {telemetry.buzzerActive ? 'SOUNDING' : 'SILENT'}
            </span>
          </div>
          <div className="text-[20px] font-semibold tabular-nums">
            {config.buzzerFrequencyHz} Hz
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            {config.buzzerMuted ? 'Muted in dashboard config' : 'Active alert tone enabled'}
          </div>
        </div>

        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" /> Emergency Push Button
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                telemetry.emergencyActive
                  ? 'bg-red-600 text-white'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {telemetry.emergencyActive ? 'TRIGGERED' : 'STANDBY'}
            </span>
          </div>
          <div className="text-[15px] font-medium capitalize">
            Workflow: {telemetry.emergencyStage.replace(/_/g, ' ')}
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            Last check: {telemetry.sensorTimestamps.emergency ? new Date(telemetry.sensorTimestamps.emergency).toLocaleTimeString() : 'N/A'}
          </div>
        </div>

        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0071E3]" /> NEO-6M GPS
            </span>
            <span className="text-[12px] font-semibold capitalize text-[#0071E3]">
              {telemetry.gps.status}
            </span>
          </div>
          <div className="text-[14px] font-mono tabular-nums">
            {telemetry.gps.valid && telemetry.gps.lat !== null
              ? `${telemetry.gps.lat.toFixed(6)}, ${telemetry.gps.lng?.toFixed(6)}`
              : 'Location unavailable'}
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            Satellites: {telemetry.gps.satellites ?? '--'} &middot; HDOP: {telemetry.gps.hdop ?? '--'}
          </div>
        </div>

        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-600" /> SIM800L GSM
            </span>
            <span className="text-[12px] font-semibold">
              {telemetry.gsm.connected ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div className="text-[20px] font-semibold tabular-nums">
            {telemetry.gsm.rssiDbm !== null ? `${telemetry.gsm.rssiDbm} dBm` : 'Unavailable'}
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            Operator: {telemetry.gsm.operator ?? 'Not registered'}
          </div>
        </div>

        <div className="apple-card p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold flex items-center gap-2">
              <Battery className="w-4 h-4 text-emerald-600" /> Battery Monitor
            </span>
            <span className="text-[12px] font-semibold">
              {telemetry.battery.measurementAvailable ? 'Measured' : 'Unavailable'}
            </span>
          </div>
          <div className="text-[20px] font-semibold tabular-nums">
            {telemetry.battery.voltage !== null ? `${telemetry.battery.voltage} V` : '-- V'}{' '}
            <span className="text-[14px] text-[#6E6E73] font-normal">
              ({telemetry.battery.percent !== null ? `${telemetry.battery.percent}%` : '--%'})
            </span>
          </div>
          <div className="text-[12px] text-[#6E6E73]">
            {telemetry.battery.charging ? 'Charging' : 'Discharging / Idle'}
          </div>
        </div>
      </div>

      {/* Historical Multi-Sensor Chart */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[16px] font-semibold">Live Sensor Timeline</h3>
            <p className="text-[12.5px] text-[#6E6E73]">
              Real-time ultrasonic distances (cm) and rain sensor ADC history
            </p>
          </div>
        </div>
        <div className="h-[260px]">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <Tooltip />
                <Line type="monotone" dataKey="us1" name="Ultrasonic 1 (cm)" stroke="#0071E3" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="us2" name="Ultrasonic 2 (cm)" stroke="#28A745" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center bg-[#F5F5F7] rounded-xl text-[13px] text-[#6E6E73]">
              No live sensor samples recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Threshold Configuration Quick Card */}
      <div className="apple-card p-5 space-y-4">
        <h3 className="text-[15px] font-semibold">Configurable Detection Thresholds</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73] font-medium">Safe Distance Threshold (cm)</span>
            <input
              type="number"
              value={safeCm}
              onChange={(e) => setSafeCm(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[14px] font-semibold"
            />
          </label>
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73] font-medium">Warning Distance Threshold (cm)</span>
            <input
              type="number"
              value={cautionCm}
              onChange={(e) => setCautionCm(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[14px] font-semibold"
            />
          </label>
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73] font-medium">Rain Analog Threshold (0–1023)</span>
            <input
              type="number"
              value={rainThreshold}
              onChange={(e) => setRainThreshold(Number(e.target.value))}
              className="mt-1.5 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[14px] font-semibold"
            />
          </label>
        </div>
        <button
          onClick={() => void saveThresholds()}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4] disabled:opacity-50"
        >
          {saving ? 'Applying...' : 'Apply & Sync Thresholds'}
        </button>
      </div>
    </div>
  );
};
