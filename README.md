# Industrial Noise Exposure Monitoring System

A low-cost, real-time noise monitor built with an ESP32 and a MAX4466 microphone amplifier. It shows noise levels using LEDs, a buzzer and a web dashboard.

## Features
- Sound level reading every 200 ms
- Safe, Warning and Danger alerts (default thresholds: 70 dB and 80 dB)
- Live web dashboard over Wi-Fi with dial, chart and alert log
- Average level, peak, noise dose and 8-hour TWA (NIOSH or OSHA)
- Adjustable settings and CSV data download

## Components
- ESP32 DevKit V1
- MAX4466 microphone amplifier
- Green, yellow and red LEDs with 220 Ω resistors
- Active buzzer
- Breadboard, jumper wires and USB cable

## Wiring

| Component | ESP32 Pin |
|---|---|
| MAX4466 VCC | 3V3 |
| MAX4466 GND | GND |
| MAX4466 OUT | GPIO34 |
| Green LED | GPIO16 |
| Yellow LED | GPIO17 |
| Red LED | GPIO18 |
| Buzzer (+) | GPIO19 |

Connect the LED short legs and buzzer (−) to GND.

## How to Run
1. Open the project in VS Code with PlatformIO.
2. Add your Wi-Fi name and password in the code.
3. Upload the code to the ESP32.
4. Open the Serial Monitor to find the ESP32's IP address.
5. Enter that address in a browser on the same Wi-Fi network.

## Note
Readings need calibration against a reference sound level meter before they can be treated as certified dBA values.

## Team
- Sudhanva Rao C A
- Vinayak Basavaraj Hokrani
- Vaishnavi Walikar
- Yashaswini

BEST subject PBL, RV College of Engineering, Bengaluru
