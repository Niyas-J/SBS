import React from 'react';
import { Droplets, MapPin, Radio, RotateCcw, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import type { GpsStatus, TelemetryState } from '../types/protocol';

interface DemoControlBarProps {
  demo: TelemetryState;
  compact?: boolean;
}

export const DemoControlBar: React.FC<DemoControlBarProps> = ({ demo, compact = false }) => {
  const update = (payload: Record<string, unknown>) => {
    void api.updateSimulation({ autoDrift: false, ...payload });
  };

  return (
    <div className="apple-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-bold">
              DEMO SIMULATION DECK
            </span>
            <h3 className="text-[15px] font-semibold">Interactive Hardware Simulator</h3>
          </div>
          <p className="text-[12.5px] text-[#6E6E73] mt-0.5">
            Adjust simulated sensor values without connecting physical hardware. Never triggers real SMS.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void api.updateSimulation({ autoDrift: true })}
            className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-[#F5F5F7] hover:bg-black/[0.06]"
          >
            Resume Live Drift
          </button>
          <button
            onClick={() => void api.resetSimulation()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-[#F5F5F7] hover:bg-black/[0.06]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      <div className={`grid gap-4 ${compact ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'}`}>
        {/* Ultrasonic 1 */}
        <div className="apple-subcard p-3.5 space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium">Ultrasonic 1 (Front)</span>
            <span className="font-semibold tabular-nums">{demo.us1DistanceCm ?? '--'} cm</span>
          </div>
          <input
            type="range"
            min={5}
            max={300}
            value={demo.us1DistanceCm ?? 120}
            onChange={(e) => update({ us1DistanceCm: Number(e.target.value) })}
            className="w-full accent-[#0071E3]"
          />
          <div className="flex justify-between text-[11px] text-[#6E6E73]">
            <span>Danger (&lt;50)</span>
            <span>Caution (50–100)</span>
            <span>Safe (&gt;100)</span>
          </div>
        </div>

        {/* Ultrasonic 2 */}
        <div className="apple-subcard p-3.5 space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium">Ultrasonic 2 (Lower)</span>
            <span className="font-semibold tabular-nums">{demo.us2DistanceCm ?? '--'} cm</span>
          </div>
          <input
            type="range"
            min={5}
            max={300}
            value={demo.us2DistanceCm ?? 120}
            onChange={(e) => update({ us2DistanceCm: Number(e.target.value) })}
            className="w-full accent-[#0071E3]"
          />
          <div className="flex justify-between text-[11px] text-[#6E6E73]">
            <span>Danger</span>
            <span>Caution</span>
            <span>Safe</span>
          </div>
        </div>

        {/* Battery */}
        <div className="apple-subcard p-3.5 space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="font-medium">Battery Level</span>
            <span className="font-semibold tabular-nums">
              {demo.battery.percent ?? '--'}% ({demo.battery.voltage ?? '--'}V)
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            value={demo.battery.percent ?? 80}
            onChange={(e) => {
              const pct = Number(e.target.value);
              const v = Number((3.2 + (pct / 100) * 1.0).toFixed(2));
              update({ batteryPercent: pct, batteryVoltage: v });
            }}
            className="w-full accent-[#0071E3]"
          />
          <div className="flex items-center justify-between text-[11px] text-[#6E6E73]">
            <span>Low &le; 20%</span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(demo.battery.charging)}
                onChange={(e) => update({ batteryCharging: e.target.checked })}
              />
              Charging
            </label>
          </div>
        </div>

        {/* Water + GPS + GSM Quick Toggles */}
        <div className="apple-subcard p-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Droplets className={`w-4 h-4 ${demo.rainWet ? 'text-[#0071E3]' : 'text-[#6E6E73]'}`} />
            <div>
              <div className="text-[12.5px] font-medium">Rain / Water Sensor</div>
              <div className="text-[11px] text-[#6E6E73]">
                {demo.rainWet ? `Wet (raw ${demo.rainAnalog})` : `Dry (raw ${demo.rainAnalog})`}
              </div>
            </div>
          </div>
          <button
            onClick={() => update({ rainWet: !demo.rainWet })}
            className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold transition-colors ${
              demo.rainWet ? 'bg-[#0071E3] text-white' : 'bg-white border border-black/10'
            }`}
          >
            {demo.rainWet ? 'Set Dry' : 'Trigger Wet'}
          </button>
        </div>

        <div className="apple-subcard p-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0071E3]" />
            <div>
              <div className="text-[12.5px] font-medium">GPS Acquisition</div>
              <div className="text-[11px] text-[#6E6E73]">Status: {demo.gps.status}</div>
            </div>
          </div>
          <select
            value={demo.gps.status}
            onChange={(e) => update({ gpsStatus: e.target.value as GpsStatus })}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-black/10 text-[12px] font-medium"
          >
            <option value="acquired">Location Acquired</option>
            <option value="searching">Searching Satellites</option>
            <option value="connected">Connected (No Fix)</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </div>

        <div className="apple-subcard p-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 ${demo.gsm.connected ? 'text-emerald-600' : 'text-red-500'}`} />
            <div>
              <div className="text-[12.5px] font-medium">SIM800L GSM</div>
              <div className="text-[11px] text-[#6E6E73]">
                {demo.gsm.connected ? `Online (CSQ ${demo.gsm.signal})` : 'Disconnected'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => update({ gsmConnected: !demo.gsm.connected })}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-black/10 text-[12px] font-medium hover:bg-black/5"
            >
              {demo.gsm.connected ? 'Disconnect' : 'Connect'}
            </button>
            <button
              onClick={() =>
                demo.emergencyActive
                  ? void api.clearSimEmergency()
                  : void api.triggerSimEmergency()
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-semibold ${
                demo.emergencyActive
                  ? 'bg-gray-800 text-white'
                  : 'bg-red-600 text-white hover:bg-red-700'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {demo.emergencyActive ? 'Clear' : 'Emergency'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
