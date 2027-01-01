/*
  Industrial Noise Exposure Monitor - ESP32 DevKit V1 only (no LCD, no Arduino)

  WIRING (unchanged)
  MAX4466 mic : VCC->3V3, GND->GND, OUT->GPIO34
  Green LED   : GPIO16 -> 220 ohm -> LED long leg, short leg -> GND
  Yellow LED  : GPIO17 -> 220 ohm -> LED long leg, short leg -> GND
  Red LED     : GPIO18 -> 220 ohm -> LED long leg, short leg -> GND
  Buzzer      : GPIO19 -> buzzer +, buzzer - -> GND   (small active buzzer)
                or GPIO19 -> 1k -> NPN base, collector -> buzzer -, buzzer + -> 5V(VIN), emitter -> GND

  OPEN THE DASHBOARD
  - Connect your phone/laptop to the SAME Wi-Fi network as the ESP32.
  - Open the IP address printed in Serial Monitor (or http://noisemonitor.local/).
  Start-up LED signal: 3 green blinks = connected to your Wi-Fi.
*/

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <math.h>
#include "secrets.h"     // WIFI_SSID_VALUE, WIFI_PASS_VALUE
#include "app_page.h"    // generated from web/index.html by embed_web.py

// ---------------- Wi-Fi ----------------
const char* WIFI_SSID = WIFI_SSID_VALUE;
const char* WIFI_PASS = WIFI_PASS_VALUE;
const char* HOSTNAME  = "noisemonitor";

// ---------------- pins ----------------
#define MIC_PIN    34
#define GREEN_LED  16
#define YELLOW_LED 17
#define RED_LED    18
#define BUZZER     19

// ---------------- settings (changeable live from the dashboard, saved in flash) ----------------
float warnDb = 70.0, dangerDb = 80.0, calOffset = 35.0;
bool mute = false;
int stdIdx = 0;                       // 0 = NIOSH (85 dBA, 3 dB), 1 = OSHA (90 dBA, 5 dB)
const float DOSE_FLOOR = 80.0;        // levels below this add no dose

inline float critOf()  { return stdIdx ? 90.0f : 85.0f; }
inline float exchOf()  { return stdIdx ? 5.0f : 3.0f; }

Preferences prefs;
WebServer server(80);

// ---------------- state ----------------
float current = 0, peakDb = 0, dose = 0;
double energySum = 0;
unsigned long nSamples = 0, lastRx = 0;
float recent[10];
int recentIdx = 0, recentCount = 0;

void loadSettings() {
  prefs.begin("noise", true);
  warnDb    = prefs.getFloat("warn", warnDb);
  dangerDb  = prefs.getFloat("danger", dangerDb);
  calOffset = prefs.getFloat("cal", calOffset);
  mute      = prefs.getBool("mute", mute);
  stdIdx    = prefs.getInt("std", stdIdx);
  prefs.end();
}

void saveSettings() {
  prefs.begin("noise", false);
  prefs.putFloat("warn", warnDb);
  prefs.putFloat("danger", dangerDb);
  prefs.putFloat("cal", calOffset);
  prefs.putBool("mute", mute);
  prefs.putInt("std", stdIdx);
  prefs.end();
}

const char* statusOf(float db) {
  return db >= dangerDb ? "DANGER" : (db >= warnDb ? "WARNING" : "SAFE");
}

void resetStats() {
  current = 0; peakDb = 0; dose = 0;
  energySum = 0; nSamples = 0; lastRx = 0;
  recentIdx = 0; recentCount = 0;
}

void applyOutputs(float db) {
  bool danger = db >= dangerDb;
  bool warning = db >= warnDb && !danger;
  digitalWrite(GREEN_LED, !danger && !warning);
  digitalWrite(YELLOW_LED, warning);
  digitalWrite(RED_LED, danger);
  digitalWrite(BUZZER, danger && !mute);
}

void addReading(float db) {
  unsigned long now = millis();
  float dt = lastRx ? (now - lastRx) / 1000.0f : 0.2f;
  if (dt > 2) dt = 0.2f;
  lastRx = now;

  current = db;
  if (db > peakDb) peakDb = db;
  energySum += pow(10.0, db / 10.0);
  nSamples++;

  recent[recentIdx] = db;
  recentIdx = (recentIdx + 1) % 10;
  if (recentCount < 10) recentCount++;

  if (db >= DOSE_FLOOR) {
    float allowedHours = 8.0f / pow(2.0f, (db - critOf()) / exchOf());
    dose += (dt / 3600.0f) / allowedHours * 100.0f;
  }
  applyOutputs(db);
}

// ---------------- microphone ----------------
// AC power (variance) of the microphone signal over one 100 ms window
float measureWindow() {
  unsigned long start = micros();
  double sum = 0, sumSq = 0;
  unsigned long n = 0;
  while (micros() - start < 100000UL) {
    float v = analogRead(MIC_PIN) / 4.0f;      // 12-bit ADC -> 10-bit scale
    sum += v;
    sumSq += (double)v * v;
    n++;
  }
  if (n == 0) return 0;
  double mean = sum / n;
  double var = sumSq / n - mean * mean;
  return var < 0 ? 0 : (float)var;
}

