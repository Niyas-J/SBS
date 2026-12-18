/*
 * ============================================================================
 * SMART BLIND ASSISTANCE STICK - ARDUINO NANO FIRMWARE (v2.0.0)
 * USB Serial JSON Lines Gateway Protocol (115200 baud)
 * ============================================================================
 *
 * LIBRARIES REQUIRED (Install via Arduino Library Manager):
 *   1. TinyGPSPlus by Mikal Hart
 *   2. ArduinoJson by Benoit Blanchon (v7.x or v6.x)
 *
 * IMPORTANT PIN MAPPING NOTE:
 *   Legacy project documentation and earlier sketches contained conflicting pin
 *   assignments and referenced D0/D1 for GPS/GSM.
 *   On Arduino Nano (ATmega328P), D0 (RX) and D1 (TX) are hardwired to the
 *   onboard USB-Serial bridge (CH340/FT232RL). NEVER connect GPS or GSM to D0/D1
 *   when using the USB Serial Gateway.
 *
 *   Verify your physical jumper wiring against the configurable #define block
 *   below before flashing and enabling hardware control.
 */

#include <SoftwareSerial.h>
#include <TinyGPSPlus.h>
#include <ArduinoJson.h>

// ============================================================================
// CONFIGURABLE PIN MAPPING (Verified Non-Conflicting Arduino Nano Layout)
// ============================================================================
// D0 & D1 -> RESERVED STRICTLY FOR USB HARDWARE SERIAL (115200 baud)

#define PIN_US1_TRIG        2   // D2 -> Ultrasonic Sensor 1 Trigger
#define PIN_US1_ECHO        3   // D3 -> Ultrasonic Sensor 1 Echo
#define PIN_US2_TRIG        4   // D4 -> Ultrasonic Sensor 2 Trigger
#define PIN_US2_ECHO        5   // D5 -> Ultrasonic Sensor 2 Echo

#define PIN_RAIN_ANALOG     A0  // A0 -> Rain / Water Sensor Analog Output
#define PIN_RAIN_DIGITAL    6   // D6 -> Rain / Water Sensor Digital Output (optional)

#define PIN_BUZZER          7   // D7 -> Piezo Buzzer Signal
#define PIN_EMERGENCY_BTN   8   // D8 -> Emergency Push Button (INPUT_PULLUP, active LOW)

#define PIN_GPS_RX          9   // D9  <- Connect to NEO-6M TX
#define PIN_GPS_TX          10  // D10 -> Connect to NEO-6M RX
#define PIN_GSM_RX          11  // D11 <- Connect to SIM800L TX
#define PIN_GSM_TX          12  // D12 -> Connect to SIM800L RX

// Set to -1 if no physical voltage divider is wired to A1 so firmware does not
// emit fabricated battery measurements.
#define PIN_BATTERY_SENSE   -1  // Change to A1 when voltage divider is installed
#define BATTERY_DIVIDER_RATIO 2.0f

// Emergency phone number used ONLY for physical push-button emergencies
const char* EMERGENCY_PHONE = "+919876543210";

// ============================================================================
// SERIAL & MODULE OBJECTS
// ============================================================================
SoftwareSerial gpsSerial(PIN_GPS_RX, PIN_GPS_TX);
SoftwareSerial gsmSerial(PIN_GSM_RX, PIN_GSM_TX);
TinyGPSPlus gps;

// ============================================================================
// CONFIGURABLE RUNTIME THRESHOLDS & TIMING
// ============================================================================
const char* DEVICE_ID = "SBS-NANO-01";
const char* FW_VERSION = "2.0.0-usb";

int safeDistanceCm = 100;
int cautionDistanceCm = 50;
int rainAnalogThreshold = 550;
bool monitoringActive = true;

// Non-blocking timers (millis)
unsigned long lastTelemetryMs = 0;
unsigned long lastGpsReportMs = 0;
unsigned long lastGsmCheckMs = 0;
unsigned long lastBtnDebounceMs = 0;

const unsigned long TELEMETRY_INTERVAL_MS = 500;
const unsigned long GPS_REPORT_INTERVAL_MS = 2000;
const unsigned long GSM_CHECK_INTERVAL_MS = 10000;

// Non-blocking buzzer state
bool buzzerOverrideActive = false;
unsigned long buzzerOverrideEndMs = 0;
bool buzzerPinState = false;

// Emergency button debounce state
bool lastRawBtn = HIGH;
bool emergencyTriggered = false;

// GSM cached telemetry
bool gsmConnected = false;
bool gsmRegistered = false;
int gsmSignalCsq = -1;

// Incoming USB serial JSON line buffer
String usbRxBuffer = "";
unsigned long telemetrySeq = 0;

