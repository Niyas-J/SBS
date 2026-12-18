import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Cable,
  ChevronLeft,
  ChevronRight,
  Cpu,
  LayoutDashboard,
  MapPin,
  Menu,
  Radio,
  ScrollText,
  Settings,
  ShieldAlert,
  Sliders,
  Stethoscope,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { NavSectionId, OperatingMode, SerialGatewayStatus, TelemetryState } from '../types/protocol';

interface LayoutProps {
  activeNav: NavSectionId;
  onSelectNav: (id: NavSectionId) => void;
  mode: OperatingMode;
  onToggleMode: (mode: OperatingMode) => void;
  telemetry: TelemetryState;
  serial: SerialGatewayStatus;
  socketConnected: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live-monitoring', label: 'Live Monitoring', icon: Activity },
  { id: 'hardware-connections', label: 'Hardware Connections', icon: Cable },
  { id: 'gps-tracking', label: 'GPS Tracking', icon: MapPin },
  { id: 'emergency-centre', label: 'Emergency Centre', icon: ShieldAlert },
  { id: 'audio-alerts', label: 'Audio & Alerts', icon: Volume2 },
  { id: 'sensor-diagnostics', label: 'Sensor Diagnostics', icon: Stethoscope },
  { id: 'communication-centre', label: 'Communication Centre', icon: Radio },
  { id: 'device-configuration', label: 'Device Configuration', icon: Sliders },
  { id: 'activity-logs', label: 'Activity Logs', icon: ScrollText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Layout: React.FC<LayoutProps> = ({
  activeNav,
  onSelectNav,
  mode,
  onToggleMode,
  telemetry,
  serial,
  socketConnected,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDemo = mode === 'demo';
  const currentTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Overview';

  const renderNavList = (onItemClick?: () => void) => (
    <nav className="flex-1 space-y-1 px-2.5 py-3 overflow-y-auto">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeNav === item.id;
        const isEmergencyBadge = item.id === 'emergency-centre' && telemetry.emergencyActive;
        return (
          <button
            key={item.id}
            onClick={() => {
              onSelectNav(item.id);
              onItemClick?.();
            }}
            title={collapsed ? item.label : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all ${
              active
                ? 'bg-[#0071E3] text-white shadow-sm'
                : 'text-[#1D1D1F]/75 hover:bg-black/[0.045] hover:text-[#1D1DF]'
            }`}
          >
            <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-white' : 'text-[#6E6E73]'}`} />
            {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
            {!collapsed && isEmergencyBadge && (
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-black/[0.07] transition-all duration-200 sticky top-0 h-screen ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-black/[0.06]">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#1D1D1F] text-white flex items-center justify-center shrink-0">
                <Cpu className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold tracking-tight truncate">Smart Blind Stick</div>
                <div className="text-[11px] text-[#6E6E73] truncate">IoT Command Centre</div>
              </div>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded-lg hover:bg-black/[0.05] text-[#6E6E73] ml-auto"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderNavList()}

        <div className="p-3 border-t border-black/[0.06]">
          {!collapsed ? (
            <div className="rounded-xl bg-[#F5F5F7] p-3 text-[11px] text-[#6E6E73] leading-relaxed">
              Assistive monitoring console. Not a certified replacement for independent mobility aids or emergency services.
            </div>
          ) : (
            <div className="flex justify-center">
              <Bell className="w-4 h-4 text-[#6E6E73]" />
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/30 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 h-16 border-b border-black/[0.06]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#1D1D1F] text-white flex items-center justify-center">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[13px] font-semibold">Smart Blind Stick</div>
                  <div className="text-[11px] text-[#6E6E73]">IoT Command Centre</div>
                </div>
              </div>
              <button onClick={() => setMobileOpen(false)} className="p-1.5 rounded-lg hover:bg-black/5">
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavList(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-black/[0.07] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-black/[0.05]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[17px] sm:text-[19px] font-semibold tracking-tight truncate">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Mode Switcher Pill */}
            <div className="inline-flex items-center bg-[#F5F5F7] p-1 rounded-full border border-black/[0.06]">
              <button
                onClick={() => onToggleMode('demo')}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-all ${
                  isDemo
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                DEMO MODE
              </button>
              <button
                onClick={() => onToggleMode('live')}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-all ${
                  !isDemo
                    ? 'bg-[#0071E3] text-white shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                LIVE HARDWARE
              </button>
            </div>

            {/* Hardware Connection Status Pill */}
            <button
              onClick={() => onSelectNav('hardware-connections')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors ${
                serial.connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-[#F5F5F7] text-[#6E6E73] border-black/[0.07] hover:bg-black/[0.05]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  serial.connected ? 'bg-emerald-500' : 'bg-gray-400'
                }`}
              />
              {serial.connected ? `USB: ${serial.port}` : 'USB: Disconnected'}
            </button>

            {/* Backend Socket Status */}
            <div
              title={socketConnected ? 'Real-time Socket.IO Connected' : 'Socket.IO Disconnected'}
              className={`p-2 rounded-full border ${
                socketConnected
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-600'
              }`}
            >
              {socketConnected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            </div>
          </div>
        </header>

        {/* Persistent Status Banners */}
        <div className="px-4 sm:px-6 pt-3 space-y-2">
          {isDemo && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px]">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-bold tracking-wide">
                  DEMO MODE
                </span>
                <span>
                  Displaying isolated simulated sensor telemetry. Live hardware readings are completely separated and never mixed.
                </span>
              </div>
              <button
                onClick={() => onSelectNav('settings')}
                className="text-[12px] font-semibold text-amber-800 underline underline-offset-2 hover:text-amber-950"
              >
                Simulation Controls
              </button>
            </div>
          )}

          {!isDemo && !serial.connected && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-[13px]">
              <div className="flex items-center gap-2">
                <Cable className="w-4 h-4 text-[#0071E3] shrink-0" />
                <span>
                  <strong>LIVE HARDWARE MODE</strong> — No Arduino Nano connected on USB Serial. Connect a Windows COM port in Hardware Connections to stream live data.
                </span>
              </div>
              <button
                onClick={() => onSelectNav('hardware-connections')}
                className="px-3 py-1 rounded-full bg-[#0071E3] text-white text-[12px] font-medium hover:bg-[#0062C4]"
              >
                Open USB Gateway
              </button>
            </div>
          )}

          {!isDemo && serial.connected && telemetry.isStale && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px]">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Stale Data Warning:</strong> Connected to {serial.port}, but the Arduino Nano has not sent a valid telemetry frame recently.
              </span>
            </div>
          )}

          {telemetry.emergencyActive && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-red-600 text-white text-[13.5px] shadow-sm">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 animate-pulse" />
                <span>
                  <strong>EMERGENCY ALERT ACTIVE</strong> — Stage: {telemetry.emergencyStage.replace(/_/g, ' ').toUpperCase()}
                  {isDemo ? ' (SIMULATED)' : ''}
                </span>
              </div>
              <button
                onClick={() => onSelectNav('emergency-centre')}
                className="px-3 py-1 rounded-full bg-white text-red-700 text-[12px] font-semibold hover:bg-red-50"
              >
                Manage Emergency
              </button>
            </div>
          )}
        </div>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
