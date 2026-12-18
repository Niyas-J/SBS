import React, { useState } from 'react';
import { CheckCircle2, Play, RefreshCw, Stethoscope, XCircle, AlertTriangle } from 'lucide-react';
import { api } from '../services/api';
import type { DiagnosticResultItem, NavSectionId } from '../types/protocol';

interface SensorDiagnosticsPageProps {
  diagnostics: DiagnosticResultItem[];
  onNavigate: (nav: NavSectionId) => void;
}

export const SensorDiagnosticsPage: React.FC<SensorDiagnosticsPageProps> = ({
  diagnostics,
  onNavigate,
}) => {
  const [runningKey, setRunningKey] = useState<string | null>(null);

  const runTest = async (key?: string) => {
    setRunningKey(key ?? 'all');
    try {
      await api.runDiagnostics(key);
    } finally {
      setRunningKey(null);
    }
  };

  const resetConnection = async () => {
    setRunningKey('reset');
    try {
      await api.reconnectSerial().catch(() => {});
      await api.runDiagnostics();
    } finally {
      setRunningKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="apple-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold">Hardware &amp; Sensor Diagnostics</h2>
            <p className="text-[12.5px] text-[#6E6E73]">
              Tests only report PASS when actual live or simulated controller responses are verified.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void runTest()}
            disabled={runningKey !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4]"
          >
            <Play className="w-4 h-4" />
            {runningKey === 'all' ? 'Running All...' : 'Run All Tests'}
          </button>
          <button
            onClick={() => void resetConnection()}
            disabled={runningKey !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-medium"
          >
            <RefreshCw className="w-4 h-4" /> Reset Connection
          </button>
          <button
            onClick={() => onNavigate('activity-logs')}
            className="px-3.5 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-medium"
          >
            View Diagnostic Logs
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {diagnostics.map((item) => {
          const badge =
            item.status === 'pass'
              ? { label: 'PASS', cls: 'bg-emerald-50 text-emerald-700', Icon: CheckCircle2 }
              : item.status === 'warn'
                ? { label: 'WARN', cls: 'bg-amber-50 text-amber-800', Icon: AlertTriangle }
                : item.status === 'fail'
                  ? { label: 'FAIL', cls: 'bg-red-50 text-red-700', Icon: XCircle }
                  : { label: 'UNTESTED', cls: 'bg-gray-100 text-gray-600', Icon: Stethoscope };

          const Icon = badge.Icon;

          return (
            <div key={item.key} className="apple-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-semibold">{item.component}</h3>
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${badge.cls}`}>
                  <Icon className="w-3.5 h-3.5" />
                  {badge.label}
                </span>
              </div>

              <div className="space-y-1.5 text-[12.5px]">
                <div className="flex justify-between">
                  <span className="text-[#6E6E73]">Availability</span>
                  <span className="font-medium">{item.available ? 'Available' : 'Unavailable'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E6E73]">Data Validity</span>
                  <span className="font-medium">{item.dataValid ? 'Valid' : 'No valid data'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E6E73]">Last Response</span>
                  <span className="font-medium tabular-nums">
                    {item.lastResponse ? new Date(item.lastResponse).toLocaleTimeString() : 'Never'}
                  </span>
                </div>
              </div>

              {item.error && (
                <div className="p-2.5 rounded-xl bg-red-50 text-red-800 text-[12px]">
                  {item.error}
                </div>
              )}

              <button
                onClick={() => void runTest(item.key)}
                disabled={runningKey !== null}
                className="w-full py-2 rounded-xl bg-[#F5F5F7] hover:bg-black/[0.06] text-[12.5px] font-semibold"
              >
                {runningKey === item.key ? 'Testing...' : 'Run Individual Test'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
