import React, { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/OverviewPage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { HardwareConnectionsPage } from './pages/HardwareConnectionsPage';
import { GpsTrackingPage } from './pages/GpsTrackingPage';
import { EmergencyCentrePage } from './pages/EmergencyCentrePage';
import { AudioAlertsPage } from './pages/AudioAlertsPage';
import { SensorDiagnosticsPage } from './pages/SensorDiagnosticsPage';
import { CommunicationCentrePage } from './pages/CommunicationCentrePage';
import { DeviceConfigPage } from './pages/DeviceConfigPage';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { api, isCloudPreviewMode } from './services/api';
import { cloudDemoStore } from './services/cloudFallback';
import type {
  ActivityLogRecord,
  CommandCentreSnapshot,
  NavSectionId,
  OperatingMode,
} from './types/protocol';

export function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('overview');
  const [snapshot, setSnapshot] = useState<CommandCentreSnapshot | null>(null);
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    let unsubCloud: (() => void) | null = null;
    let socket: Socket | null = null;

    api
      .getState()
      .then((snap) => {
        if (!mounted) return;
        setSnapshot(snap);
        if (isCloudPreviewMode()) {
          setLogs(cloudDemoStore.getLogs());
          unsubCloud = cloudDemoStore.subscribe((nextSnap) => {
            if (mounted) setSnapshot(nextSnap);
          });
        } else {
          api
            .getLogs()
            .then((res) => {
              if (mounted) setLogs(res.logs);
            })
            .catch(() => {});

          socket = io('/', { transports: ['websocket', 'polling'] });
          socket.on('connect', () => setSocketConnected(true));
          socket.on('disconnect', () => setSocketConnected(false));
          socket.on('snapshot', (nextSnap: CommandCentreSnapshot) => {
            if (mounted) setSnapshot(nextSnap);
          });
          socket.on('activity', (item: ActivityLogRecord) => {
            if (mounted) {
              setLogs((prev) => [item, ...prev].slice(0, 200));
            }
          });
        }
      })
      .catch((err) => {
        if (mounted) setLoadError(err instanceof Error ? err.message : 'Failed to reach backend');
      });

    return () => {
      mounted = false;
      unsubCloud?.();
      socket?.disconnect();
    };
  }, []);

  const handleToggleMode = async (newMode: OperatingMode) => {
    try {
      const next = await api.setMode(newMode);
      setSnapshot(next);
    } catch {
      // Ignore transient errors
    }
  };

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-6">
        <div className="apple-card p-8 max-w-md w-full text-center space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center mx-auto">
            <span className="w-3 h-3 rounded-full bg-[#0071E3] animate-ping" />
          </div>
          <h1 className="text-[18px] font-semibold">Smart Blind Assistance Command Centre</h1>
          <p className="text-[13px] text-[#6E6E73]">
            {loadError
              ? `Unable to reach backend gateway: ${loadError}`
              : 'Connecting to Node.js IoT Gateway & Socket.IO stream...'}
          </p>
        </div>
      </div>
    );
  }

  const activeTelemetry = snapshot.mode === 'demo' ? snapshot.demo : snapshot.live;

  return (
    <Layout
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      mode={snapshot.mode}
      onToggleMode={handleToggleMode}
      telemetry={activeTelemetry}
      serial={snapshot.serial}
      socketConnected={socketConnected}
    >
      {activeNav === 'overview' && (
        <OverviewPage
          mode={snapshot.mode}
          telemetry={activeTelemetry}
          serial={snapshot.serial}
          config={snapshot.config}
          onNavigate={setActiveNav}
        />
      )}
      {activeNav === 'live-monitoring' && (
        <LiveMonitoringPage telemetry={activeTelemetry} config={snapshot.config} />
      )}
      {activeNav === 'hardware-connections' && (
        <HardwareConnectionsPage
          serial={snapshot.serial}
          telemetry={activeTelemetry}
          config={snapshot.config}
          consoleEntries={snapshot.console}
        />
      )}
      {activeNav === 'gps-tracking' && <GpsTrackingPage telemetry={activeTelemetry} />}
      {activeNav === 'emergency-centre' && (
        <EmergencyCentrePage
          mode={snapshot.mode}
          telemetry={activeTelemetry}
          config={snapshot.config}
          emergencies={snapshot.emergencies}
        />
      )}
      {activeNav === 'audio-alerts' && (
        <AudioAlertsPage telemetry={activeTelemetry} config={snapshot.config} logs={logs} />
      )}
      {activeNav === 'sensor-diagnostics' && (
        <SensorDiagnosticsPage diagnostics={snapshot.diagnostics} onNavigate={setActiveNav} />
      )}
      {activeNav === 'communication-centre' && (
        <CommunicationCentrePage telemetry={activeTelemetry} consoleEntries={snapshot.console} />
      )}
      {activeNav === 'device-configuration' && <DeviceConfigPage config={snapshot.config} />}
      {activeNav === 'activity-logs' && <ActivityLogsPage initialLogs={logs} />}
      {activeNav === 'settings' && (
        <SettingsPage
          mode={snapshot.mode}
          onToggleMode={handleToggleMode}
          demo={snapshot.demo}
          config={snapshot.config}
        />
      )}
    </Layout>
  );
}

export default App;
