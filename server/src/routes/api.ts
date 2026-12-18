import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { CommandCentreService } from '../services/CommandCentreService.js';
import { DatabaseService } from '../db/database.js';
import {
  OutgoingCommandNameSchema,
  type LogCategory,
  type LogSeverity,
  type OperatingMode,
} from '../types/protocol.js';

export function createApiRouter(
  service: CommandCentreService,
  db: DatabaseService,
  adminPasscode: string,
): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: service.getMode(),
      serial: service.getSnapshot().serial,
      serverTime: new Date().toISOString(),
    });
  });

  router.get('/state', (_req: Request, res: Response) => {
    res.json(service.getSnapshot());
  });

  router.post('/mode', (req: Request, res: Response) => {
    const schema = z.object({ mode: z.enum(['demo', 'live']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid mode. Expected "demo" or "live".' });
      return;
    }
    const snapshot = service.setMode(parsed.data.mode);
    res.json(snapshot);
  });

  router.get('/serial/ports', async (_req: Request, res: Response) => {
    try {
      const ports = await service.listPorts();
      res.json({ ports });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list Windows COM ports',
      });
    }
  });

  router.post('/serial/connect', async (req: Request, res: Response) => {
    const schema = z.object({
      port: z.string().min(1),
      baudRate: z.number().int().positive().optional(),
      autoReconnect: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid serial connection parameters.' });
      return;
    }
    try {
      const status = await service.connectSerial(
        parsed.data.port,
        parsed.data.baudRate,
        parsed.data.autoReconnect ?? true,
      );
      res.json({ status });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to open serial port',
      });
    }
  });

  router.post('/serial/disconnect', async (_req: Request, res: Response) => {
    try {
      const status = await service.disconnectSerial();
      res.json({ status });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to disconnect serial port',
      });
    }
  });

  router.post('/serial/reconnect', async (_req: Request, res: Response) => {
    try {
      const status = await service.reconnectSerial();
      res.json({ status });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to reconnect serial port',
      });
    }
  });

  router.post('/serial/command', async (req: Request, res: Response) => {
    const schema = z.object({
      cmd: OutgoingCommandNameSchema,
      params: z.record(z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Unsupported command. Allowed: PING, GET_STATUS, REQUEST_GPS, BUZZER_TEST, SET_THRESHOLD, SET_MONITORING, EMERGENCY_TEST',
      });
      return;
    }
    try {
      const result = await service.sendSerialCommand(parsed.data.cmd, parsed.data.params);
      res.json({ result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Command transmission failed',
      });
    }
  });

  router.post('/simulation/update', (req: Request, res: Response) => {
    const schema = z.object({
      autoDrift: z.boolean().optional(),
      us1DistanceCm: z.number().min(2).max(400).optional(),
      us2DistanceCm: z.number().min(2).max(400).optional(),
      rainWet: z.boolean().optional(),
      rainAnalog: z.number().min(0).max(1023).optional(),
      gpsStatus: z.enum(['unavailable', 'searching', 'connected', 'acquired']).optional(),
      gpsLat: z.number().min(-90).max(90).optional(),
      gpsLng: z.number().min(-180).max(180).optional(),
      gpsSatellites: z.number().min(0).max(32).optional(),
      gsmConnected: z.boolean().optional(),
      gsmRegistered: z.boolean().optional(),
      gsmSignal: z.number().min(0).max(31).optional(),
      batteryVoltage: z.number().min(2.5).max(5).optional(),
      batteryPercent: z.number().min(0).max(100).optional(),
      batteryCharging: z.boolean().optional(),
      buzzerActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulation parameters.' });
      return;
    }
    const state = service.updateSimulation(parsed.data);
    res.json({ state });
  });

  router.post('/simulation/emergency', (_req: Request, res: Response) => {
    const event = service.triggerSimulationEmergency();
    res.json({ event });
  });

  router.post('/simulation/emergency/clear', (_req: Request, res: Response) => {
    service.clearSimulationEmergency();
    res.json({ ok: true });
  });

  router.post('/simulation/reset', (_req: Request, res: Response) => {
    const state = service.resetSimulation();
    res.json({ state });
  });

  router.get('/config', (_req: Request, res: Response) => {
    res.json({ config: service.getMaskedConfig() });
  });

  router.put('/config', (req: Request, res: Response) => {
    const config = service.updateConfig(req.body ?? {});
    res.json({ config });
  });

  router.post('/admin/verify', (req: Request, res: Response) => {
    const passcode = String((req.body as { passcode?: string })?.passcode ?? '');
    if (passcode === adminPasscode) {
      res.json({ authorized: true });
    } else {
      res.status(401).json({ authorized: false, error: 'Invalid administrator passcode' });
    }
  });

  router.get('/emergencies', (_req: Request, res: Response) => {
    res.json({ emergencies: db.getEmergencyEvents(100) });
  });

  router.post('/emergencies/:id/acknowledge', (req: Request, res: Response) => {
    const updated = service.acknowledgeEmergency(String(req.params.id));
    if (!updated) {
      res.status(404).json({ error: 'Emergency event not found' });
      return;
    }
    res.json({ event: updated });
  });

  router.get('/sms-logs', (_req: Request, res: Response) => {
    res.json({ logs: db.getSmsLogs(100) });
  });

  router.get('/logs', (req: Request, res: Response) => {
    const mode = req.query.mode as OperatingMode | undefined;
    const category = req.query.category as LogCategory | undefined;
    const severity = req.query.severity as LogSeverity | undefined;
    const search = req.query.search as string | undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 200;
    const logs = db.getActivityLogs({ mode, category, severity, search, limit });
    res.json({ logs });
  });

  router.get('/logs/export', (req: Request, res: Response) => {
    const mode = req.query.mode as OperatingMode | undefined;
    const logs = db.getActivityLogs({ mode, limit: 1000 });
    const header = 'id,timestamp,mode,category,severity,deviceStatus,description\n';
    const rows = logs
      .map((l) =>
        [
          l.id,
          l.timestamp,
          l.mode,
          l.category,
          l.severity,
          l.deviceStatus,
          `"${String(l.description).replace(/"/g, '""')}"`,
        ].join(','),
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="sbs-activity-logs.csv"');
    res.send(header + rows);
  });

  router.post('/diagnostics/run', async (req: Request, res: Response) => {
    const component = (req.body as { component?: string })?.component;
    const diagnostics = await service.runDiagnostics(component);
    res.json({ diagnostics });
  });

  router.get('/reports/export', (_req: Request, res: Response) => {
    const snapshot = service.getSnapshot();
    const report = {
      generatedAt: new Date().toISOString(),
      safetyNotice:
        'Smart Blind Assistance IoT Command Centre is an assistive monitoring tool and NOT a certified replacement for independent mobility aids or emergency services.',
      mode: snapshot.mode,
      serialGateway: snapshot.serial,
      activeTelemetry: snapshot.mode === 'demo' ? snapshot.demo : snapshot.live,
      diagnostics: snapshot.diagnostics,
      recentEmergencies: snapshot.emergencies.slice(0, 20),
      recentActivity: db.getActivityLogs({ limit: 50 }),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="sbs-diagnostic-report.json"');
    res.send(JSON.stringify(report, null, 2));
  });

  return router;
}
