import React, { useState } from 'react';
import { Lock, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { DemoControlBar } from '../components/DemoControlBar';
import { api } from '../services/api';
import type { DeviceConfig, OperatingMode, TelemetryState } from '../types/protocol';

interface SettingsPageProps {
  mode: OperatingMode;
  onToggleMode: (mode: OperatingMode) => void;
  demo: TelemetryState;
  config: DeviceConfig;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  mode,
  onToggleMode,
  demo,
  config,
}) => {
  const [staleMs, setStaleMs] = useState(config.staleTimeoutMs);
  const [timeoutMs, setTimeoutMs] = useState(config.connectionTimeoutMs);
  const [passcode, setPasscode] = useState('');
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const handleSaveTiming = async () => {
    await api.updateConfig({
      staleTimeoutMs: staleMs,
      connectionTimeoutMs: timeoutMs,
    });
    setAuthMsg('Gateway timing configuration updated.');
  };

  const handleUnlock = async () => {
    try {
      await api.verifyAdmin(passcode);
      setAdminUnlocked(true);
      setAuthMsg('Administrator session verified.');
    } catch {
      setAuthMsg('Invalid passcode (default in .env is 1234).');
    }
  };

  return (
    <div className="space-y-6">
      {/* Operating Mode Selector */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold">Operating Mode &amp; Isolation</h2>
            <p className="text-[12.5px] text-[#6E6E73]">
              DEMO MODE and LIVE HARDWARE MODE are strictly separated so simulated readings never pollute real hardware telemetry.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            onClick={() => onToggleMode('demo')}
            className={`p-4 rounded-2xl border text-left transition-all ${
              mode === 'demo'
                ? 'border-amber-500 bg-amber-50/70'
                : 'border-black/10 bg-[#F5F5F7]'
            }`}
          >
            <div className="font-semibold text-[15px]">DEMO MODE (Simulation)</div>
            <p className="text-[12.5px] text-[#6E6E73] mt-1">
              Runs the independent Simulation Engine with full interactive controls. Works even with no Arduino connected.
            </p>
          </button>

          <button
            onClick={() => onToggleMode('live')}
            className={`p-4 rounded-2xl border text-left transition-all ${
              mode === 'live'
                ? 'border-[#0071E3] bg-blue-50/70'
                : 'border-black/10 bg-[#F5F5F7]'
            }`}
          >
            <div className="font-semibold text-[15px]">LIVE HARDWARE MODE</div>
            <p className="text-[12.5px] text-[#6E6E73] mt-1">
              Reads strictly from the Windows USB Serial Gateway (Arduino Nano). Never injects simulated sensor values.
            </p>
          </button>
        </div>
      </div>

      {/* Full Simulation Control Deck */}
      <DemoControlBar demo={demo} />

      {/* Gateway Timing & Admin Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="apple-card p-5 space-y-4">
          <h3 className="text-[15px] font-semibold">Serial Gateway Reliability</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="apple-subcard p-3 block">
              <span className="text-[12px] text-[#6E6E73]">Stale Data Warning (ms)</span>
              <input
                type="number"
                value={staleMs}
                onChange={(e) => setStaleMs(Number(e.target.value))}
                className="mt-1 w-full px-3 py-1.5 rounded-xl bg-white border border-black/10 text-[13px] font-semibold"
              />
            </label>
            <label className="apple-subcard p-3 block">
              <span className="text-[12px] text-[#6E6E73]">Command ACK Timeout (ms)</span>
              <input
                type="number"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                className="mt-1 w-full px-3 py-1.5 rounded-xl bg-white border border-black/10 text-[13px] font-semibold"
              />
            </label>
          </div>
          <button
            onClick={() => void handleSaveTiming()}
            className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold"
          >
            Save Gateway Timing
          </button>
        </div>

        <div className="apple-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0071E3]" /> Administrator Verification
            </h3>
            {adminUnlocked && (
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700">
                <ShieldCheck className="w-4 h-4" /> Verified
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              placeholder="Enter admin passcode (default 1234)"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
            />
            <button
              onClick={() => void handleUnlock()}
              className="px-4 py-2 rounded-xl bg-[#1D1D1F] text-white text-[13px] font-semibold"
            >
              Verify
            </button>
          </div>
          {authMsg && <div className="text-[12.5px] text-[#6E6E73]">{authMsg}</div>}
        </div>
      </div>

      {/* Assistive Technology Safety Disclaimer */}
      <div className="apple-card p-5 text-[13px] text-[#6E6E73] leading-relaxed">
        <strong className="text-[#1D1D1F]">Safety &amp; Regulatory Notice:</strong> This Smart Blind Assistance IoT Command Centre is an assistive monitoring and engineering telemetry platform. It is not a certified medical device and must never be presented or relied upon as a certified replacement for independent mobility aids, white-cane training, or emergency services.
      </div>
    </div>
  );
};
