import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { DatabaseService } from './db/database.js';
import { SerialManager } from './serial/SerialManager.js';
import { CommandCentreService } from './services/CommandCentreService.js';
import { createApiRouter } from './routes/api.js';
import type { OperatingMode } from './types/protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');
dotenv.config({ path: fs.existsSync(rootEnvPath) ? rootEnvPath : undefined });

const PORT = Number(process.env.PORT ?? 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const DEFAULT_MODE: OperatingMode = process.env.DEFAULT_MODE === 'live' ? 'live' : 'demo';
const DB_PATH = process.env.DB_PATH
  ? path.resolve(__dirname, '..', process.env.DB_PATH)
  : path.resolve(__dirname, '../data/sbs.db');
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE ?? '1234';

export function createAppServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: [CORS_ORIGIN, 'http://127.0.0.1:5173', 'http://localhost:4000'],
      methods: ['GET', 'POST', 'PUT'],
    },
  });

  const db = new DatabaseService(DB_PATH);
  const serialManager = new SerialManager();
  const service = new CommandCentreService(db, serialManager, DEFAULT_MODE);

  app.use(cors({ origin: [CORS_ORIGIN, 'http://127.0.0.1:5173', 'http://localhost:4000'] }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createApiRouter(service, db, ADMIN_PASSCODE));

  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistPath, 'index.html'));
    });
  }

  io.on('connection', (socket) => {
    socket.emit('snapshot', service.getSnapshot());
  });

  service.on('snapshot', (snapshot) => {
    io.emit('snapshot', snapshot);
  });
  service.on('console', (entry) => {
    io.emit('console', entry);
  });
  service.on('emergency', (event) => {
    io.emit('emergency', event);
  });
  service.on('activity', (activity) => {
    io.emit('activity', activity);
  });

  return { app, server, io, db, serialManager, service };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { server, service, serialManager, db } = createAppServer();
  server.listen(PORT, () => {
    console.log(`[SBS Backend] Smart Blind Assistance Command Centre running on http://localhost:${PORT}`);
    console.log(`[SBS Backend] Operating Mode: ${service.getMode().toUpperCase()}`);
  });

  const shutdown = async () => {
    service.shutdown();
    await serialManager.disconnect().catch(() => {});
    db.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
