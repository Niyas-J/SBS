/*
 * ============================================================================
 * SMART BLIND ASSISTANCE STICK - ARDUINO NANO FIRMWARE (v2.1.1)
 * USB Serial JSON Lines Gateway Protocol (115200 baud)
 * Optimized for ATmega328P (30KB Flash / 2KB SRAM)
 * ============================================================================
 *
 * LIBRARIES REQUIRED:
 *   1. TinyGPSPlus by Mikal Hart
 *   2. ArduinoJson by Benoit Blanchon (v7.x)
 *
 * PIN MAPPING:
 *   D0 / D1 -> RESERVED STRICTLY FOR USB HARDWARE SERIAL (115200 baud)
 */

#include <SoftwareSerial.h>
#include <TinyGPSPlus.h>
#include <ArduinoJson.h>

// ============================================================================
// CONFIGURABLE PIN MAPPING (Verified Non-Conflicting Arduino Nano Layout)
// ============================================================================
#define PIN_US1_TRIG        2   // D2 -> Ultrasonic Sensor 1 Trigger
#define PIN_US1_ECHO        3   // D3 -> Ultrasonic Sensor 1 Echo
#define PIN_US2_TRIG        4   // D4 -> Ultrasonic Sensor 2 Trigger
#define PIN_US2_ECHO        5   // D5 -> Ultrasonic Sensor 2 Echo

#define PIN_RAIN_ANALOG     A0  // A0 -> Rain / Water Sensor Analog Output
#define PIN_RAIN_DIGITAL    6   // D6 -> Rain / Water Sensor Digital Output

#define PIN_BUZZER          7   // D7 -> Piezo Buzzer Signal
#define PIN_EMERGENCY_BTN   8   // D8 -> Emergency Push Button (INPUT_PULLUP, active LOW)

#define PIN_GPS_RX          9   // D9  <- Connect to NEO-6M TX
#define PIN_GPS_TX          10  // D10 -> Connect to NEO-6M RX
#define PIN_GSM_RX          11  // D11 <- Connect to SIM800L TX
#define PIN_GSM_TX          12  // D12 -> Connect to SIM800L RX

// Set to -1 if no physical voltage divider is wired to A1
#define PIN_BATTERY_SENSE   -1
#define BATTERY_DIVIDER_RATIO 2.0f

// Primary recipient for physical emergency & critical sensor SMS alerts
char emergencyPhone[20] = "+918217469646";

// ============================================================================
// SERIAL & MODULE OBJECTS
// ============================================================================
SoftwareSerial gpsSerial(PIN_GPS_RX, PIN_GPS_TX);
SoftwareSerial gsmSerial(PIN_GSM_RX, PIN_GSM_TX);
TinyGPSPlus gps;

// ============================================================================
// CONFIGURABLE RUNTIME THRESHOLDS & TIMING
// ============================================================================
int safeDistanceCm = 100;
int cautionDistanceCm = 50;
int rainAnalogThreshold = 550;
bool monitoringActive = true;
bool smsAlertsEnabled = true;

unsigned long lastTelemetryMs = 0;
unsigned long lastGpsReportMs = 0;
unsigned long lastGsmCheckMs = 0;
unsigned long lastBtnDebounceMs = 0;
unsigned long lastObstacleSmsMs = 0;
unsigned long lastWaterSmsMs = 0;

const unsigned long TELEMETRY_INTERVAL_MS = 500;
const unsigned long GPS_REPORT_INTERVAL_MS = 2000;
const unsigned long GSM_CHECK_INTERVAL_MS = 10000;
const unsigned long ALERT_SMS_COOLDOWN_MS = 60000UL;

bool buzzerOverrideActive = false;
unsigned long buzzerOverrideEndMs = 0;
bool buzzerPinState = false;

bool lastRawBtn = HIGH;
bool emergencyTriggered = false;

bool gsmConnected = false;
bool gsmRegistered = false;
int gsmSignalCsq = -1;

char usbRxBuffer[160];
uint8_t usbRxLen = 0;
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

  unsigned long duration = pulseIn(echoPin, HIGH, 20000UL);
  if (duration == 0) {
    return -1;
  }
  return (long)(duration * 0.0343f / 2.0f);
}

// ============================================================================
// LOW-RAM JSON LINES EMITTERS (FLASH-BACKED WITH F())
// ============================================================================
void sendAck(const char* id, bool ok, const char* cmd, const __FlashStringHelper* message) {
  Serial.print(F("{\"type\":\"ack\",\"id\":\""));
  Serial.print(id);
  Serial.print(F("\",\"ok\":"));
  Serial.print(ok ? F("true") : F("false"));
  Serial.print(F(",\"cmd\":\""));
  Serial.print(cmd);
  Serial.print(F("\",\"message\":\""));
  Serial.print(message);
  Serial.println(F("\"}"));
}