// ============================================================================
// HELPER: NON-BLOCKING ULTRASONIC MEASUREMENT
// ============================================================================
long readUltrasonicCm(int trigPin, int echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  // 20ms timeout (~340 cm max) keeps loop responsive and non-blocking
  unsigned long duration = pulseIn(echoPin, HIGH, 20000UL);
  if (duration == 0) {
    return -1; // Out of range / disconnected
  }
  return (long)(duration * 0.0343f / 2.0f);
}

// ============================================================================
// HELPER: SEND JSON LINE OVER USB SERIAL
// ============================================================================
void sendAck(const char* id, bool ok, const char* cmd, const char* message) {
  JsonDocument doc;
  doc["type"] = "ack";
  doc["id"] = id;
  doc["ok"] = ok;
  doc["cmd"] = cmd;
  doc["message"] = message;
  serializeJson(doc, Serial);
  Serial.println();
}

void sendDeviceStatus() {
  JsonDocument doc;
  doc["type"] = "device_status";
  doc["deviceId"] = DEVICE_ID;
  doc["firmware"] = FW_VERSION;
  doc["uptimeMs"] = millis();
  doc["monitoring"] = monitoringActive;
  JsonObject thresholds = doc["thresholds"].to<JsonObject>();
  thresholds["safeCm"] = safeDistanceCm;
  thresholds["cautionCm"] = cautionDistanceCm;
  thresholds["rainThreshold"] = rainAnalogThreshold;
  serializeJson(doc, Serial);
  Serial.println();
}

void sendGpsReport() {
  JsonDocument doc;
  doc["type"] = "gps";
  bool hasFix = gps.location.isValid() && gps.location.age() < 10000;
  if (hasFix) {
    doc["status"] = "acquired";
    doc["valid"] = true;
    doc["lat"] = gps.location.lat();
    doc["lng"] = gps.location.lng();
  } else if (gps.charsProcessed() > 10) {
    doc["status"] = "searching";
    doc["valid"] = false;
  } else {
    doc["status"] = "unavailable";
    doc["valid"] = false;
  }
  if (gps.satellites.isValid()) {
    doc["satellites"] = gps.satellites.value();
  }
  if (gps.hdop.isValid()) {
    doc["hdop"] = gps.hdop.hdop();
  }
  serializeJson(doc, Serial);
  Serial.println();
}

// ============================================================================
// HELPER: SIM800L AT COMMAND & STATUS (NON-BLOCKING BOUNDED WAIT)
// ============================================================================
String sendAtCommand(const char* cmd, unsigned long waitMs) {
  gsmSerial.listen();
  while (gsmSerial.available()) gsmSerial.read();
  gsmSerial.println(cmd);

  String resp = "";
  unsigned long start = millis();
  while (millis() - start < waitMs) {
    while (gsmSerial.available()) {
      char c = (char)gsmSerial.read();
      resp += c;
    }
  }
  // Immediately restore GPS listening so NMEA parsing stays active
  gpsSerial.listen();
  return resp;
}

void pollGsmStatus() {
  String atResp = sendAtCommand("AT", 300);
  gsmConnected = (atResp.indexOf("OK") != -1);

  if (gsmConnected) {
    String creg = sendAtCommand("AT+CREG?", 350);
    gsmRegistered = (creg.indexOf(",1") != -1 || creg.indexOf(",5") != -1);

    String csq = sendAtCommand("AT+CSQ", 350);
    int idx = csq.indexOf("+CSQ:");
    if (idx != -1) {
      int comma = csq.indexOf(',', idx);
      if (comma != -1) {
        int val = csq.substring(idx + 5, comma).toInt();
        gsmSignalCsq = (val >= 0 && val <= 31) ? val : -1;
      }
    }
  } else {
    gsmRegistered = false;
    gsmSignalCsq = -1;
  }

  JsonDocument doc;
  doc["type"] = "gsm";
  doc["connected"] = gsmConnected;
  doc["registered"] = gsmRegistered;
  if (gsmSignalCsq >= 0) {
    doc["signal"] = gsmSignalCsq;
  }
  serializeJson(doc, Serial);
  Serial.println();
}

// ============================================================================
// EMERGENCY WORKFLOW (REAL HARDWARE BUTTON ONLY - NEVER FOR SIMULATED CMDS)
// ============================================================================
void emitEmergencyStage(const char* stage, bool active, bool simulated, const char* smsStatus) {
  JsonDocument doc;
  doc["type"] = "emergency";
  doc["stage"] = stage;
  doc["active"] = active;
  doc["simulated"] = simulated;
  if (gps.location.isValid()) {
    doc["gpsValid"] = true;
    doc["lat"] = gps.location.lat();
    doc["lng"] = gps.location.lng();
  } else {
    doc["gpsValid"] = false;
  }
  doc["smsStatus"] = smsStatus;
  serializeJson(doc, Serial);
  Serial.println();
}

