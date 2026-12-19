/*
  Industrial Noise Exposure Monitor - ESP32 DevKit V1 only (no LCD, no Arduino)

  WIRING
  MAX4466 mic : VCC->3V3, GND->GND, OUT->GPIO34
  Green LED   : GPIO16 -> 220 ohm -> LED long leg, short leg -> GND
  Yellow LED  : GPIO17 -> 220 ohm -> LED long leg, short leg -> GND
  Red LED     : GPIO18 -> 220 ohm -> LED long leg, short leg -> GND
  Buzzer      : GPIO19 -> buzzer +, buzzer - -> GND   (small active buzzer)
                or GPIO19 -> 1k -> NPN base, collector -> buzzer -, buzzer + -> 5V(VIN), emitter -> GND

  OPEN THE DASHBOARD
  - Connect your phone/laptop to the SAME Wi-Fi network as the ESP32.
  - Open the IP address printed in Serial Monitor.
  - No ESP32 hotspot is created.
  Start-up LED signal: 3 green blinks = connected to your Wi-Fi.
*/

#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <math.h>

// ---------------- Wi-Fi ----------------
const char* WIFI_SSID = "Vivo y 300 5g";  // Your 2.4 GHz Wi-Fi name
const char* WIFI_PASS = "ashok@kumathe";     // Your Wi-Fi password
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

