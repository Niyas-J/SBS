# Smart Blind Assistance — IoT Command Centre & USB Serial Gateway

A production-ready assistive IoT monitoring and diagnostic command centre connecting an **Arduino Nano** over **Windows USB Serial** (`115200` baud JSON Lines) to a **Node.js + Express + Socket.IO + SQLite** gateway and an **Apple-inspired React + TypeScript** web dashboard.

> **Safety Notice:** This application is an assistive monitoring tool and is **not** a certified replacement for independent mobility aids, white-cane training, or emergency services.

---

## System Architecture

```text
Physical Sensors (HC-SR04 x2, Rain Sensor, Button, Buzzer, NEO-6M GPS, SIM800L GSM)
        │
        ▼
Arduino Nano (ATmega328P) — Hardware Serial (USB 115200 baud, D0/D1 reserved)
        │
        ▼
Windows 11 USB Cable (COM Port)
        │
        ▼
Node.js SerialManager (node-serialport + JSON Lines validator + Command ACK queue)
        │
        ├──► SQLite Database (server/data/sbs.db)
        └──► Express REST API + Socket.IO Real-Time Stream
                  │
                  ▼
       React + TypeScript Dashboard (Demo Mode & Live Hardware Mode isolated)
```

---

## Quick Start (Windows 11)

### 1. Install Dependencies
```powershell
npm install
npm --prefix server install
npm --prefix client install
```

### 2. Run Development Mode (Backend + Frontend)
```powershell
npm run dev
```
- **Frontend Dashboard:** http://localhost:5173
- **Backend API & Socket.IO:** http://localhost:4000

### 3. Run Hardware-Independent Automated Tests
```powershell
npm test
```

### 4. Production Build & Start
```powershell
npm run build
npm start
```

---

## Documentation Index

- [USB Serial JSON Lines Protocol](docs/SERIAL_PROTOCOL.md)
- [Backend REST & Socket.IO API](docs/API.md)
- [Arduino Nano Wiring & Pin Reconciliation](docs/ARDUINO_INTEGRATION.md)
- [Sample Sensor Data](docs/SAMPLE_DATA.json)