void handlePhysicalEmergency() {
  emitEmergencyStage("button_pressed", true, false, "Physical SOS button pressed");
  emitEmergencyStage("gps_requested", true, false, "Checking NEO-6M coordinates");
  emitEmergencyStage("gps_validated", true, false, gps.location.isValid() ? "Valid coordinates ready" : "GPS fix unavailable");

  if (!gsmConnected || !gsmRegistered) {
    emitEmergencyStage("sms_failed", true, false, "SIM800L not registered on cellular network");
    return;
  }

  emitEmergencyStage("sms_sending", true, false, "Dispatching SMS via SIM800L...");
  gsmSerial.listen();
  gsmSerial.println("AT+CMGF=1");
  delay(200);
  gsmSerial.print("AT+CMGS=\"");
  gsmSerial.print(EMERGENCY_PHONE);
  gsmSerial.println("\"");
  delay(300);
  gsmSerial.print("EMERGENCY ALERT: Smart Blind Assistance user needs help.");
  if (gps.location.isValid()) {
    gsmSerial.print(" Location: https://maps.google.com/?q=");
    gsmSerial.print(gps.location.lat(), 6);
    gsmSerial.print(",");
    gsmSerial.print(gps.location.lng(), 6);
  } else {
    gsmSerial.print(" GPS location currently unavailable.");
  }
  gsmSerial.write(26); // CTRL+Z

  String smsResp = "";
  unsigned long start = millis();
  while (millis() - start < 2500) {
    while (gsmSerial.available()) smsResp += (char)gsmSerial.read();
  }
  gpsSerial.listen();

  if (smsResp.indexOf("OK") != -1 || smsResp.indexOf("+CMGS:") != -1) {
    emitEmergencyStage("sms_sent", true, false, "SIM800L confirmed SMS transmission");
  } else {
    emitEmergencyStage("sms_failed", true, false, "No SMS delivery confirmation from SIM800L");
  }
}

// ============================================================================
// INCOMING USB COMMAND PROCESSOR
// ============================================================================
void handleIncomingCommandLine(const String& line) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, line);
  if (err) {
    JsonDocument alertDoc;
    alertDoc["type"] = "alert";
    alertDoc["source"] = "system";
    alertDoc["level"] = "warning";
    alertDoc["message"] = "Rejected malformed command JSON";
    serializeJson(alertDoc, Serial);
    Serial.println();
    return;
  }

  const char* id = doc["id"] | "";
  const char* cmd = doc["cmd"] | "";
  if (strlen(id) == 0 || strlen(cmd) == 0) {
    return;
  }

  if (strcmp(cmd, "PING") == 0) {
    sendAck(id, true, cmd, "PONG from Arduino Nano");
  } else if (strcmp(cmd, "GET_STATUS") == 0) {
    sendDeviceStatus();
    sendGpsReport();
    sendAck(id, true, cmd, "Device status reported");
  } else if (strcmp(cmd, "REQUEST_GPS") == 0) {
    sendGpsReport();
    sendAck(id, true, cmd, "GPS status emitted");
  } else if (strcmp(cmd, "BUZZER_TEST") == 0) {
    int freq = doc["params"]["frequencyHz"] | 2400;
    int dur = doc["params"]["durationMs"] | 500;
    buzzerOverrideActive = true;
    buzzerOverrideEndMs = millis() + (unsigned long)dur;
    tone(PIN_BUZZER, freq, dur);
    sendAck(id, true, cmd, "Buzzer test pulse triggered");
  } else if (strcmp(cmd, "SET_THRESHOLD") == 0) {
    if (!doc["params"]["safeCm"].isNull()) safeDistanceCm = doc["params"]["safeCm"];
    if (!doc["params"]["cautionCm"].isNull()) cautionDistanceCm = doc["params"]["cautionCm"];
    if (!doc["params"]["rainThreshold"].isNull()) rainAnalogThreshold = doc["params"]["rainThreshold"];
    sendAck(id, true, cmd, "Thresholds updated on controller");
  } else if (strcmp(cmd, "SET_MONITORING") == 0) {
    monitoringActive = doc["params"]["active"] | true;
    sendAck(id, true, cmd, monitoringActive ? "Monitoring enabled" : "Monitoring paused");
  } else if (strcmp(cmd, "EMERGENCY_TEST") == 0) {
    // NEVER send a real SMS for EMERGENCY_TEST
    emitEmergencyStage("sms_sent", false, true, "Simulated controller emergency test (NO real SMS sent)");
    sendAck(id, true, cmd, "Simulated emergency test completed without real SMS");
  } else {
    sendAck(id, false, cmd, "Unknown command");
  }
}

