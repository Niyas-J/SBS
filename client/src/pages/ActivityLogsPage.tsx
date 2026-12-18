import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, ScrollText, Search } from 'lucide-react';
import { api } from '../services/api';
import type { ActivityLogRecord } from '../types/protocol';

interface ActivityLogsPageProps {
  initialLogs: ActivityLogRecord[];
}

export const ActivityLogsPage: React.FC<ActivityLogsPageProps> = ({ initialLogs }) => {
  const [logs, setLogs] = useState<ActivityLogRecord[]>(initialLogs);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await api.getLogs({
        search: search || undefined,
        category: category || undefined,
        severity: severity || undefined,
        mode: modeFilter || undefined,
      });
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLogs();
  }, [category, severity, modeFilter]);

  return (
    <div className="space-y-5">
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
              <ScrollText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold">SQLite Activity &amp; Audit Logs</h2>
              <p className="text-[12.5px] text-[#6E6E73]">
                Persistent history of obstacles, water alerts, GPS fixes, emergencies, SMS, and serial connections
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => void fetchLogs()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[12.5px] font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <a
              href="/api/logs/export"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0071E3] text-white text-[12.5px] font-semibold hover:bg-[#0062C4]"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </a>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6E6E73] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void fetchLogs()}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          >
            <option value="">All Categories</option>
            <option value="obstacle">Obstacle</option>
            <option value="water">Water</option>
            <option value="gps">GPS</option>
            <option value="emergency">Emergency</option>
            <option value="sms">SMS</option>
            <option value="connection">Connection</option>
            <option value="sensor">Sensor</option>
            <option value="command">Command</option>
            <option value="config">Configuration</option>
            <option value="restart">Restart</option>
          </select>

          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          >
            <option value="">All Severities</option>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
            <option value="error">Error</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          >
            <option value="">All Modes</option>
            <option value="demo">DEMO MODE</option>
            <option value="live">LIVE HARDWARE</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-black/[0.06] max-h-[520px]">
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-[#F5F5F7] text-[#6E6E73] sticky top-0">
              <tr>
                <th className="px-3 py-2.5 font-medium">Date &amp; Time</th>
                <th className="px-3 py-2.5 font-medium">Mode</th>
                <th className="px-3 py-2.5 font-medium">Category</th>
                <th className="px-3 py-2.5 font-medium">Severity</th>
                <th className="px-3 py-2.5 font-medium">Device Status</th>
                <th className="px-3 py-2.5 font-medium">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[#6E6E73]">
                    No matching activity logs found.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 uppercase text-[11px] font-semibold">{l.mode}</td>
                    <td className="px-3 py-2 capitalize font-medium">{l.category}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase ${
                          l.severity === 'critical' || l.severity === 'error'
                            ? 'bg-red-100 text-red-800'
                            : l.severity === 'warning'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {l.severity}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11.5px]">{l.deviceStatus}</td>
                    <td className="px-3 py-2">{l.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