// ---------------- web page ----------------
const char PAGE[] PROGMEM = R"HTML(<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Noise Exposure Monitor</title>
<style>
:root{--bg:#f4f6f9;--card:#fff;--tx:#1b2430;--mut:#6b7686;--bd:#e1e6ed;--safe:#2e9e5b;--warn:#e8a317;--dang:#d64545;--acc:#3b6fd4}
@media(prefers-color-scheme:dark){:root{--bg:#10151c;--card:#1a212b;--tx:#e8edf3;--mut:#8b97a7;--bd:#2a3340}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--tx)}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;flex-wrap:wrap;gap:8px}
h1{font-size:18px;margin:0}.conn{font-size:13px;color:var(--mut)}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--dang);margin-right:6px}.dot.on{background:var(--safe)}
main{padding:0 18px 28px;max-width:1040px;margin:auto}
.card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:14px;margin-bottom:12px}
.hero{text-align:center;border-top:6px solid var(--safe);transition:border-color .2s}
.hero.WARNING{border-top-color:var(--warn)}.hero.DANGER{border-top-color:var(--dang);animation:pulse 1s infinite}
@keyframes pulse{50%{box-shadow:0 0 0 4px rgba(214,69,69,.25)}}
.big{font-size:68px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}.big small{font-size:20px;color:var(--mut);font-weight:500}
.badge{display:inline-block;margin-top:8px;padding:5px 16px;border-radius:20px;color:#fff;font-weight:600;background:var(--safe)}
.badge.WARNING{background:var(--warn)}.badge.DANGER{background:var(--dang)}
.gauge{position:relative;height:14px;border-radius:8px;margin:16px 4px 4px;background:#888}
.gauge i{position:absolute;top:-5px;width:4px;height:24px;background:var(--tx);border-radius:2px;left:0;transition:left .18s linear;box-shadow:0 0 0 2px var(--card)}
.gl{display:flex;justify-content:space-between;font-size:11px;color:var(--mut);margin:0 4px}
.ttl{margin-top:10px;font-size:14px;color:var(--mut)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:12px}
.grid .card{margin:0}.l{font-size:12px;color:var(--mut)}.v{font-size:24px;font-weight:650;margin-top:4px;font-variant-numeric:tabular-nums}
.bar{height:10px;background:var(--bd);border-radius:6px;overflow:hidden;margin-top:8px}.bar>i{display:block;height:100%;width:0;background:var(--safe);transition:width .3s}
canvas{width:100%;height:280px;display:block;touch-action:pan-y;cursor:crosshair}
.tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}
.tools .sp{flex:1}
button,select{padding:7px 13px;border-radius:8px;border:1px solid var(--bd);background:var(--card);color:var(--tx);cursor:pointer;font-size:13px}
button.on{background:var(--acc);color:#fff;border-color:var(--acc)}
.tip{font-size:12px;color:var(--mut);min-height:16px;margin-top:6px}
.ctl{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
.ctl label{font-size:13px;display:flex;justify-content:space-between;margin-bottom:4px}.ctl input[type=range]{width:100%}
.row{display:flex;align-items:center;gap:10px;font-size:14px}
#alert{display:none;color:#fff;padding:10px 14px;border-radius:10px;margin-bottom:12px;font-weight:600;background:var(--dang)}
#log{list-style:none;margin:8px 0 0;padding:0;font-size:13px;max-height:140px;overflow:auto}#log li{padding:4px 0;border-bottom:1px solid var(--bd)}
.note{font-size:12px;color:var(--mut);margin-top:10px}
</style></head><body>
<header><h1>Industrial Noise Exposure Monitor</h1>
<div class="conn"><span class="dot" id="dot"></span><span id="ctext">Connecting...</span></div></header>
<main>
<div id="alert"></div>

<div class="card hero" id="hero">
 <div class="big"><span id="db">--</span> <small>dB</small></div>
 <div class="badge" id="badge">--</div>
 <div class="gauge" id="gauge"><i id="mark"></i></div>
 <div class="gl"><span>30</span><span>50</span><span>70</span><span>90</span><span>110</span></div>
 <div class="ttl" id="ttl">--</div>
</div>

<div class="grid">
 <div class="card"><div class="l">LAeq (session)</div><div class="v" id="leq">--</div></div>
 <div class="card"><div class="l">Noise dose</div><div class="v" id="dose">--</div><div class="bar"><i id="dbar"></i></div></div>
 <div class="card"><div class="l">8-h TWA</div><div class="v" id="twa">--</div></div>
 <div class="card"><div class="l">Peak</div><div class="v" id="peak">--</div></div>
 <div class="card"><div class="l">Readings</div><div class="v" id="n">--</div></div>
</div>

<div class="card">
 <div class="tools">
  <b style="font-size:14px">Live noise level</b><span class="sp"></span>
  <button data-w="30">30 s</button><button data-w="60" class="on">1 min</button><button data-w="300">5 min</button>
  <button id="pause">Pause chart</button>
 </div>
 <canvas id="ch"></canvas>
 <div class="tip" id="tip">Hover or touch the chart to read values.</div>
</div>

<div class="card">
 <b style="font-size:14px">Controls (applied instantly to the device)</b>
 <div class="ctl" style="margin-top:12px">
  <div><label><span>Warning level (yellow)</span><b><span id="vw">70</span> dB</b></label><input type="range" id="sw" min="40" max="110" step="1" value="70"></div>
  <div><label><span>Danger level (red + buzzer)</span><b><span id="vd">80</span> dB</b></label><input type="range" id="sd" min="50" max="120" step="1" value="80"></div>
  <div><label><span>Calibration offset</span><b><span id="vc">35</span> dB</b></label><input type="range" id="sc" min="-20" max="80" step="0.5" value="35"></div>
  <div><label><span>Dose standard</span></label>
   <select id="std"><option value="0">NIOSH: 85 dBA, 3 dB exchange</option><option value="1">OSHA: 90 dBA, 5 dB exchange</option></select></div>
 </div>
 <div class="row" style="margin-top:14px"><label class="row"><input type="checkbox" id="mute"> Mute buzzer</label>
  <span class="sp" style="flex:1"></span><button id="csv">Download CSV</button><button id="rst">Reset statistics</button></div>
</div>

<div class="card"><b style="font-size:14px">Alert log</b><ul id="log"><li style="color:var(--mut)">No alerts yet.</li></ul></div>
<div class="note">Prototype values from an analog microphone: relative dB, not certified dBA. Calibrate against a reference sound level meter using the calibration slider.</div>
</main>
<script>
const $=id=>document.getElementById(id);
const hist=[],events=[];
let lastN=-1,lat=0,winSec=60,paused=false,frozen=0,hover=null,cur=null,prev='SAFE',busy=0;
const colr=(v,c)=>v>=c.danger?'#d64545':v>=c.warn?'#e8a317':'#2e9e5b';
const T=t=>new Date(t).toLocaleTimeString();
function send(p){busy=Date.now()+1200;return fetch('/set?'+new URLSearchParams(p))}

function fmtTtl(d){
 if(d.dose>=100)return 'Daily dose already used up.';
 if(d.ttl<0)return 'Below the dose threshold (80 dB): exposure dose is not building.';
 const m=Math.round(d.ttl/60);
 return 'At this level you reach 100% dose in '+(m>=60?Math.floor(m/60)+' h '+(m%60)+' min':m+' min')+'.';
}
function renderLog(){
 $('log').innerHTML=events.length?events.map(e=>'<li><b style="color:'+(e.s=='DANGER'?'#d64545':'#e8a317')+'">'+e.s+'</b> '+e.db.toFixed(1)+' dB at '+T(e.t)+'</li>').join(''):'<li style="color:var(--mut)">No alerts yet.</li>';
}
function render(d){
 cur=d;
 if(d.n!==lastN){lastN=d.n;hist.push({t:Date.now(),db:d.db});const cut=Date.now()-1800000;while(hist.length&&hist[0].t<cut)hist.shift()}
 $('db').textContent=d.db.toFixed(1);
 $('badge').textContent=d.status;$('badge').className='badge '+d.status;$('hero').className='card hero '+d.status;
 $('leq').textContent=d.leq.toFixed(1)+' dB';$('dose').textContent=d.dose.toFixed(1)+' %';
 $('twa').textContent=d.twa.toFixed(1)+' dB';$('peak').textContent=d.peak.toFixed(1)+' dB';$('n').textContent=d.n;
 const b=$('dbar');b.style.width=Math.min(d.dose,100)+'%';b.style.background=d.dose>=100?'#d64545':d.dose>=50?'#e8a317':'#2e9e5b';
 const pct=v=>Math.max(0,Math.min(100,(v-30)/80*100));
 $('mark').style.left='calc('+pct(d.db)+'% - 2px)';
 $('gauge').style.background='linear-gradient(90deg,#2e9e5b '+pct(d.warn)+'%,#e8a317 '+pct(d.warn)+'%,#e8a317 '+pct(d.danger)+'%,#d64545 '+pct(d.danger)+'%)';
 $('ttl').textContent=fmtTtl(d);
 const a=$('alert');
 if(d.dose>=100){a.style.display='block';a.textContent='Daily noise dose exceeded: '+d.dose.toFixed(0)+'%'}
 else if(d.status=='DANGER'){a.style.display='block';a.textContent='Danger: '+d.db.toFixed(1)+' dB. Hearing protection required.'}
 else a.style.display='none';
 $('dot').className='dot'+(d.live?' on':'');$('ctext').textContent=d.live?('Live · '+lat+' ms'):'Connected, waiting for microphone data';
 if(d.status!==prev){if(d.status!=='SAFE'){events.unshift({s:d.status,db:d.db,t:Date.now()});if(events.length>30)events.pop();renderLog()}prev=d.status}
 if(Date.now()>busy){
  $('sw').value=d.warn;$('vw').textContent=d.warn;$('sd').value=d.danger;$('vd').textContent=d.danger;
  $('sc').value=d.cal;$('vc').textContent=d.cal;$('mute').checked=d.mute;$('std').value=d.std;
 }
}
async function tick(){
 const t0=performance.now();
 try{const d=await (await fetch('/data',{cache:'no-store'})).json();lat=Math.round(performance.now()-t0);render(d)}
 catch(e){$('dot').className='dot';$('ctext').textContent='Cannot reach the ESP32'}
 setTimeout(tick,200);
}

function draw(){
 const c=$('ch'),r=window.devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;
 if(c.width!==Math.round(w*r)||c.height!==Math.round(h*r)){c.width=Math.round(w*r);c.height=Math.round(h*r)}
 const x=c.getContext('2d');x.setTransform(r,0,0,r,0,0);x.clearRect(0,0,w,h);
 if(!cur)return;
 const now=paused?frozen:Date.now(),span=winSec*1000,t0=now-span;
 const vis=hist.filter(p=>p.t>=t0-1000&&p.t<=now);
 let pk=0;vis.forEach(p=>{if(p.db>pk)pk=p.db});
 const lo=30,hi=Math.max(100,Math.ceil((pk+5)/10)*10),L=34,B=20,Tp=6,pw=w-L-8,ph=h-B-Tp;
 const Y=v=>Tp+ph*(1-(v-lo)/(hi-lo)),X=t=>L+pw*(t-t0)/span;
 x.font='11px system-ui';x.lineWidth=1;x.setLineDash([]);
 for(let v=lo;v<=hi;v+=10){x.strokeStyle='rgba(139,151,167,.25)';x.beginPath();x.moveTo(L,Y(v));x.lineTo(w-8,Y(v));x.stroke();x.fillStyle='#8b97a7';x.fillText(v,4,Y(v)+4)}
 for(let i=0;i<=4;i++){const s=Math.round(winSec*(1-i/4));x.fillStyle='#8b97a7';x.fillText(i==4?'now':'-'+s+'s',L+pw*i/4-(i==4?18:10),h-5)}
 [[cur.warn,'#e8a317'],[cur.danger,'#d64545']].forEach(a=>{x.setLineDash([6,4]);x.strokeStyle=a[1];x.beginPath();x.moveTo(L,Y(a[0]));x.lineTo(w-8,Y(a[0]));x.stroke()});
 x.setLineDash([]);x.lineWidth=2.2;x.lineJoin='round';
 let pc=null;
 for(let i=1;i<vis.length;i++){
  const a=vis[i-1],b=vis[i],cl=colr(b.db,cur);
  if(cl!==pc){if(pc)x.stroke();x.beginPath();x.strokeStyle=cl;x.moveTo(X(a.t),Y(a.db));pc=cl}
  x.lineTo(X(b.t),Y(b.db));
 }
 if(pc)x.stroke();
 if(hover!==null&&vis.length){
  let best=vis[0],bd=1e9;vis.forEach(p=>{const dd=Math.abs(X(p.t)-hover);if(dd<bd){bd=dd;best=p}});
  x.strokeStyle='rgba(139,151,167,.7)';x.lineWidth=1;x.beginPath();x.moveTo(X(best.t),Tp);x.lineTo(X(best.t),Tp+ph);x.stroke();
  x.fillStyle=colr(best.db,cur);x.beginPath();x.arc(X(best.t),Y(best.db),4.5,0,7);x.fill();
  $('tip').textContent=best.db.toFixed(1)+' dB at '+T(best.t);
 }
}
const cv=$('ch');
cv.addEventListener('pointermove',e=>{hover=e.offsetX});
cv.addEventListener('pointerleave',()=>{hover=null;$('tip').textContent='Hover or touch the chart to read values.'});

document.querySelectorAll('[data-w]').forEach(bt=>bt.onclick=()=>{
 winSec=+bt.dataset.w;document.querySelectorAll('[data-w]').forEach(o=>o.classList.toggle('on',o===bt));
});
$('pause').onclick=()=>{paused=!paused;if(paused)frozen=Date.now();$('pause').textContent=paused?'Resume chart':'Pause chart';$('pause').classList.toggle('on',paused)};

[['sw','warn','vw'],['sd','danger','vd'],['sc','cal','vc']].forEach(a=>{
 const el=$(a[0]);
 el.addEventListener('input',()=>{busy=Date.now()+1500;$(a[2]).textContent=el.value});
 el.addEventListener('change',()=>{const o={};o[a[1]]=el.value;send(o)});
});
$('mute').onchange=e=>send({mute:e.target.checked?1:0});
$('std').onchange=e=>send({std:e.target.value});
$('rst').onclick=async()=>{if(!confirm('Reset all statistics?'))return;await fetch('/reset');hist.length=0;events.length=0;renderLog();lastN=-1};
$('csv').onclick=()=>{
 const t='time,db\n'+hist.map(p=>new Date(p.t).toISOString()+','+p.db.toFixed(1)).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='noise_log.csv';a.click();
};
tick();setInterval(draw,66);
</script></body></html>)HTML";

// ---------------- HTTP handlers ----------------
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
  server.send(200, "text/plain", "ok");
}

void handleReset() { resetStats(); server.send(200, "text/plain", "ok"); }

void blinkLed(int pin, int times) {
  for (int i = 0; i < times; i++) {
    digitalWrite(pin, HIGH); delay(200);
    digitalWrite(pin, LOW);  delay(200);
  }
}

// ---------------- setup / loop ----------------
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
