import React, { useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Phone,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  DeviceConfig,
  EmergencyEventRecord,
  OperatingMode,
  TelemetryState,
} from '../types/protocol';

interface EmergencyCentrePageProps {
  mode: OperatingMode;
  telemetry: TelemetryState;
  config: DeviceConfig;
  emergencies: EmergencyEventRecord[];
}

const WORKFLOW_STEPS = [
  { key: 'button_pressed', label: '1. Emergency Button Pressed' },
  { key: 'gps_requested', label: '2. Controller Requests GPS' },
  { key: 'gps_validated', label: '3. Coordinates Validated' },
  { key: 'sms_sending', label: '4. GSM Prepares SMS' },
  { key: 'sms_sent', label: '5. SMS Confirmation / Status' },
  { key: 'dashboard_recorded', label: '6. Recorded in SQLite & Displayed' },
];

export const EmergencyCentrePage: React.FC<EmergencyCentrePageProps> = ({
  mode,
  telemetry,
  config,
  emergencies,
}) => {
  const [contacts, setContacts] = useState(config.emergencyContacts);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRelation, setNewRelation] = useState('');
  const [saving, setSaving] = useState(false);

  const stageOrder = ['button_pressed', 'gps_requested', 'gps_validated', 'sms_sending', 'sms_sent'];
  const currentIdx = stageOrder.indexOf(telemetry.emergencyStage);

  const handleTriggerTest = async () => {
    if (mode === 'demo') {
      await api.triggerSimEmergency();
    } else {
      await api.sendCommand('EMERGENCY_TEST', { simulated: true });
    }
  };

  const handleSaveContacts = async (nextContacts: typeof contacts) => {
    setSaving(true);
    try {
      setContacts(nextContacts);
      await api.updateConfig({ emergencyContacts: nextContacts });
    } finally {
      setSaving(false);
    }
  };

  const addContact = async () => {
    if (!newName.trim() || !newPhone.trim()) return;
    const next = [
      ...contacts,
      {
        id: `contact-${Date.now()}`,
        name: newName.trim(),
        phone: newPhone.trim(),
        relation: newRelation.trim() || 'Emergency Contact',
        enabled: true,
      },
    ];
    setNewName('');
    setNewPhone('');
    setNewRelation('');
    await handleSaveContacts(next);
  };

  return (
    <div className="space-y-6">
      {/* Large Emergency Status Indicator */}
      <div
        className={`apple-card p-6 border-2 transition-colors ${
          telemetry.emergencyActive
            ? 'border-red-500 bg-red-50/60'
            : 'border-emerald-200 bg-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                telemetry.emergencyActive
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {telemetry.emergencyActive ? (
                <ShieldAlert className="w-8 h-8" />
              ) : (
                <CheckCircle2 className="w-8 h-8" />
              )}
            </div>
            <div>
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                Emergency Status Indicator
              </div>
              <h2 className="text-[24px] font-bold tracking-tight">
                {telemetry.emergencyActive
                  ? `ACTIVE EMERGENCY (${mode === 'demo' ? 'SIMULATED' : 'HARDWARE'})`
                  : 'SYSTEM STANDBY — NO ACTIVE EMERGENCY'}
              </h2>
              <p className="text-[13px] text-[#6E6E73] mt-0.5">
                Current workflow stage: <strong className="text-[#1D1D1F]">{telemetry.emergencyStage}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {telemetry.emergencyActive && mode === 'demo' && (
              <button
                onClick={() => void api.clearSimEmergency()}
                className="px-4 py-2.5 rounded-xl bg-[#1D1D1F] text-white text-[13px] font-semibold hover:bg-black"
              >
                Clear Simulated Emergency
              </button>
            )}
            <button
              onClick={() => void handleTriggerTest()}
              className="px-4 py-2.5 rounded-xl bg-amber-500 text-white text-[13px] font-semibold hover:bg-amber-600"
            >
              Run Safe Emergency Test (No Real SMS)
            </button>
          </div>
        </div>

        <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] text-[12px] text-[#6E6E73]">
          Safety Guard: Simulated or test emergency triggers NEVER transmit an actual carrier SMS. Real SMS dispatch occurs only when the physical push button is pressed on live hardware with a registered SIM800L network.
        </div>
      </div>

      {/* 8-Step Emergency Workflow Visualizer */}
      <div className="apple-card p-5 space-y-4">
        <h3 className="text-[16px] font-semibold">Emergency Response Workflow</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {WORKFLOW_STEPS.map((step, idx) => {
            const reached =
              telemetry.emergencyActive &&
              (currentIdx >= idx || (step.key === 'dashboard_recorded' && currentIdx >= 0));
            return (
              <div
                key={step.key}
                className={`p-3.5 rounded-xl border text-[13px] font-medium transition-all ${
                  reached
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-[#F5F5F7] border-black/[0.05] text-[#6E6E73]'
                }`}
              >
                {step.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* Emergency Contacts (Masked Display) */}
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[16px] font-semibold">Authorized Emergency Contacts</h3>
            <p className="text-[12.5px] text-[#6E6E73]">
              Phone numbers are masked in API responses and UI logs to protect privacy.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {contacts.map((c) => (
            <div key={c.id} className="apple-subcard p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-black/10 flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4 text-[#0071E3]" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-[13.5px] truncate">{c.name}</div>
                  <div className="text-[12px] text-[#6E6E73] font-mono">
                    {c.phone} &middot; {c.relation}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="text-[12px] flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={(e) =>
                      void handleSaveContacts(
                        contacts.map((item) =>
                          item.id === c.id ? { ...item, enabled: e.target.checked } : item,
                        ),
                      )
                    }
                  />
                  Active
                </label>
                <button
                  onClick={() =>
                    void handleSaveContacts(contacts.filter((item) => item.id !== c.id))
                  }
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                  title="Remove contact"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2">
          <input
            type="text"
            placeholder="Contact Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          />
          <input
            type="text"
            placeholder="Phone (+91...)"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          />
          <input
            type="text"
            placeholder="Relationship"
            value={newRelation}
            onChange={(e) => setNewRelation(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
          />
          <button
            onClick={() => void addContact()}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4]"
          >
            <Plus className="w-4 h-4" /> Add Contact
          </button>
        </div>
      </div>

      {/* Emergency History */}
      <div className="apple-card p-5 space-y-3">
        <h3 className="text-[16px] font-semibold">Emergency Activation &amp; Notification History</h3>
        {emergencies.length === 0 ? (
          <div className="text-[13px] text-[#6E6E73]">No emergency activations recorded.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-black/[0.06]">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-[#F5F5F7] text-[#6E6E73]">
                <tr>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Mode</th>
                  <th className="px-3 py-2 font-medium">Stage</th>
                  <th className="px-3 py-2 font-medium">GPS Coordinates</th>
                  <th className="px-3 py-2 font-medium">SMS Status</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {emergencies.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-3 py-2 tabular-nums">{new Date(ev.timestamp).toLocaleString()}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          ev.simulated ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {ev.simulated ? 'SIMULATED' : 'LIVE'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-medium">{ev.stage}</td>
                    <td className="px-3 py-2 font-mono">
                      {ev.gpsValid && ev.lat !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#0071E3]" />
                          {ev.lat.toFixed(4)}, {ev.lng?.toFixed(4)}
                        </span>
                      ) : (
                        'Unavailable'
                      )}
                    </td>
                    <td className="px-3 py-2 max-w-[260px] truncate">{ev.smsStatus}</td>
                    <td className="px-3 py-2">
                      {ev.acknowledged ? (
                        <span className="text-emerald-700 font-medium">Acknowledged</span>
                      ) : (
                        <button
                          onClick={() => void api.acknowledgeEmergency(ev.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#0071E3] text-white text-[11.5px] font-semibold"
                        >
                          Acknowledge
                        </button>
                      )}
                    </td>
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
