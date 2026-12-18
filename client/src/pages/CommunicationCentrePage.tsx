import React, { useEffect, useState } from 'react';
import { MapPin, Radio, Send, Shield } from 'lucide-react';
import { api } from '../services/api';
import type {
  OutgoingCommandName,
  SerialConsoleEntry,
  SmsLogRecord,
  TelemetryState,
} from '../types/protocol';

interface CommunicationCentrePageProps {
  telemetry: TelemetryState;
  consoleEntries: SerialConsoleEntry[];
}

export const CommunicationCentrePage: React.FC<CommunicationCentrePageProps> = ({
  telemetry,
  consoleEntries,
}) => {
  const [smsLogs, setSmsLogs] = useState<SmsLogRecord[]>([]);
  const [channelFilter, setChannelFilter] = useState<string>('all');

  useEffect(() => {
    void api.getSmsLogs().then((res) => setSmsLogs(res.logs)).catch(() => {});
  }, [consoleEntries.length]);

  const filteredConsole =
    channelFilter === 'all'
      ? consoleEntries
      : consoleEntries.filter((c) => c.channel === channelFilter);

  const sendQuickCmd = (cmd: OutgoingCommandName) => {
    void api.sendCommand(cmd).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* GPS Serial Status */}
        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold flex items-center gap-2">
              <MapPin className="w-4.5 h-4.5 text-[#0071E3]" /> GPS Serial Channel (NEO-6M)
            </h2>
            <span className="text-[12px] font-semibold capitalize text-[#0071E3]">
              {telemetry.gps.status}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-[12.5px]">
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Parsing Status</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gps.valid ? 'TinyGPS++ Valid Fix' : 'Awaiting NMEA Fix'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Coordinates</div>
              <div className="font-mono font-semibold mt-0.5">
                {telemetry.gps.valid && telemetry.gps.lat !== null
                  ? `${telemetry.gps.lat.toFixed(5)}, ${telemetry.gps.lng?.toFixed(5)}`
                  : 'Unavailable'}
              </div>
            </div>
          </div>
          <button
            onClick={() => sendQuickCmd('REQUEST_GPS')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-semibold"
          >
            <Send className="w-3.5 h-3.5" /> Request Fresh GPS Frame
          </button>
        </div>

        {/* GSM Communication Status */}
        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold flex items-center gap-2">
              <Radio className="w-4.5 h-4.5 text-emerald-600" /> SIM800L GSM &amp; AT Monitor
            </h2>
            <span className="inline-flex items-center gap-1 text-[11.5px] text-[#6E6E73]">
              <Shield className="w-3.5 h-3.5" /> Numbers Masked
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[12.5px]">
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Module</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gsm.connected ? 'Connected' : 'Disconnected'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Registration</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gsm.registered ? 'Registered' : 'Not Registered'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Signal Strength</div>
              <div className="font-semibold mt-0.5">
                {telemetry.gsm.signal !== null ? `CSQ ${telemetry.gsm.signal}/31` : 'N/A'}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => sendQuickCmd('GET_STATUS')}
              className="px-3.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-semibold"
            >
              Query Device &amp; GSM Status
            </button>
            <button
              onClick={() => sendQuickCmd('PING')}
              className="px-3.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-semibold"
            >
              Send PING
            </button>
          </div>
        </div>
      </div>

      {/* Unified Diagnostic Console */}
      <div className="apple-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[16px] font-semibold">Unified Communication Diagnostic Console</h3>
          <div className="flex gap-1.5">
            {['all', 'usb_serial', 'gps', 'gsm', 'gateway'].map((ch) => (
              <button
                key={ch}
                onClick={() => setChannelFilter(ch)}
                className={`px-2.5 py-1 rounded-lg text-[12px] font-medium ${
                  channelFilter === ch ? 'bg-[#0071E3] text-white' : 'bg-[#F5F5F7] text-[#6E6E73]'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-black/[0.06] max-h-[300px]">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#F5F5F7] text-[#6E6E73] sticky top-0">
              <tr>
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Channel</th>
                <th className="px-3 py-2 font-medium">Direction</th>
                <th className="px-3 py-2 font-medium">Payload / Command</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {filteredConsole.slice(0, 50).map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                    {new Date(row.timestamp).toLocaleTimeString()}
                  </td>
                  <td className="px-3 py-2 font-mono">{row.channel}</td>
                  <td className="px-3 py-2 uppercase font-semibold">{row.direction}</td>
                  <td className="px-3 py-2 font-mono max-w-[460px] truncate">{row.raw}</td>
                  <td className="px-3 py-2 uppercase font-semibold">{row.status ?? 'ok'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SMS Logs */}
      <div className="apple-card p-5 space-y-3">
        <h3 className="text-[15px] font-semibold">Protected SMS Transmission Logs</h3>
        {smsLogs.length === 0 ? (
          <div className="text-[13px] text-[#6E6E73]">No SMS transmissions logged yet.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-black/[0.06]">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F5F5F7] text-[#6E6E73]">
                <tr>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Recipient (Masked)</th>
                  <th className="px-3 py-2 font-medium">Message</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {smsLogs.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 tabular-nums">{new Date(s.timestamp).toLocaleString()}</td>
                    <td className="px-3 py-2 font-mono">{s.recipientMasked}</td>
                    <td className="px-3 py-2">{s.messagePreview}</td>
                    <td className="px-3 py-2 font-semibold">{s.status}</td>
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