void sendAlert(const __FlashStringHelper* source, const __FlashStringHelper* level, const __FlashStringHelper* message) {
  Serial.print(F("{\"type\":\"alert\",\"source\":\""));
  Serial.print(source);
  Serial.print(F("\",\"level\":\""));
  Serial.print(level);
  Serial.print(F("\",\"message\":\""));
  Serial.print(message);
  Serial.println(F("\"}"));
}

void sendDeviceStatus() {
  Serial.print(F("{\"type\":\"device_status\",\"deviceId\":\"SBS-NANO-01\",\"firmware\":\"2.1.1-usb\",\"uptimeMs\":"));
  Serial.print(millis());
  Serial.print(F(",\"monitoring\":"));
  Serial.print(monitoringActive ? F("true") : F("false"));
  Serial.print(F(",\"thresholds\":{\"safeCm\":"));
  Serial.print(safeDistanceCm);
  Serial.print(F(",\"cautionCm\":"));
  Serial.print(cautionDistanceCm);
  Serial.print(F(",\"rainThreshold\":"));
  Serial.print(rainAnalogThreshold);
  Serial.println(F("}}"));
}

void sendGpsReport() {
  bool hasFix = gps.location.isValid() && gps.location.age() < 10000;
  Serial.print(F("{\"type\":\"gps\",\"status\":\""));
  if (hasFix) {
    Serial.print(F("acquired\",\"valid\":true,\"lat\":"));
    Serial.print(gps.location.lat(), 6);
    Serial.print(F(",\"lng\":"));
    Serial.print(gps.location.lng(), 6);
  } else if (gps.charsProcessed() > 10) {
    Serial.print(F("searching\",\"valid\":false"));
  } else {
    Serial.print(F("unavailable\",\"valid\":false"));
  }
  if (gps.satellites.isValid()) {
    Serial.print(F(",\"satellites\":"));
    Serial.print(gps.satellites.value());
  }
  if (gps.hdop.isValid()) {
    Serial.print(F(",\"hdop\":"));
    Serial.print(gps.hdop.hdop(), 2);
  }
  Serial.println(F("}"));
}

// ============================================================================
// SIM800L AT COMMAND & SMS DISPATCH
// ============================================================================
void sendAtCommandBuf(const __FlashStringHelper* cmd, unsigned long waitMs, char* outBuf, size_t outSize) {
  gsmSerial.listen();
  while (gsmSerial.available()) gsmSerial.read();
  gsmSerial.println(cmd);

  size_t idx = 0;
  unsigned long start = millis();
  while (millis() - start < waitMs) {
    while (gsmSerial.available()) {
      char c = (char)gsmSerial.read();
      if (idx + 1 < outSize) {
        outBuf[idx++] = c;
      }
    }
  }
  outBuf[idx] = '\0';
  gpsSerial.listen();
}

void pollGsmStatus() {
  char resp[72];
  sendAtCommandBuf(F("AT"), 300, resp, sizeof(resp));
  gsmConnected = (strstr(resp, "OK") != nullptr);

  if (gsmConnected) {
    sendAtCommandBuf(F("AT+CREG?"), 350, resp, sizeof(resp));
    gsmRegistered = (strstr(resp, ",1") != nullptr || strstr(resp, ",5") != nullptr);

    sendAtCommandBuf(F("AT+CSQ"), 350, resp, sizeof(resp));
    char* ptr = strstr(resp, "+CSQ:");
    if (ptr != nullptr) {
      int val = atoi(ptr + 5);
      gsmSignalCsq = (val >= 0 && val <= 31) ? val : -1;
    }
  } else {
    gsmRegistered = false;
    gsmSignalCsq = -1;
  }

  Serial.print(F("{\"type\":\"gsm\",\"connected\":"));
  Serial.print(gsmConnected ? F("true") : F("false"));
  Serial.print(F(",\"registered\":"));
  Serial.print(gsmRegistered ? F("true") : F("false"));
  if (gsmSignalCsq >= 0) {
    Serial.print(F(",\"signal\":"));
    Serial.print(gsmSignalCsq);
  }
  Serial.println(F("}"));
}

