import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import { api } from '../services/api';
import type { DeviceConfig } from '../types/protocol';

interface DeviceConfigPageProps {
  config: DeviceConfig;
}

const SAFETY_CRITICAL = new Set<keyof DeviceConfig['enabledSensors']>([
  'ultrasonic1',
  'ultrasonic2',
  'emergencyButton',
  'buzzer',
]);

export const DeviceConfigPage: React.FC<DeviceConfigPageProps> = ({ config }) => {
  const [confirmDisableKey, setConfirmDisableKey] = useState<
    keyof DeviceConfig['enabledSensors'] | null
  >(null);
  const [safeCm, setSafeCm] = useState(config.safeDistanceCm);
  const [cautionCm, setCautionCm] = useState(config.cautionDistanceCm);
  const [rainThresh, setRainThresh] = useState(config.rainAnalogThreshold);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const toggleSensor = async (key: keyof DeviceConfig['enabledSensors']) => {
    const currentlyEnabled = config.enabledSensors[key];
    if (currentlyEnabled && SAFETY_CRITICAL.has(key)) {
      setConfirmDisableKey(key);
      return;
    }
    await api.updateConfig({
      enabledSensors: { ...config.enabledSensors, [key]: !currentlyEnabled },
    });
  };

  const confirmDisableSafetySensor = async () => {
    if (!confirmDisableKey) return;
    await api.updateConfig({
      enabledSensors: { ...config.enabledSensors, [confirmDisableKey]: false },
    });
    setConfirmDisableKey(null);
  };

  const toggleMonitoring = async () => {
    const next = !config.monitoringActive;
    await api.updateConfig({ monitoringActive: next });
    await api.sendCommand('SET_MONITORING', { active: next }).catch(() => {});
    setStatusMsg(next ? 'Monitoring started.' : 'Monitoring paused.');
  };

  const saveThresholds = async () => {
    await api.updateConfig({
      safeDistanceCm: safeCm,
      cautionDistanceCm: cautionCm,
      rainAnalogThreshold: rainThresh,
    });
    await api.sendCommand('SET_THRESHOLD', {
      safeCm,
      cautionCm,
      rainThreshold: rainThresh,
    }).catch(() => {});
    setStatusMsg('Detection thresholds saved and synced.');
  };

  return (
    <div className="space-y-6">
      {/* Central Control Actions */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold">Device Control Centre</h2>
              <p className="text-[12.5px] text-[#6E6E73]">
                Centralized controller monitoring, sensor gating, and diagnostic exports
              </p>
            </div>
          </div>
          <a
            href="/api/reports/export"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D1D1F] text-white text-[13px] font-semibold hover:bg-black"
          >
            <Download className="w-4 h-4" /> Export Diagnostic Report
          </a>
        </div>

        {statusMsg && (
          <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px]">
            {statusMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => void toggleMonitoring()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-[13px] font-semibold ${
              config.monitoringActive ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {config.monitoringActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {config.monitoringActive ? 'Stop Monitoring' : 'Start Monitoring'}
          </button>

          <button
            onClick={() => void api.reconnectSerial().catch((e) => setStatusMsg(String(e)))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-semibold"
          >
            <RefreshCw className="w-4 h-4" /> Restart Communication
          </button>

          <button
            onClick={() => void api.sendCommand('REQUEST_GPS').catch(() => {})}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-semibold"
          >
            <MapPin className="w-4 h-4" /> Request Current GPS
          </button>

          <button
            onClick={() => void api.sendCommand('BUZZER_TEST').catch(() => {})}
            className="px-4 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-semibold"
          >
            Test Alerts
          </button>
        </div>
      </div>

      {/* Individual Sensor Enable/Disable */}
      <div className="apple-card p-5 space-y-4">
        <div>
          <h3 className="text-[16px] font-semibold">Individual Sensor Monitoring</h3>
          <p className="text-[12.5px] text-[#6E6E73]">
            Safety-critical sensors require explicit confirmation before disabling.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(config.enabledSensors) as Array<keyof DeviceConfig['enabledSensors']>).map(
            (key) => {
              const enabled = config.enabledSensors[key];
              const critical = SAFETY_CRITICAL.has(key);
              return (
                <div key={key} className="apple-subcard p-3.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-[13px] capitalize">
                      {key.replace(/([A-Z0-9])/g, ' $1')}
                    </div>
                    <div className="text-[11px] text-[#6E6E73]">
                      {critical ? 'Essential safety sensor' : 'Telemetry module'}
                    </div>
                  </div>
                  <button
                    onClick={() => void toggleSensor(key)}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-semibold ${
                      enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              );
            },
          )}
        </div>
      </div>

      {/* Thresholds */}
      <div className="apple-card p-5 space-y-4">
        <h3 className="text-[16px] font-semibold">Detection Thresholds</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73]">Safe Distance (cm)</span>
            <input
              type="number"
              value={safeCm}
              onChange={(e) => setSafeCm(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[13.5px] font-semibold"
            />
          </label>
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73]">Warning Distance (cm)</span>
            <input
              type="number"
              value={cautionCm}
              onChange={(e) => setCautionCm(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[13.5px] font-semibold"
            />
          </label>
          <label className="apple-subcard p-3.5 block">
            <span className="text-[12px] text-[#6E6E73]">Rain Wet ADC Threshold</span>
            <input
              type="number"
              value={rainThresh}
              onChange={(e) => setRainThresh(Number(e.target.value))}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-black/10 text-[13.5px] font-semibold"
            />
          </label>
        </div>
        <button
          onClick={() => void saveThresholds()}
          className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4]"
        >
          Save Thresholds
        </button>
      </div>

      {/* Confirmation Dialog for Disabling Safety Sensors */}
      {confirmDisableKey && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="apple-card max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-[17px] font-semibold text-[#1D1D1F]">
                Confirm Safety Sensor Override
              </h3>
            </div>
            <p className="text-[13.5px] text-[#6E6E73] leading-relaxed">
              You are about to disable <strong>{confirmDisableKey}</strong>. Disabling obstacle detection, buzzer alerts, or the emergency button reduces user safety protection.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setConfirmDisableKey(null)}
                className="px-4 py-2 rounded-xl bg-[#F5F5F7] text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => void confirmDisableSafetySensor()}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-[13px] font-semibold hover:bg-red-700"
              >
                Disable Anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
