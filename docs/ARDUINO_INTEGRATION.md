# Arduino Nano Hardware Integration & Pin Reconciliation

## Important Note on Conflicting Legacy Pin Assignments

Legacy project documentation and older Arduino sketches contained conflicting pin definitions and referenced **D0/D1** for GPS/GSM.
- On the **Arduino Nano**, **D0 (RX)** and **D1 (TX)** are connected directly to the USB-Serial converter chip (CH340 / FT232RL).
- Using D0/D1 for GPS or GSM breaks USB Serial Gateway communication with your Windows 11 laptop.
- Always verify physical jumper wires before enabling hardware control and mark **Physical Wiring Verified** in the Hardware Connections page.

## Verified Non-Conflicting Pin Mapping

| Component | Signal | Arduino Nano Pin | Notes |
|---|---|---|---|
| USB Gateway | TX / RX | D0 / D1 (USB) | **Reserved for USB Serial (115200 baud)** |
| Ultrasonic 1 | TRIG / ECHO | D2 / D3 | Forward obstacle path |
| Ultrasonic 2 | TRIG / ECHO | D4 / D5 | Lower curb/step detection |
| Rain Sensor | AO / DO | A0 / D6 | Analog wet threshold &le; 550 |
| Piezo Buzzer | Signal | D7 | Non-blocking `tone()` |
| Emergency Button | Switch | D8 | `INPUT_PULLUP` (wire button to GND) |
| NEO-6M GPS | RX / TX | D9 / D10 | `SoftwareSerial` (9600 baud) |
| SIM800L GSM | RX / TX | D11 / D12 | `SoftwareSerial` (9600 baud), external 3.7V–4.2V 2A supply |
| Battery Sense | Divider | A1 (optional) | Set `PIN_BATTERY_SENSE` to `-1` if unmounted |

## Flashing Steps

1. Install **Arduino IDE** and CH340 USB drivers (if using a CH340 Nano clone on Windows 11).
2. Install libraries via Library Manager: `TinyGPSPlus` and `ArduinoJson`.
3. Open `firmware/smart_blind_stick_nano/smart_blind_stick_nano.ino`.
4. Select **Board: Arduino Nano** (and **Processor: ATmega328P** or **Old Bootloader** depending on your board).
5. Upload the sketch, close Arduino Serial Monitor (so the COM port isn't locked), and connect from the web dashboard's **Hardware Connections** page at **115200 baud**.