bool sendRealSmsWithLocation(const __FlashStringHelper* alertPrefix) {
  if (!gsmConnected || !gsmRegistered) {
    return false;
  }

  gsmSerial.listen();
  gsmSerial.println(F("AT+CMGF=1"));
  delay(200);
  gsmSerial.print(F("AT+CMGS=\""));
  gsmSerial.print(emergencyPhone);
  gsmSerial.println(F("\""));
  delay(300);

  gsmSerial.print(alertPrefix);
  if (gps.location.isValid()) {
    gsmSerial.print(F(" Location: https://maps.google.com/?q="));
    gsmSerial.print(gps.location.lat(), 6);
    gsmSerial.print(F(","));
    gsmSerial.print(gps.location.lng(), 6);
  } else {
    gsmSerial.print(F(" GPS location currently unavailable."));
  }
  gsmSerial.write(26); // CTRL+Z

  char smsResp[72];
  size_t idx = 0;
  unsigned long start = millis();
  while (millis() - start < 2500) {
    while (gsmSerial.available()) {
      char c = (char)gsmSerial.read();
      if (idx + 1 < sizeof(smsResp)) {
        smsResp[idx++] = c;
      }
    }
  }
  smsResp[idx] = '\0';
  gpsSerial.listen();

  return (strstr(smsResp, "OK") != nullptr || strstr(smsResp, "+CMGS:") != nullptr);
}

// ============================================================================
// EMERGENCY WORKFLOW (REAL HARDWARE BUTTON ONLY)
// ============================================================================
void emitEmergencyStage(const __FlashStringHelper* stage, bool active, bool simulated, const __FlashStringHelper* smsStatus) {
  Serial.print(F("{\"type\":\"emergency\",\"stage\":\""));
  Serial.print(stage);
  Serial.print(F("\",\"active\":"));
  Serial.print(active ? F("true") : F("false"));
  Serial.print(F(",\"simulated\":"));
  Serial.print(simulated ? F("true") : F("false"));
  if (gps.location.isValid()) {
    Serial.print(F(",\"gpsValid\":true,\"lat\":"));
    Serial.print(gps.location.lat(), 6);
    Serial.print(F(",\"lng\":"));
    Serial.print(gps.location.lng(), 6);
  } else {
    Serial.print(F(",\"gpsValid\":false"));
  }
  Serial.print(F(",\"smsStatus\":\""));
  Serial.print(smsStatus);
  Serial.println(F("\"}"));
}

void handlePhysicalEmergency() {
  emitEmergencyStage(F("button_pressed"), true, false, F("Physical SOS button pressed"));
  emitEmergencyStage(F("gps_requested"), true, false, F("Checking NEO-6M coordinates"));
  emitEmergencyStage(
    F("gps_validated"),
    true,
    false,
    gps.location.isValid() ? F("Valid coordinates ready") : F("GPS fix unavailable")
  );

  if (!gsmConnected || !gsmRegistered) {
    emitEmergencyStage(F("sms_failed"), true, false, F("SIM800L not registered on cellular network"));
    return;
  }

  emitEmergencyStage(F("sms_sending"), true, false, F("Dispatching SMS to +918217469646..."));
  if (sendRealSmsWithLocation(F("EMERGENCY ALERT: Smart Blind Assistance user needs help."))) {
    emitEmergencyStage(F("sms_sent"), true, false, F("SIM800L confirmed SMS to +918217469646"));
  } else {
    emitEmergencyStage(F("sms_failed"), true, false, F("No SMS delivery confirmation from SIM800L"));
  }
}

