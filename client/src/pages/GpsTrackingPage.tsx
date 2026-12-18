import React, { useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  MapPin,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LeafletMap } from '../components/LeafletMap';
import { api } from '../services/api';
import type { TelemetryState } from '../types/protocol';

interface GpsTrackingPageProps {
  telemetry: TelemetryState;
}

export const GpsTrackingPage: React.FC<GpsTrackingPageProps> = ({ telemetry }) => {
  const [zoom, setZoom] = useState(16);
  const [centerTrigger, setCenterTrigger] = useState(0);
  const [copied, setCopied] = useState(false);
  const [requesting, setRequesting] = useState(false);

  const { gps } = telemetry;
  const hasValidCoords = gps.valid && gps.lat !== null && gps.lng !== null;

  const statusMeta = {
    unavailable: { label: 'Location Unavailable', cls: 'bg-gray-100 text-gray-700' },
    searching: { label: 'Searching for Satellites', cls: 'bg-amber-50 text-amber-800' },
    connected: { label: 'GPS Connected (Awaiting Fix)', cls: 'bg-blue-50 text-blue-800' },
    acquired: { label: 'Location Acquired', cls: 'bg-emerald-50 text-emerald-700' },
  }[gps.status];

  const handleCopy = async () => {
    if (!hasValidCoords) return;
    await navigator.clipboard.writeText(`${gps.lat!.toFixed(6)}, ${gps.lng!.toFixed(6)}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRequestGps = async () => {
    setRequesting(true);
    try {
      await api.sendCommand('REQUEST_GPS');
    } catch {
      // Handled by console / status
    } finally {
      setRequesting(false);
    }
  };

  const googleMapsUrl = hasValidCoords
    ? `https://www.google.com/maps?q=${gps.lat},${gps.lng}`
    : null;

  return (
    <div className="space-y-6">
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold">NEO-6M GPS Tracking Centre</h2>
              <p className="text-[12.5px] text-[#6E6E73]">
                Real-time satellite fix, coordinate validation, and location trail
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-3 py-1 rounded-full text-[12px] font-semibold ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
            <button
              onClick={() => void handleRequestGps()}
              disabled={requesting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${requesting ? 'animate-spin' : ''}`} />
              Request GPS
            </button>
          </div>
        </div>

        {/* Map Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setZoom((z) => Math.min(19, z + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-medium"
            >
              <ZoomIn className="w-4 h-4" /> Zoom In
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(3, z - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-medium"
            >
              <ZoomOut className="w-4 h-4" /> Zoom Out
            </button>
            <button
              onClick={() => setCenterTrigger((c) => c + 1)}
              disabled={!hasValidCoords}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-medium disabled:opacity-45"
            >
              <Crosshair className="w-4 h-4" /> Current Location
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleCopy()}
              disabled={!hasValidCoords}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-medium disabled:opacity-45"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Coordinates'}
            </button>

            {googleMapsUrl ? (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0071E3] text-white text-[12.5px] font-semibold hover:bg-[#0062C4]"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open in Google Maps
              </a>
            ) : (
              <span className="px-3.5 py-1.5 rounded-xl bg-gray-100 text-gray-400 text-[12.5px] font-medium">
                Google Maps Link Unavailable
              </span>
            )}
          </div>
        </div>

        <LeafletMap
          valid={gps.valid}
          status={gps.status}
          lat={gps.lat}
          lng={gps.lng}
          history={gps.history}
          zoom={zoom}
          centerTrigger={centerTrigger}
        />

        {/* Coordinates & Telemetry */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[12.5px]">
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Latitude</div>
            <div className="font-mono font-semibold mt-0.5">
              {hasValidCoords ? gps.lat!.toFixed(6) : 'Unavailable'}
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Longitude</div>
            <div className="font-mono font-semibold mt-0.5">
              {hasValidCoords ? gps.lng!.toFixed(6) : 'Unavailable'}
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Satellites</div>
            <div className="font-semibold tabular-nums mt-0.5">
              {gps.satellites !== null ? gps.satellites : '--'}
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">HDOP Accuracy</div>
            <div className="font-semibold tabular-nums mt-0.5">
              {gps.hdop !== null ? gps.hdop : '--'}
            </div>
          </div>
          <div className="apple-subcard p-3">
            <div className="text-[#6E6E73]">Last Update</div>
            <div className="font-semibold tabular-nums mt-0.5">
              {gps.lastUpdateAt ? new Date(gps.lastUpdateAt).toLocaleTimeString() : 'Never'}
            </div>
          </div>
        </div>
      </div>

      {/* Location History */}
      <div className="apple-card p-5 space-y-3">
        <h3 className="text-[15px] font-semibold">Recent Location History</h3>
        {gps.history.length === 0 ? (
          <div className="text-[13px] text-[#6E6E73]">No valid GPS coordinates recorded in this session yet.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-black/[0.06]">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F5F5F7] text-[#6E6E73]">
                <tr>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Latitude</th>
                  <th className="px-3 py-2 font-medium">Longitude</th>
                  <th className="px-3 py-2 font-medium">Satellites</th>
                  <th className="px-3 py-2 font-medium">HDOP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {[...gps.history].reverse().slice(0, 15).map((h, idx) => (
                  <tr key={`${h.timestamp}-${idx}`}>
                    <td className="px-3 py-2 tabular-nums">{new Date(h.timestamp).toLocaleTimeString()}</td>
                    <td className="px-3 py-2 font-mono">{h.lat.toFixed(6)}</td>
                    <td className="px-3 py-2 font-mono">{h.lng.toFixed(6)}</td>
                    <td className="px-3 py-2">{h.satellites ?? '--'}</td>
                    <td className="px-3 py-2">{h.hdop ?? '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
