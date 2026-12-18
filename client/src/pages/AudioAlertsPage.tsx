import React, { useState } from 'react';
import { Bell, Info, Play, Volume2, VolumeX } from 'lucide-react';
import { api } from '../services/api';
import type { ActivityLogRecord, DeviceConfig, TelemetryState } from '../types/protocol';

interface AudioAlertsPageProps {
  telemetry: TelemetryState;
  config: DeviceConfig;
  logs: ActivityLogRecord[];
}

const PRESET_SPEECH = [
  'Obstacle detected ahead.',
  'Water detected.',
  'Emergency alert activated.',
  'GPS location unavailable.',
  'Battery level is low.',
];

export const AudioAlertsPage: React.FC<AudioAlertsPageProps> = ({ telemetry, config, logs }) => {
  const [freq, setFreq] = useState(config.buzzerFrequencyHz);
  const [customSpeech, setCustomSpeech] = useState('Obstacle detected ahead.');
  const [testingBuzzer, setTestingBuzzer] = useState(false);
  const [speechSupported] = useState(() => typeof window !== 'undefined' && 'speechSynthesis' in window);

  const speakInBrowser = (text: string) => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  };

  const handleTestBuzzer = async () => {
    setTestingBuzzer(true);
    try {
      await api.sendCommand('BUZZER_TEST', { frequencyHz: freq, durationMs: 600 });
    } finally {
      setTestingBuzzer(false);
    }
  };

  const alertLogs = logs
    .filter((l) => l.category === 'obstacle' || l.category === 'water' || l.category === 'emergency')
    .slice(0, 15);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Physical Hardware Buzzer Panel */}
        <div className="apple-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0071E3] flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold">Physical Stick Buzzer</h2>
                <p className="text-[12.5px] text-[#6E6E73]">
                  Hardware piezo transducer on pin {config.pinMapping.buzzer}
                </p>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-[12px] font-semibold ${
                telemetry.buzzerActive
                  ? 'bg-amber-100 text-amber-800 animate-pulse'
                  : 'bg-gray-100 text-gray-700'
              }`}
            >
              {telemetry.buzzerActive ? 'ACTIVE' : 'STANDBY'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[12.5px]">
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Connection Status</div>
              <div className="font-semibold mt-0.5">
                {telemetry.connected ? 'Controller Online' : 'Controller Offline'}
              </div>
            </div>
            <div className="apple-subcard p-3">
              <div className="text-[#6E6E73]">Mute State</div>
              <div className="font-semibold mt-0.5">
                {config.buzzerMuted ? 'Muted (Dashboard)' : 'Unmuted'}
              </div>
            </div>
          </div>

          <div className="apple-subcard p-3.5 space-y-2">
            <div className="flex justify-between text-[12.5px]">
              <span className="font-medium">Alert Frequency</span>
              <span className="font-semibold tabular-nums">{freq} Hz</span>
            </div>
            <input
              type="range"
              min={800}
              max={4000}
              step={100}
              value={freq}
              onChange={(e) => setFreq(Number(e.target.value))}
              className="w-full accent-[#0071E3]"
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => void handleTestBuzzer()}
              disabled={testingBuzzer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] text-white text-[13px] font-semibold hover:bg-[#0062C4]"
            >
              <Play className="w-4 h-4" /> Test Physical Buzzer
            </button>
            <button
              onClick={() =>
                void api.updateConfig({
                  buzzerFrequencyHz: freq,
                  buzzerMuted: !config.buzzerMuted,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px] font-medium"
            >
              {config.buzzerMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {config.buzzerMuted ? 'Unmute Buzzer' : 'Mute Buzzer'}
            </button>
          </div>

          <div className="space-y-1.5 text-[12.5px] text-[#6E6E73]">
            <div className="font-semibold text-[#1D1D1F]">Tone Pattern Mapping</div>
            <div>&bull; Obstacle Warning (&lt;{config.cautionDistanceCm}cm): Rapid double beep</div>
            <div>&bull; Water Detection: Pulsed medium tone</div>
            <div>&bull; Emergency SOS: Continuous high-priority alarm</div>
          </div>
        </div>

        {/* Browser Text-to-Speech Panel */}
        <div className="apple-card p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold">Browser Spoken Audio (TTS)</h2>
              <p className="text-[12.5px] text-[#6E6E73]">
                Plays through your laptop/phone browser speakers — independent from stick buzzer
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-[12px]">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0071E3]" />
            <span>
              <strong>Hardware Boundary:</strong> The physical piezo buzzer only generates tones and cannot play recorded human speech unless a dedicated MP3/DFPlayer audio module is added to the Arduino Nano.
            </span>
          </div>

          <div className="space-y-2">
            <div className="text-[12.5px] font-medium text-[#6E6E73]">Preset Assistive Announcements</div>
            <div className="flex flex-wrap gap-2">
              {PRESET_SPEECH.map((phrase) => (
                <button
                  key={phrase}
                  onClick={() => speakInBrowser(phrase)}
                  disabled={!speechSupported}
                  className="px-3 py-1.5 rounded-xl bg-[#F5F5F7] hover:bg-[#0071E3] hover:text-white text-[12.5px] font-medium transition-colors"
                >
                  &ldquo;{phrase}&rdquo;
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={customSpeech}
              onChange={(e) => setCustomSpeech(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-[#F5F5F7] border border-black/10 text-[13px]"
              placeholder="Custom spoken message..."
            />
            <button
              onClick={() => speakInBrowser(customSpeech)}
              disabled={!speechSupported || !customSpeech.trim()}
              className="px-4 py-2 rounded-xl bg-[#1D1D1F] text-white text-[13px] font-semibold"
            >
              Speak
            </button>
          </div>
        </div>
      </div>

      {/* Alert History */}
      <div className="apple-card p-5 space-y-3">
        <h3 className="text-[15px] font-semibold">Recent Alert History</h3>
        {alertLogs.length === 0 ? (
          <div className="text-[13px] text-[#6E6E73]">No obstacle, water, or emergency alerts recorded yet.</div>
        ) : (
          <div className="divide-y divide-black/[0.05]">
            {alertLogs.map((l) => (
              <div key={l.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded-md bg-[#F5F5F7] text-[11px] font-semibold uppercase">
                    {l.category}
                  </span>
                  <span>{l.description}</span>
                </div>
                <span className="text-[12px] text-[#6E6E73] tabular-nums">
                  {new Date(l.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