// ============================================================================
// INCOMING USB COMMAND PROCESSOR
// ============================================================================
void handleIncomingCommandLine(const char* line) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, line);
  if (err) {
    sendAlert(F("system"), F("warning"), F("Rejected malformed command JSON"));
    return;
  }

  const char* id = doc["id"] | "";
  const char* cmd = doc["cmd"] | "";
  if (strlen(id) == 0 || strlen(cmd) == 0) {
    return;
  }

  if (strcmp(cmd, "PING") == 0) {
    sendAck(id, true, cmd, F("PONG from Arduino Nano"));
  } else if (strcmp(cmd, "GET_STATUS") == 0) {
    sendDeviceStatus();
    sendGpsReport();
    pollGsmStatus();
    sendAck(id, true, cmd, F("Device status, GPS, and GSM reported"));
  } else if (strcmp(cmd, "REQUEST_GPS") == 0) {
    sendGpsReport();
    sendAck(id, true, cmd, F("GPS status emitted"));
  } else if (strcmp(cmd, "BUZZER_TEST") == 0) {
    int freq = doc["params"]["frequencyHz"] | 2400;
    int dur = doc["params"]["durationMs"] | 500;
    buzzerOverrideActive = true;
    buzzerOverrideEndMs = millis() + (unsigned long)dur;
    tone(PIN_BUZZER, freq, dur);
    sendAck(id, true, cmd, F("Buzzer test pulse triggered"));
  } else if (strcmp(cmd, "SET_THRESHOLD") == 0) {
    if (!doc["params"]["safeCm"].isNull()) safeDistanceCm = doc["params"]["safeCm"];
    if (!doc["params"]["cautionCm"].isNull()) cautionDistanceCm = doc["params"]["cautionCm"];
    if (!doc["params"]["rainThreshold"].isNull()) rainAnalogThreshold = doc["params"]["rainThreshold"];
    sendAck(id, true, cmd, F("Thresholds updated on controller"));
  } else if (strcmp(cmd, "SET_MONITORING") == 0) {
    monitoringActive = doc["params"]["active"] | true;
    sendAck(id, true, cmd, monitoringActive ? F("Monitoring enabled") : F("Monitoring paused"));
  } else if (strcmp(cmd, "EMERGENCY_TEST") == 0) {
    emitEmergencyStage(F("sms_sent"), false, true, F("Simulated controller emergency test (NO real SMS sent)"));
    sendAck(id, true, cmd, F("Simulated emergency test completed without real SMS"));
  } else {
    sendAck(id, false, cmd, F("Unknown command"));
  }
}

void pollUsbSerial() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n') {
      usbRxBuffer[usbRxLen] = '\0';
      if (usbRxLen > 0) {
        handleIncomingCommandLine(usbRxBuffer);
      }
      usbRxLen = 0;
    } else if (c != '\r') {
      if (usbRxLen + 1 < sizeof(usbRxBuffer)) {
        usbRxBuffer[usbRxLen++] = c;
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
  pollGsmStatus();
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
      emitEmergencyStage(F("cleared"), false, false, F("Emergency button released"));
    }
  }

  // 4. Release buzzer override timer
  if (buzzerOverrideActive && now >= buzzerOverrideEndMs) {
    buzzerOverrideActive = false;
  }

  // 5. Periodic Non-Blocking Telemetry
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

    if (smsAlertsEnabled && gsmConnected && gsmRegistered) {
      if (dangerObstacle && (now - lastObstacleSmsMs >= ALERT_SMS_COOLDOWN_MS)) {
        lastObstacleSmsMs = now;
        if (sendRealSmsWithLocation(F("OBSTACLE ALERT: Close obstacle detected ahead."))) {
          sendAlert(F("obstacle"), F("warning"), F("Obstacle SMS alert sent to +918217469646"));
        }
      }
      if (isWet && (now - lastWaterSmsMs >= ALERT_SMS_COOLDOWN_MS)) {
        lastWaterSmsMs = now;
        if (sendRealSmsWithLocation(F("WATER ALERT: Wet surface / rain detected."))) {
          sendAlert(F("water"), F("warning"), F("Water SMS alert sent to +918217469646"));
        }
      }
    }

    Serial.print(F("{\"type\":\"telemetry\",\"seq\":"));
    Serial.print(++telemetrySeq);
    Serial.print(F(",\"ts\":"));
    Serial.print(now);
    Serial.print(F(",\"us1\":"));
    if (us1 >= 0) Serial.print(us1); else Serial.print(F("null"));
    Serial.print(F(",\"us2\":"));
    if (us2 >= 0) Serial.print(us2); else Serial.print(F("null"));
    Serial.print(F(",\"rain\":{\"wet\":"));
    Serial.print(isWet ? F("true") : F("false"));
    Serial.print(F(",\"raw\":"));
    Serial.print(rainRaw);
    Serial.print(F("},\"emergency\":"));
    Serial.print(emergencyTriggered ? F("true") : F("false"));
    Serial.print(F(",\"buzzer\":"));
    Serial.print((buzzerPinState || buzzerOverrideActive) ? F("true") : F("false"));

    if (PIN_BATTERY_SENSE >= 0) {
      int rawBat = analogRead(PIN_BATTERY_SENSE);
      float voltage = (rawBat / 1023.0f) * 5.0f * BATTERY_DIVIDER_RATIO;
      int pct = constrain((int)(((voltage - 3.2f) / 1.0f) * 100.0f), 0, 100);
      Serial.print(F(",\"battery\":{\"voltage\":"));
      Serial.print(voltage, 2);
      Serial.print(F(",\"percent\":"));
      Serial.print(pct);
      Serial.print(F("}"));
    }
    Serial.println(F("}"));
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