void pollUsbSerial() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n') {
      usbRxBuffer.trim();
      if (usbRxBuffer.length() > 0) {
        handleIncomingCommandLine(usbRxBuffer);
      }
      usbRxBuffer = "";
    } else if (c != '\r') {
      if (usbRxBuffer.length() < 256) {
        usbRxBuffer += c;
      }
    }
  }
}

// ============================================================================
// SETUP & NON-BLOCKING MAIN LOOP
// ============================================================================
void setup() {
  Serial.begin(115200);

  pinMode(PIN_US1_TRIG, OUTPUT);
  pinMode(PIN_US1_ECHO, INPUT);
  pinMode(PIN_US2_TRIG, OUTPUT);
  pinMode(PIN_US2_ECHO, INPUT);
  pinMode(PIN_RAIN_DIGITAL, INPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_EMERGENCY_BTN, INPUT_PULLUP);

  gpsSerial.begin(9600);
  gsmSerial.begin(9600);
  gpsSerial.listen();

  sendDeviceStatus();
}

void loop() {
  // 1. Feed GPS parser continuously without blocking
  while (gpsSerial.available() > 0) {
    gps.encode(gpsSerial.read());
  }

  // 2. Process incoming USB JSON commands
  pollUsbSerial();

  unsigned long now = millis();

  // 3. Debounced Emergency Button Check
  bool rawBtn = digitalRead(PIN_EMERGENCY_BTN);
  if (rawBtn != lastRawBtn) {
    lastBtnDebounceMs = now;
    lastRawBtn = rawBtn;
  }
  if ((now - lastBtnDebounceMs) > 50) {
    if (rawBtn == LOW && !emergencyTriggered) {
      emergencyTriggered = true;
      handlePhysicalEmergency();
    } else if (rawBtn == HIGH && emergencyTriggered) {
      emergencyTriggered = false;
      emitEmergencyStage("cleared", false, false, "Emergency button released");
    }
  }

  // 4. Release buzzer override timer
  if (buzzerOverrideActive && now >= buzzerOverrideEndMs) {
    buzzerOverrideActive = false;
  }

  // 5. Periodic Non-Blocking Telemetry (keeps obstacle detection active during GPS acquisition!)
  if (monitoringActive && (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS)) {
    lastTelemetryMs = now;

    long us1 = readUltrasonicCm(PIN_US1_TRIG, PIN_US1_ECHO);
    long us2 = readUltrasonicCm(PIN_US2_TRIG, PIN_US2_ECHO);
    int rainRaw = analogRead(PIN_RAIN_ANALOG);
    bool isWet = (rainRaw <= rainAnalogThreshold);

    bool dangerObstacle = ((us1 > 0 && us1 < cautionDistanceCm) || (us2 > 0 && us2 < cautionDistanceCm));
    if (!buzzerOverrideActive) {
      if (dangerObstacle || isWet || emergencyTriggered) {
        tone(PIN_BUZZER, dangerObstacle ? 2800 : 1800, 120);
        buzzerPinState = true;
      } else {
        noTone(PIN_BUZZER);
        buzzerPinState = false;
      }
    }

    JsonDocument doc;
    doc["type"] = "telemetry";
    doc["seq"] = ++telemetrySeq;
    doc["ts"] = now;

    if (us1 >= 0) doc["us1"] = us1; else doc["us1"] = nullptr;
    if (us2 >= 0) doc["us2"] = us2; else doc["us2"] = nullptr;

    JsonObject rainObj = doc["rain"].to<JsonObject>();
    rainObj["wet"] = isWet;
    rainObj["raw"] = rainRaw;

    doc["emergency"] = emergencyTriggered;
    doc["buzzer"] = buzzerPinState || buzzerOverrideActive;

    if (PIN_BATTERY_SENSE >= 0) {
      int rawBat = analogRead(PIN_BATTERY_SENSE);
      float voltage = (rawBat / 1023.0f) * 5.0f * BATTERY_DIVIDER_RATIO;
      int pct = constrain((int)(((voltage - 3.2f) / 1.0f) * 100.0f), 0, 100);
      JsonObject bat = doc["battery"].to<JsonObject>();
      bat["voltage"] = serialized(String(voltage, 2));
      bat["percent"] = pct;
    }

    serializeJson(doc, Serial);
    Serial.println();
  }

  // 6. Periodic GPS & GSM Reports
  if (now - lastGpsReportMs >= GPS_REPORT_INTERVAL_MS) {
    lastGpsReportMs = now;
    sendGpsReport();
  }

  if (now - lastGsmCheckMs >= GSM_CHECK_INTERVAL_MS) {
    lastGsmCheckMs = now;
    pollGsmStatus();
  }
}
