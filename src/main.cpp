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
#include "secrets.h"
// ---------------- Wi-Fi ----------------
const char* WIFI_SSID = WIFI_SSID_VALUE;      // <-- put your 2.4 GHz Wi-Fi name back here
const char* WIFI_PASS = WIFI_PASS_VALUE;  // <-- put your Wi-Fi password back here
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

// ---------------- web page (dashboard) ----------------
const char PAGE[] PROGMEM = R"HTML(
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Noise Exposure Monitor</title>
<style>
:root{--bg:#e8ecef;--pn:#f7f9fa;--tx:#17262f;--mut:#5f7380;--bd:#cfd8de;--ac:#1d6f8c;--ok:#2f9e5e;--wn:#e0a100;--dg:#d43f3a}
:root[data-t=dark]{--bg:#0e171d;--pn:#16232b;--tx:#e6eef2;--mut:#8aa0ad;--bd:#26363f;--ac:#4fb0d0}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font-family:"Segoe UI",system-ui,Roboto,sans-serif}
header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 18px;border-bottom:1px solid var(--bd);background:var(--pn)}
h1{font-size:17px;margin:0;font-weight:650;flex:1;min-width:200px}
.st{font-size:13px;color:var(--mut);display:flex;align-items:center;gap:6px}
.dot{width:9px;height:9px;border-radius:50%;background:var(--dg)}.dot.on{background:var(--ok)}
button,select{font:inherit;font-size:13px;padding:6px 12px;border-radius:6px;border:1px solid var(--bd);background:var(--pn);color:var(--tx);cursor:pointer}
button:hover{border-color:var(--ac)}button.on{background:var(--ac);border-color:var(--ac);color:#fff}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
main{max-width:1120px;margin:0 auto;padding:14px 18px 30px}
#alert{display:none;margin-bottom:12px;padding:11px 14px;border-radius:6px;color:#fff;background:var(--dg);font-weight:600}
.top{display:grid;grid-template-columns:minmax(300px,1.2fr) minmax(280px,1fr);gap:12px;margin-bottom:12px}
@media(max-width:760px){.top{grid-template-columns:1fr}}
.p{background:var(--pn);border:1px solid var(--bd);border-radius:6px;padding:14px}
.dial{text-align:center;border-top:5px solid var(--ok)}
.dial.WARNING{border-top-color:var(--wn)}.dial.DANGER{border-top-color:var(--dg)}
.dialwrap{position:relative;max-width:420px;margin:0 auto}
svg{display:block;width:100%}
#num{position:absolute;left:0;right:0;bottom:2%;font-size:58px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
#num small{font-size:18px;color:var(--mut);font-weight:500}
.bdg{display:inline-block;margin-top:6px;padding:4px 18px;border-radius:4px;color:#fff;font-weight:700;background:var(--ok);letter-spacing:.04em}
.bdg.WARNING{background:var(--wn)}.bdg.DANGER{background:var(--dg)}
.hint{font-size:13px;color:var(--mut);margin-top:10px;min-height:18px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.t{border:1px solid var(--bd);border-radius:6px;padding:10px 12px;background:var(--pn)}
.t .l{font-size:12px;color:var(--mut)}.t .v{font-size:24px;font-weight:650;margin-top:2px;font-variant-numeric:tabular-nums}
.ring{display:flex;align-items:center;gap:12px}
.ring svg{width:76px;flex:none}
.hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.hd b{font-size:14px;margin-right:auto}
.ws{font-size:12px;color:var(--mut);margin-bottom:6px;font-variant-numeric:tabular-nums}
canvas{width:100%;height:300px;display:block;cursor:crosshair;touch-action:pan-y}
.mid{display:grid;grid-template-columns:1fr 1.4fr;gap:12px;margin:12px 0}
@media(max-width:760px){.mid{grid-template-columns:1fr}}
.zb{display:flex;height:18px;border-radius:4px;overflow:hidden;margin:10px 0 8px;background:var(--bd)}
.zb i{display:block;height:100%;transition:width .4s}
.zl{display:grid;gap:5px;font-size:13px}.zl div{display:flex;justify-content:space-between}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
.ctl{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.ctl label{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}
input[type=range]{width:100%;accent-color:var(--ac)}
.opts{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:12px;font-size:13px}
.opts label{display:flex;gap:6px;align-items:center;cursor:pointer}
.opts .sp{flex:1}
#log{list-style:none;margin:8px 0 0;padding:0;max-height:150px;overflow:auto;font-size:13px}
#log li{padding:5px 0;border-bottom:1px solid var(--bd);cursor:pointer}
.note{font-size:12px;color:var(--mut);margin-top:12px}
body.kiosk .mid,body.kiosk #logc,body.kiosk .note{display:none}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style></head><body>
<header>
<h1>Industrial Noise Exposure Monitor</h1>
<span class="st"><span class="dot" id="dot"></span><span id="ct">Connecting</span></span>
<button id="bth" title="Switch light or dark theme">Dark mode</button>
<button id="bkm" title="Show only the dial and chart">Wall display</button>
</header>
<main>
<div id="alert" role="alert"></div>

<div class="top">
 <div class="p dial" id="dial">
  <div class="dialwrap">
   <svg viewBox="0 0 220 128" id="g"><g id="arcs"></g><g id="ticks"></g><g id="nd"><line x1="110" y1="110" x2="34" y2="110" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></g><circle cx="110" cy="110" r="6" fill="currentColor"/></svg>
   <div id="num"><span id="db">--</span> <small>dB</small></div>
  </div>
  <div class="bdg" id="bdg">--</div>
  <div class="hint" id="ttl">Waiting for data</div>
 </div>
 <div class="tiles">
  <div class="t"><div class="l">Average (LAeq)</div><div class="v" id="leq">--</div></div>
  <div class="t"><div class="l">8-hour average (TWA)</div><div class="v" id="twa">--</div></div>
  <div class="t"><div class="l">Peak</div><div class="v" id="peak">--</div></div>
  <div class="t"><div class="l">Readings</div><div class="v" id="n">--</div></div>
  <div class="t" style="grid-column:span 2"><div class="ring">
   <svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="32" fill="none" stroke="var(--bd)" stroke-width="9"/><circle id="rg" cx="40" cy="40" r="32" fill="none" stroke="var(--ok)" stroke-width="9" stroke-dasharray="201" stroke-dashoffset="201" transform="rotate(-90 40 40)" stroke-linecap="round"/></svg>
   <div><div class="l" style="font-size:12px;color:var(--mut)">Daily noise dose</div><div class="v" id="dose" style="font-size:26px;font-weight:650">--</div><div id="dsub" style="font-size:12px;color:var(--mut)">of the allowed 8-hour dose</div></div>
  </div></div>
 </div>
</div>

<div class="p">
 <div class="hd"><b>Noise level over time</b>
  <button data-w="30">30 s</button><button data-w="60" class="on">1 min</button><button data-w="300">5 min</button><button data-w="1800">30 min</button>
  <button id="bp">Pause</button></div>
 <div class="ws" id="ws">--</div>
 <canvas id="ch" aria-label="Live noise chart"></canvas>
 <div class="hint" id="tip">Move over the chart to read a value. The strip under the line shows the status at each moment.</div>
</div>

<div class="mid">
 <div class="p"><b style="font-size:14px">Time spent in each zone</b>
  <div class="zb"><i id="z0" style="background:var(--ok)"></i><i id="z1" style="background:var(--wn)"></i><i id="z2" style="background:var(--dg)"></i></div>
  <div class="zl">
   <div><span><span class="sw" style="background:var(--ok)"></span>Safe</span><span id="t0">0 s</span></div>
   <div><span><span class="sw" style="background:var(--wn)"></span>Warning</span><span id="t1">0 s</span></div>
   <div><span><span class="sw" style="background:var(--dg)"></span>Danger</span><span id="t2">0 s</span></div>
  </div>
  <div class="note" style="margin-top:8px">Counted while this page is open.</div>
 </div>
 <div class="p"><b style="font-size:14px">Device settings</b> <span style="font-size:12px;color:var(--mut)">(sent to the ESP32 immediately)</span>
  <div class="ctl" style="margin-top:12px">
   <div><label><span>Warning level (yellow LED)</span><b><span id="vw">70</span> dB</b></label><input type="range" id="sw" min="40" max="110" step="1" value="70"></div>
   <div><label><span>Danger level (red LED and buzzer)</span><b><span id="vd">80</span> dB</b></label><input type="range" id="sd" min="50" max="120" step="1" value="80"></div>
   <div><label><span>Calibration offset</span><b><span id="vc">35</span> dB</b></label><input type="range" id="sc" min="-20" max="80" step="0.5" value="35"></div>
   <div><label><span>Exposure standard</span></label><select id="std" style="width:100%"><option value="0">NIOSH: 85 dBA, 3 dB exchange</option><option value="1">OSHA: 90 dBA, 5 dB exchange</option></select></div>
  </div>
  <div class="opts">
   <label><input type="checkbox" id="mute"> Mute buzzer on device</label>
   <label><input type="checkbox" id="snd"> Play alarm in this browser</label>
   <span class="sp"></span><button id="csv">Download CSV</button><button id="rst">Reset statistics</button>
  </div>
 </div>
</div>

<div class="p" id="logc"><b style="font-size:14px">Alert log</b> <span style="font-size:12px;color:var(--mut)">Select an entry to see its time on the chart.</span><ul id="log"></ul></div>
<div class="note">Readings come from an analog microphone, so they are relative levels and not certified dBA. Use the calibration slider against a reference sound level meter.</div>
</main>
<script>
const $=id=>document.getElementById(id),Q=new URLSearchParams(location.search),DEMO=Q.has('demo');
const hist=[],ev=[],zone=[0,0,0],ZI={SAFE:0,WARNING:1,DANGER:2},CL=['#2f9e5e','#e0a100','#d43f3a'];
let cur=null,lastN=-1,win=60,paused=false,frozen=0,hover=null,busy=0,prev='SAFE',disp=30,lat=0,mark=null,arcKey='',ac=null;
const T=t=>new Date(t).toLocaleTimeString(),F=s=>s<60?Math.round(s)+' s':Math.floor(s/60)+' min '+Math.round(s%60)+' s';
const zc=(v,c)=>v>=c.danger?2:v>=c.warn?1:0;

/* ---- device link ---- */
function send(p){busy=Date.now()+1500;if(DEMO){for(const k in p)sim[k]=+p[k];return}return fetch('/set?'+new URLSearchParams(p)).catch(()=>{})}
async function tick(){
 const t0=performance.now();
 try{
  const d=DEMO?simData():await (await fetch('/data',{cache:'no-store'})).json();
  lat=Math.round(performance.now()-t0);render(d);
 }catch(e){$('dot').className='dot';$('ct').textContent='Cannot reach the ESP32. Check Wi-Fi and the address.'}
 setTimeout(tick,200);
}

/* ---- dial ---- */
const A0=Math.PI,P=v=>Math.max(0,Math.min(1,(v-30)/80));
const pt=(f,r)=>{const a=Math.PI*f;return[(110-r*Math.cos(a)).toFixed(1),(110-r*Math.sin(a)).toFixed(1)]};
function arc(f0,f1,r,w,c){const a=pt(f0,r),b=pt(f1,r);return'<path d="M'+a+' A'+r+' '+r+' 0 0 1 '+b+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"/>'}
function buildDial(w,d){
 const k=w+'/'+d;if(k===arcKey)return;arcKey=k;
 $('arcs').innerHTML=arc(0,P(w),84,14,CL[0])+arc(P(w),P(d),84,14,CL[1])+arc(P(d),1,84,14,CL[2]);
 let t='';for(let v=30;v<=110;v+=10){const a=pt(P(v),70),b=pt(P(v),63),c=pt(P(v),54);
  t+='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="var(--mut)" stroke-width="1.5"/><text x="'+c[0]+'" y="'+(+c[1]+3)+'" text-anchor="middle" font-size="8" fill="var(--mut)">'+v+'</text>'}
 $('ticks').innerHTML=t;
}
function anim(){
 if(cur){disp+=(cur.db-disp)*.22;$('nd').setAttribute('transform','rotate('+(P(disp)*180).toFixed(1)+' 110 110)')}
 requestAnimationFrame(anim);
}

/* ---- render ---- */
function render(d){
 cur=d;
 if(d.n!==lastN){
  const dn=lastN<0||d.n<lastN?1:Math.min(d.n-lastN,10);lastN=d.n;
  hist.push({t:Date.now(),db:d.db,z:zc(d.db,d)});zone[ZI[d.status]]+=dn*.2;
  const cut=Date.now()-1800000;while(hist.length&&hist[0].t<cut)hist.shift();
 }
 buildDial(d.warn,d.danger);
 $('db').textContent=d.db.toFixed(1);
 $('dial').className='p dial '+d.status;$('bdg').className='bdg '+d.status;$('bdg').textContent=d.status;
 $('leq').textContent=d.leq.toFixed(1)+' dB';$('twa').textContent=d.twa.toFixed(1)+' dB';
 $('peak').textContent=d.peak.toFixed(1)+' dB';$('n').textContent=d.n;
 $('dose').textContent=d.dose.toFixed(1)+' %';
 const rg=$('rg');rg.setAttribute('stroke-dashoffset',201*(1-Math.min(d.dose,100)/100));
 rg.setAttribute('stroke',d.dose>=100?CL[2]:d.dose>=50?CL[1]:CL[0]);
 $('ttl').textContent=d.dose>=100?'Daily dose used up.':d.ttl<0?'Below 80 dB, so no dose is building.':'At this level, the daily dose is full in '+F(d.ttl)+'.';
 const a=$('alert');
 if(d.dose>=100){a.style.display='block';a.textContent='Daily noise dose exceeded ('+d.dose.toFixed(0)+'%). Move the worker out of the noise.'}
 else if(d.status==='DANGER'){a.style.display='block';a.textContent='Danger: '+d.db.toFixed(1)+' dB. Hearing protection is required.'}
 else a.style.display='none';
 $('dot').className='dot'+(d.live?' on':'');
 $('ct').textContent=d.live?(DEMO?'Demo data':'Live, '+lat+' ms'):'Connected, waiting for microphone data';
 if(d.status!==prev){
  if(d.status!=='SAFE'){ev.unshift({s:d.status,db:d.db,t:Date.now()});if(ev.length>40)ev.pop();logR();beep(d.status)}
  prev=d.status;
 }
 const tot=zone[0]+zone[1]+zone[2]||1;
 for(let i=0;i<3;i++){$('z'+i).style.width=(zone[i]/tot*100)+'%';$('t'+i).textContent=F(zone[i])+' ('+Math.round(zone[i]/tot*100)+'%)'}
 if(Date.now()>busy){
  $('sw').value=d.warn;$('vw').textContent=d.warn;$('sd').value=d.danger;$('vd').textContent=d.danger;
  $('sc').value=d.cal;$('vc').textContent=d.cal;$('mute').checked=d.mute;$('std').value=d.std;
 }
}
function logR(){
 $('log').innerHTML=ev.length?ev.map((e,i)=>'<li data-i="'+i+'"><b style="color:'+CL[ZI[e.s]]+'">'+e.s+'</b> '+e.db.toFixed(1)+' dB at '+T(e.t)+'</li>').join(''):'<li style="color:var(--mut)">No alerts yet.</li>';
}
$('log').onclick=e=>{const li=e.target.closest('li[data-i]');if(!li)return;const x=ev[+li.dataset.i];mark=x.t;
 if(Date.now()-x.t>win*1000){win=[30,60,300,1800].find(w=>w*1000>Date.now()-x.t)||1800;setWin()}
 $('tip').textContent=x.s+' alert: '+x.db.toFixed(1)+' dB at '+T(x.t)};

/* ---- audio ---- */
let au=null;
function beep(s){
 if(!$('snd').checked||s==='SAFE')return;
 try{au=au||new(window.AudioContext||window.webkitAudioContext)();const o=au.createOscillator(),g=au.createGain();
  o.frequency.value=s==='DANGER'?880:520;g.gain.value=.08;o.connect(g);g.connect(au.destination);o.start();o.stop(au.currentTime+(s==='DANGER'?.5:.2))}catch(e){}
}

/* ---- chart ---- */
function draw(){
 const c=$('ch'),r=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;
 if(c.width!==Math.round(w*r)||c.height!==Math.round(h*r)){c.width=Math.round(w*r);c.height=Math.round(h*r)}
 const x=c.getContext('2d');x.setTransform(r,0,0,r,0,0);x.clearRect(0,0,w,h);
 if(!cur)return;
 const st=getComputedStyle(document.documentElement),mut=st.getPropertyValue('--mut').trim(),tx=st.getPropertyValue('--tx').trim();
 const now=paused?frozen:Date.now(),span=win*1000,t0=now-span,vis=hist.filter(p=>p.t>=t0-1000&&p.t<=now);
 let pk=0,mn=999,sm=0;vis.forEach(p=>{pk=Math.max(pk,p.db);mn=Math.min(mn,p.db);sm+=p.db});
 $('ws').textContent=vis.length?'In this window: lowest '+mn.toFixed(1)+' dB, average '+(sm/vis.length).toFixed(1)+' dB, highest '+pk.toFixed(1)+' dB':'No data yet';
 const lo=30,hi=Math.max(100,Math.ceil((pk+5)/10)*10),L=34,B=20,S=10,Tp=6,pw=w-L-8,ph=h-B-S-Tp-4;
 const Y=v=>Tp+ph*(1-(v-lo)/(hi-lo)),X=t=>L+pw*(t-t0)/span;
 x.font='11px "Segoe UI",system-ui';x.setLineDash([]);x.lineWidth=1;
 for(let v=lo;v<=hi;v+=10){x.strokeStyle='rgba(120,140,150,.25)';x.beginPath();x.moveTo(L,Y(v));x.lineTo(w-8,Y(v));x.stroke();x.fillStyle=mut;x.fillText(v,5,Y(v)+4)}
 for(let i=0;i<=4;i++){const s=Math.round(win*(1-i/4));x.fillStyle=mut;x.fillText(i==4?'now':'-'+(s>=60?Math.round(s/60)+'m':s+'s'),L+pw*i/4-(i==4?16:10),h-4)}
 [[cur.warn,CL[1]],[cur.danger,CL[2]]].forEach(a=>{x.setLineDash([6,4]);x.strokeStyle=a[1];x.beginPath();x.moveTo(L,Y(a[0]));x.lineTo(w-8,Y(a[0]));x.stroke()});
 x.setLineDash([]);
 for(let i=1;i<vis.length;i++){const a=vis[i-1],b=vis[i];x.fillStyle=CL[b.z];x.fillRect(X(a.t),Tp+ph+4,Math.max(1,X(b.t)-X(a.t)+.5),S)}
 x.lineWidth=2.2;x.lineJoin='round';let pc=-1;
 for(let i=1;i<vis.length;i++){const a=vis[i-1],b=vis[i];
  if(b.z!==pc){if(pc>=0)x.stroke();x.beginPath();x.strokeStyle=CL[b.z];x.moveTo(X(a.t),Y(a.db));pc=b.z}
  x.lineTo(X(b.t),Y(b.db))}
 if(pc>=0)x.stroke();
 if(mark&&mark>=t0&&mark<=now){x.strokeStyle=tx;x.lineWidth=1;x.setLineDash([2,3]);x.beginPath();x.moveTo(X(mark),Tp);x.lineTo(X(mark),Tp+ph);x.stroke();x.setLineDash([])}
 if(hover!==null&&vis.length){
  let b=vis[0],bd=1e9;vis.forEach(p=>{const q=Math.abs(X(p.t)-hover);if(q<bd){bd=q;b=p}});
  x.strokeStyle=mut;x.lineWidth=1;x.beginPath();x.moveTo(X(b.t),Tp);x.lineTo(X(b.t),Tp+ph);x.stroke();
  x.fillStyle=CL[b.z];x.beginPath();x.arc(X(b.t),Y(b.db),5,0,7);x.fill();
  $('tip').textContent=b.db.toFixed(1)+' dB at '+T(b.t)+' ('+['safe','warning','danger'][b.z]+')';
 }
}
const cv=$('ch');
cv.addEventListener('pointermove',e=>hover=e.offsetX);
cv.addEventListener('pointerleave',()=>hover=null);
function setWin(){document.querySelectorAll('[data-w]').forEach(o=>o.classList.toggle('on',+o.dataset.w===win))}
document.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{win=+b.dataset.w;setWin()});
$('bp').onclick=()=>{paused=!paused;if(paused)frozen=Date.now();$('bp').textContent=paused?'Resume':'Pause';$('bp').classList.toggle('on',paused)};

/* ---- controls ---- */
[['sw','warn','vw'],['sd','danger','vd'],['sc','cal','vc']].forEach(a=>{
 const el=$(a[0]);el.addEventListener('input',()=>{busy=Date.now()+1500;$(a[2]).textContent=el.value});
 el.addEventListener('change',()=>{const o={};o[a[1]]=el.value;send(o)});
});
$('mute').onchange=e=>send({mute:e.target.checked?1:0});
$('std').onchange=e=>send({std:e.target.value});
$('snd').onchange=e=>{if(e.target.checked)beep('WARNING')};
$('rst').onclick=async()=>{
 if(!confirm('Reset all statistics on the device and this page?'))return;
 if(DEMO)resetSim();else await fetch('/reset');
 hist.length=0;ev.length=0;zone.fill(0);mark=null;lastN=-1;logR();
};
$('csv').onclick=()=>{
 const t='time,db,status\n'+hist.map(p=>new Date(p.t).toISOString()+','+p.db.toFixed(1)+','+['SAFE','WARNING','DANGER'][p.z]).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download='noise_log.csv';a.click();
};
$('bth').onclick=()=>{const dk=document.documentElement.dataset.t!=='dark';document.documentElement.dataset.t=dk?'dark':'';$('bth').textContent=dk?'Light mode':'Dark mode'};
$('bkm').onclick=()=>{const k=document.body.classList.toggle('kiosk');$('bkm').classList.toggle('on',k);$('bkm').textContent=k?'Show all panels':'Wall display'};

/* ---- demo mode: open the page with ?demo to preview without the device ---- */
let sim={};
function resetSim(){sim={db:45,dose:0,peak:0,n:0,e:0,t:0,warn:sim.warn||70,danger:sim.danger||80,cal:sim.cal??35,mute:sim.mute||0,std:sim.std||0}}
resetSim();
function simData(){
 sim.t+=.2;const base=48+10*Math.sin(sim.t/9)+(Math.sin(sim.t/23)>.55?30:0);
 sim.db=Math.max(35,Math.min(108,sim.db+(base-sim.db)*.25+(Math.random()-.5)*5));
 sim.n++;sim.peak=Math.max(sim.peak,sim.db);sim.e+=Math.pow(10,sim.db/10);
 const crit=sim.std?90:85,ex=sim.std?5:3,al=8/Math.pow(2,(sim.db-crit)/ex);
 if(sim.db>=80)sim.dose+=.2/3600/al*100*60;
 const sta=sim.db>=sim.danger?'DANGER':sim.db>=sim.warn?'WARNING':'SAFE';
 return{db:+sim.db.toFixed(1),status:sta,leq:10*Math.log10(sim.e/sim.n),dose:sim.dose,twa:sim.dose>0?crit+ex/Math.log10(2)*Math.log10(sim.dose/100):0,peak:sim.peak,n:sim.n,
  warn:sim.warn,danger:sim.danger,cal:sim.cal,mute:!!sim.mute,std:sim.std,ttl:sim.db>=80?Math.round(Math.max(0,100-sim.dose)/100*al*3600/60):-1,live:true};
}
logR();setWin();tick();anim();setInterval(draw,66);
</script></body></html>
)HTML";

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