// 2 windows x 100 ms = a new reading every 200 ms (5 per second)
void updateSensor() {
  static double acc = 0;
  static int w = 0;
  static int printCount = 0;
  acc += measureWindow();
  w++;
  if (w < 2) return;

  float rms = sqrt(acc / w);
  acc = 0;
  w = 0;
  if (rms < 0.5f) rms = 0.5f;
  float db = 20.0f * log10f(rms) + calOffset;
  addReading(db);

  if (++printCount >= 5) {            // print once per second
    printCount = 0;
    Serial.println(db, 1);
  }
}



// ---------------- HTTP handlers (unchanged) ----------------
void handleRoot() { server.send_P(200, "text/html", PAGE); }

void handleData() {
  float leq = nSamples ? 10.0 * log10(energySum / nSamples) : 0;
  float twa = dose > 0 ? critOf() + (exchOf() / log10(2.0)) * log10(dose / 100.0) : 0;
  bool live = lastRx && (millis() - lastRx < 2000);

  // time until 100% dose at the average of the last ~2 s
  long ttl = -1;
  if (recentCount > 0) {
    double e = 0;
    for (int i = 0; i < recentCount; i++) e += pow(10.0, recent[i] / 10.0);
    float lvl = 10.0 * log10(e / recentCount);
    if (lvl >= DOSE_FLOOR) {
      float allowedH = 8.0f / pow(2.0f, (lvl - critOf()) / exchOf());
      float remain = (100.0f - dose) > 0 ? (100.0f - dose) : 0;
      ttl = (long)(remain / 100.0f * allowedH * 3600.0f);
    }
  }

  char buf[420];
  snprintf(buf, sizeof(buf),
           "{\"db\":%.1f,\"status\":\"%s\",\"leq\":%.1f,\"dose\":%.2f,\"twa\":%.1f,\"peak\":%.1f,"
           "\"n\":%lu,\"warn\":%.0f,\"danger\":%.0f,\"cal\":%.1f,\"mute\":%s,\"std\":%d,\"ttl\":%ld,\"live\":%s}",
           current, statusOf(current), leq, dose, twa, peakDb, nSamples, warnDb, dangerDb, calOffset,
           mute ? "true" : "false", stdIdx, ttl, live ? "true" : "false");
  server.sendHeader("Cache-Control", "no-store");
  server.sendHeader("Access-Control-Allow-Origin", "*");   // lets the app (other origin) read the data
  server.send(200, "application/json", buf);
}

void handleSet() {
  if (server.hasArg("warn"))   warnDb   = constrain(server.arg("warn").toFloat(), 40, 110);
  if (server.hasArg("danger")) dangerDb = constrain(server.arg("danger").toFloat(), 50, 120);
  if (dangerDb <= warnDb) dangerDb = warnDb + 1;
  if (server.hasArg("cal"))    calOffset = constrain(server.arg("cal").toFloat(), -20, 80);
  if (server.hasArg("mute"))   mute = server.arg("mute") == "1";
  if (server.hasArg("std")) {
    int s = server.arg("std").toInt() ? 1 : 0;
    if (s != stdIdx) { stdIdx = s; resetStats(); }   // don't mix doses from two standards
  }
  saveSettings();
  applyOutputs(current);
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "text/plain", "ok");
}

void handleReset() { resetStats(); server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "text/plain", "ok"); }

void blinkLed(int pin, int times) {
  for (int i = 0; i < times; i++) {
    digitalWrite(pin, HIGH); delay(200);
    digitalWrite(pin, LOW);  delay(200);
  }
}

// ---------------- setup / loop (unchanged) ----------------
void setup() {
  Serial.begin(115200);
  pinMode(GREEN_LED, OUTPUT);
  pinMode(YELLOW_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, LOW);

  analogReadResolution(12);
  analogSetPinAttenuation(MIC_PIN, ADC_11db);
  loadSettings();

  // Connect ONLY to the user's Wi-Fi. No ESP32 hotspot is created.
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.print("Connecting to your Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.println("Wi-Fi connected successfully!");
  Serial.print("Dashboard address: http://");
  Serial.println(WiFi.localIP());
  Serial.print("Alternative address: http://");
  Serial.print(HOSTNAME);
  Serial.println(".local/");

  blinkLed(GREEN_LED, 3);

  if (MDNS.begin(HOSTNAME)) {
    MDNS.addService("http", "tcp", 80);
  }

  server.on("/", handleRoot);
  server.on("/data", handleData);
  server.on("/set", handleSet);
  server.on("/reset", handleReset);
  server.begin();
}

void loop() {
  updateSensor();            // 100 ms per call
  server.handleClient();
}
