/* Diesel Heater page core v1.9.4 - shared by every page style (burner / lcd / dash). Adds room sensor + auto modes.
   Each style page defines draw(j,d) and has #hdr, #alert and #common placeholders. */
(function(){
var W=window,doc=document;
function $(i){return doc.getElementById(i)}
W.$=$;
var H=W.H={j:null,d:null,unit:'C',unitHold:0,hist:null,gUnit:'',showDb:false};
try{H.showDb=localStorage.getItem('heaterLinkDb')==='1'}catch(e){}
var THEMES=[['burner','Burner'],['lcd','LCD'],['dash','Dash']];
var PH={IDLE:['OFF','Standby'],START:['STARTING','Start requested'],FAN:['FAN UP','Fan spinning up'],
 PREHEAT:['PREHEAT','Glow plug heating'],IGNITION:['IGNITION','Fuel on, lighting'],RUN:['RUN','Burning'],
 SHUTDOWN:['SHUTDOWN','Fuel off, burning out'],CLEARING:['CLEARING','Glow plug clearing the chamber'],
 PURGE:['PURGE','Fan cooling the chamber'],COOL:['COOLING','Cooling down'],FAULT:['FAULT','Stopped on a fault'],
 THERMO:['THERMOSTAT','LCD is setting the heat from its own sensor'],
 UNK:['WAITING','Waiting for the heater']};
W.PH=PH;

var css=':root{--bg:#0d1117;--panel:#161c24;--line:#2a323d;--fg:#e8edf2;--fg2:#c5cdd6;--dim:#9aa3ad;--acc:#ff8c32;--accFg:#1a0b00;'+
'--warn:#ffb000;--warnBg:#2e2306;--warnFg:#ffe0a0;--bad:#ff5a4d;--badBg:#3a1210;--badFg:#ffc4be;--logBg:#0a0e13;--logFg:#a9b4c0;'+
'--gLine:#ffb347;--gRun:#ff8c32;--gCool:#4aa8e8;--grid:#232a33;color-scheme:dark}'+
'body{margin:0;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}'+
'.wrap{max-width:480px;margin:0 auto;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px}'+
'.c-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}'+
'.c-title{display:flex;align-items:center;gap:5px}.c-cog{color:var(--fg);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:3px 7px;font-size:18px;cursor:pointer}'+
'.c-wx{font-size:14px;font-weight:700;color:var(--fg2);white-space:nowrap}'+
'.c-settings{margin-top:8px}.c-settings form,.c-settings fieldset,.c-settings label{display:grid;gap:5px}.c-settings fieldset{margin:0 0 8px;border:1px solid var(--line);border-radius:8px;padding:8px}.c-settings input,.c-settings select{min-width:0;padding:6px;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:6px}.c-settings label.c-check{display:flex;align-items:center}.c-settings p{margin:2px 0}'+
'.c-top h1{margin:0;font-size:20px;font-weight:700;white-space:nowrap}'+
'.c-sub{font-size:12px;color:var(--dim);margin-top:2px}'+
'.c-ctl{display:flex;gap:6px;align-items:center}'+
'.c-sel{-webkit-appearance:none;appearance:none;background:var(--panel) url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 10 6%27%3E%3Cpath d=%27M1 1l4 4 4-4%27 fill=%27none%27 stroke=%27%239aa3ad%27 stroke-width=%271.6%27/%3E%3C/svg%3E") no-repeat right 9px center/10px 6px;'+
'color:var(--fg);border:1px solid var(--line);border-radius:10px;padding:8px 26px 8px 10px;font:700 14px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer}'+
'.c-seg{display:flex;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}'+
'.c-seg button{padding:8px 11px;border:0;font-size:15px;font-weight:700;background:transparent;color:var(--dim);cursor:pointer}'+
'.c-seg button.sel{background:var(--acc);color:var(--accFg)}'+
'.c-alert{display:none;gap:10px;align-items:flex-start;border-radius:12px;padding:10px 12px;font-size:14px;font-weight:600;line-height:1.35;border:1px solid}'+
'.c-alert svg{flex:none;margin-top:1px}'+
'.c-alert .c-atx{flex:1}'+
'.c-keep{display:none;flex:none;align-self:center;border:0;border-radius:9px;padding:8px 12px;font:800 14px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--warn);color:#1a1200;cursor:pointer}'+
'.c-note{font-size:12px;color:var(--dim)}.c-note b{color:var(--fg2)}'+
'.c-alert.warn{display:flex;background:var(--warnBg);border-color:var(--warn);color:var(--warnFg)}'+
'.c-alert.bad{display:flex;background:var(--badBg);border-color:var(--bad);color:var(--badFg)}'+
'.c-common{display:flex;flex-direction:column;gap:12px}'+
'.c-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}'+
'.c-st{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 10px;min-width:0}'+
'.c-st span{display:block;font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--dim);text-transform:uppercase;white-space:nowrap}'+
'.c-st b{display:block;margin-top:3px;font-size:17px;font-weight:800;color:var(--fg);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
'.c-st b.warn{color:var(--warn)}.c-st b.bad{color:var(--bad)}'+
'.c-card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px}'+
'.c-gh{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;font-weight:700;letter-spacing:.06em;color:var(--dim);text-transform:uppercase}'+
'.c-gh b{color:var(--fg);font-weight:700;letter-spacing:0;text-transform:none}'+
'#cGraph{width:100%;height:auto;display:block;margin-top:6px;touch-action:pan-y}'+
'.g-grid{stroke:var(--grid);stroke-width:1}.g-ax{font:600 10px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;fill:var(--dim)}'+
'.g-line{fill:none;stroke:var(--gLine);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.g-area{fill:var(--gLine);opacity:.12}'+
'.g-x{stroke:var(--dim);stroke-width:1;stroke-dasharray:3 3}.g-dot{fill:var(--gLine);stroke:var(--panel);stroke-width:2}'+
'.g-tip{font:700 11px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;fill:var(--fg)}.g-empty{font:600 12px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;fill:var(--dim)}'+
'.c-leg{display:flex;gap:12px;align-items:center;margin-top:6px;font-size:11px;color:var(--dim)}'+
'.c-leg i{display:inline-block;width:12px;height:5px;border-radius:2px;margin-right:4px;vertical-align:middle}'+
'.c-btn.c-hist{display:flex;align-items:center;justify-content:center;box-sizing:border-box;text-decoration:none;font-weight:700;color:var(--acc)}'+
'.c-btn{height:40px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--fg2);font-size:13px;cursor:pointer;width:100%}'+
'.c-log{background:var(--logBg);border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1.45;color:var(--logFg);white-space:pre-wrap;max-height:180px;overflow-y:auto}'+
'.c-th{display:flex;flex-direction:column;gap:10px}'+
'.c-thh{display:flex;justify-content:space-between;align-items:flex-end;gap:8px}'+
'.c-k{display:block;font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--dim);text-transform:uppercase}'+
'.c-room{font-size:34px;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:var(--fg)}'+
'.c-room small{font-size:16px;font-weight:700;color:var(--dim);margin-left:2px}'+
'.c-rh{font-size:13px;font-weight:700;color:var(--dim);text-align:right}'+
'.c-mode{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}'+
'.c-mode button{padding:9px 4px;font-size:13px}'+
'.c-mode button.arm{background:var(--warn);color:#1a1200}'+
'.c-tmsg{font-size:13px;font-weight:600;color:var(--fg2);min-height:17px}'+
'.c-tset{display:flex;flex-direction:column;gap:8px}'+
'.c-row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px;color:var(--fg2)}'+
'.c-row small{display:block;font-size:11px;color:var(--dim)}'+
'.c-step{display:flex;align-items:center;gap:6px}'+
'.c-step button{width:38px;height:36px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--fg);font-size:20px;font-weight:700;cursor:pointer;padding:0}'+
'.c-step b{min-width:64px;text-align:center;font-size:18px;font-variant-numeric:tabular-nums;color:var(--fg)}'+
'.c-more summary{cursor:pointer;font-size:13px;font-weight:700;color:var(--dim);padding:4px 0}'+
'.c-more[open] summary{margin-bottom:8px}'+
'.c-tog{-webkit-appearance:none;appearance:none;flex:none;width:46px;height:28px;margin:0;border-radius:14px;background:var(--line);position:relative;cursor:pointer;transition:background .15s}'+
'.c-tog::before{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--fg2);transition:transform .15s,background .15s}'+
'.c-tog:checked{background:var(--acc)}.c-tog:checked::before{transform:translateX(18px);background:#fff}'+
'.c-tog:focus-visible{outline:2px solid var(--acc);outline-offset:2px}'+
'.c-sh{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);border-top:1px solid var(--line);padding-top:8px;margin-top:2px}'+
'.c-row.dis{opacity:.45}'+
'.c-hiv{font-size:18px;color:var(--fg)}'+
'#rGraph{width:100%;height:auto;display:block;margin-top:4px}'+
'.g-sp{stroke:var(--acc);stroke-width:1.5;stroke-dasharray:5 4}.g-spl{font:700 10px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;fill:var(--acc)}'+
'.g-room{fill:none;stroke:var(--fg2);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}'+
'@media(max-width:370px){.c-top h1{font-size:16px}.c-top .c-seg button{padding:6px}.c-top .c-sel{max-width:86px}}'+
'@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}';
var st=doc.createElement('style');st.textContent=css;doc.head.insertBefore(st,doc.head.firstChild);

function build(){
 var h=$('hdr'),opts='';
 THEMES.forEach(function(t){opts+='<option value="'+t[0]+'"'+(t[0]==W.THEME?' selected':'')+'>'+t[1]+'</option>'});
 if(h)h.innerHTML='<div class="c-top"><div class="c-title"><h1>Diesel Heater</h1><button type="button" class="c-cog" id="openSettings" aria-label="Settings" aria-controls="dieselSettings" aria-expanded="false">&#9881;</button><span id="cWx" class="c-wx" role="img" hidden></span></div><div class="c-ctl">'+
  '<select id="cTheme" class="c-sel" aria-label="Page style">'+opts+'</select>'+
  '<div class="c-seg"><button id="uC" aria-label="Show Celsius">&deg;C</button><button id="uF" aria-label="Show Fahrenheit">&deg;F</button></div>'+
   '</div></div><div class="c-sub" id="cSub">Connecting…</div>'+
  '<section id="dieselSettings" class="c-settings c-card" aria-label="Settings" hidden>'+
  '<form id="networkSettings"><fieldset disabled><legend>Network</legend>'+
  '<p id="networkStatus" class="c-note" role="status"></p>'+
  '<button type="button" class="c-btn" id="scanWifi">Scan for Wi-Fi</button>'+
  '<label>Nearby networks<select id="wifiResults"><option value="">Choose a network</option></select></label>'+
  '<label>Home Wi-Fi SSID<input name="homeSsid" maxlength="32" placeholder="Leave blank for hotspot only"></label>'+
  '<label>Wi-Fi password<input type="password" name="homePass" maxlength="63" autocomplete="new-password"></label>'+
  '<label class="c-check"><input type="checkbox" name="homeOpen" value="1"> Open home network</label>'+
  '<label>Hotspot SSID<input name="hotspotSsid" maxlength="32" required></label>'+
  '<label>New hotspot password<input type="password" name="hotspotPass" maxlength="63" autocomplete="new-password" placeholder="Leave blank to keep saved password"></label>'+
  '<button id="saveNetwork" class="c-btn">Save network settings</button></fieldset>'+
  '<p id="networkResult" class="c-note" role="status"></p></form>'+
  '<form id="timeSettings"><fieldset disabled><legend>Date &amp; Time</legend>'+
  '<label>Heater timezone<input name="zone" placeholder="America/Toronto" required></label>'+
  '<button type="button" id="usePhoneZone" class="c-btn">Use phone timezone</button>'+
  '<button id="syncClock" class="c-btn">Sync from phone</button></fieldset>'+
  '<p id="clockResult" class="c-note" role="status"></p></form>'+
  '<form id="controllerSettings"><fieldset disabled><legend>Controller type</legend>'+
  '<label>Profile<select id="controllerType"><option value="standard">Standard BlueWire</option><option value="monitor">Listen-only (unknown controller)</option></select></label>'+
  '<button id="saveController" class="c-btn">Save controller type</button></fieldset>'+
  '<p id="controllerResult" class="c-note" role="status"></p></form>'+
  '<form id="roomSensorSettings"><fieldset disabled><legend>Room sensor</legend>'+
  '<p id="boardLine" class="c-note">Board</p>'+
  '<label>Temperature sensor<select id="roomSensor"><option value="dht22">DHT22</option><option value="ds18b20">DS18B20</option></select></label>'+
  '<button id="saveRoomSensor" class="c-btn">Save room sensor</button></fieldset>'+
  '<p id="roomSensorResult" class="c-note" role="status"></p></form>'+
  '<form id="weatherSettings"><fieldset disabled><legend>Outside weather</legend>'+
  '<p id="weatherStatus" class="c-note">Open-Meteo outside temperature for the header and frost guard.</p>'+
  '<button type="button" id="locateMe" class="c-btn">Use this device\'s location</button>'+
  '<label>Place, or latitude,longitude<input name="place" maxlength="60" placeholder="Banff or 51.18,-115.57" required></label>'+
  '<button id="saveWeather" class="c-btn">Save location</button>'+
  '<button type="button" id="clearWeather" class="c-btn">Clear location</button></fieldset>'+
  '<p id="weatherResult" class="c-note" role="status"></p></form></section>';
 var a=$('alert');
 if(a){a.className='c-alert';a.setAttribute('role','status');
  a.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3L22 20H2Z M12 9v5 M12 17.2v.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span id="cAlertT" class="c-atx"></span><button id="cKeep" class="c-keep">Keep running</button>';}
 var c=$('common');
 if(c){c.className='c-common';c.innerHTML=
  '<div class="c-card c-th">'+
  '<div class="c-thh"><div><span class="c-k">Room</span><div class="c-room" id="tRoom">--</div></div><div class="c-rh" id="tRh"></div></div>'+
  '<div class="c-seg c-mode" id="tMode"><button data-m="manual">Manual</button><button data-m="thermo">Thermostat</button><button data-m="frost">Frost guard</button></div>'+
  '<div class="c-tmsg" id="tMsg"></div>'+
  '<div class="c-tmsg" id="tGuard" style="opacity:.75"></div>'+
  '<div class="c-tset" id="tThermo">'+stepRow('sp','Hold the room at','')+'</div>'+
  '<div class="c-tset" id="tFrost">'+stepRow('frostOn','Start when it drops to','')+stepRow('frostOff','Run until it reaches','then shut off')+stepRow('frostLvl','Run at level','low and long is easiest on the heater')+'</div>'+
  '<details class="c-more"><summary>More settings</summary><div class="c-tset">'+
   '<div class="c-tset" id="mThermo"><div class="c-sh">Thermostat</div>'+
    togRow('thStart','Start the heater on its own','when the room cools to the restart point')+
    stepRow('onBand','Restart when this far','below the setpoint')+
    togRow('thFull','Full power to warm up','level 6 until close, then it steps down')+
    stepRow('ease','Full power until within','of the setpoint')+
    togRow('thSmooth','Smooth hold','eases in, then finds the level that holds the room')+
    togRow('shutoff','Shut off when warm','otherwise it idles at level 1')+
    stepRow('offBand','Shut off when this far','above the setpoint (5 min at idle)')+
   '</div>'+
   '<div class="c-tset" id="mFrost"><div class="c-sh">Frost guard</div>'+
    togRow('frBoost','Boost if it keeps dropping','level 5 when it falls well below the start temp')+
    togRow('frIdle','Idle on cold nights','if a stop would mean a restart soon, it idles at level 1 instead of cycling - predicted from how fast the room cools and the outside temperature')+
    stepRow('coldRest','Cold night if it restarts within','of the last stop')+
    '<div class="c-note" id="fLearn"></div>'+
   '</div>'+
   '<div class="c-tset"><div class="c-sh">Both modes</div>'+
    togRow('dispManual','Heater display takes over','STOP on the heater\'s own display switches to Manual')+
    stepRow('minRun','Minimum run','before an auto stop')+stepRow('minOff','Minimum rest','before an auto restart')+
   '</div>'+
   '<div class="c-tset"><div class="c-sh">Chamber guard (every mode, Manual too)</div>'+
    togRow('chGuard','Keep the chamber hot','adds up to 2 levels if the chamber runs cold for 3 min while lit - stops it coking up')+
    stepRow('chFloor','Chamber floor','raise a level below this')+
   '</div>'+
   '<div class="c-tset"><div class="c-sh">Safety</div>'+
    '<div class="c-row"><span>Master shut-off<small id="tHiSub">heater off in every mode; no starts until it cools</small></span><b id="tHiV" class="c-hiv">--</b></div>'+
    togRow('mtOn','Keep-running check (Manual)','asks if you still need it, shuts off 15 min later if nobody answers')+
    stepRow('mtMin','Ask after','of running in Manual')+
   '</div>'+

  '</div></details>'+
  '<div><div class="c-gh"><span>Room &middot; last hour</span><b id="rNow"></b></div><svg id="rGraph" viewBox="0 0 340 110" role="img" aria-label="Room temperature over the last hour"></svg></div>'+
  '</div>'+
  '<div class="c-stats">'+
  '<div class="c-st"><span>Idle volts</span><b id="sV">--</b></div>'+
  '<div class="c-st"><span>This run</span><b id="sRun">--</b></div>'+
  '<div class="c-st"><span>Light-up</span><b id="sLight">--</b></div>'+
  '<div class="c-st"><span id="sTodayL">Today</span><b id="sToday">--</b></div>'+
  '<div class="c-st"><span>Total</span><b id="sTot">--</b></div>'+
  '<div class="c-st"><span>Starts</span><b id="sStarts">--</b></div></div>'+
  '<a class="c-btn c-hist" href="/history">History &middot; run time by hour, day and month &rsaquo;</a>'+
  '<div class="c-card"><div class="c-gh"><span>Chamber &middot; last hour</span><b id="gPeak"></b></div>'+
  '<svg id="cGraph" viewBox="0 0 340 124" role="img" aria-label="Chamber temperature over the last hour"></svg>'+
  '<div class="c-leg"><span><i style="background:var(--gRun)"></i>Running</span><span><i style="background:var(--gCool)"></i>Cooling</span><span><i style="background:var(--bad)"></i>Fault</span></div></div>'+
  (W.NOPOLL?'':'<button class="c-btn" id="cPoll">Chamber poll: -</button>')+
  '<div class="c-log" id="cLog"></div>'+
  '<a class="c-btn c-hist" href="/logs.txt" download>Download logs</a>';}
 if($('uC')){$('uC').onclick=function(){setUnit('C')};$('uF').onclick=function(){setUnit('F')};}
 if($('cTheme'))$('cTheme').onchange=function(){setTheme(this.value)};
 if($('cPoll'))$('cPoll').onclick=function(){cyclePoll()};
 if($('cKeep'))$('cKeep').onclick=function(){this.style.display='none';fetch('/api/keep').then(function(){setTimeout(tick,300)}).catch(function(){})};
 var tm=$('tMode');
 if(tm)[].forEach.call(tm.children,function(b){b.onclick=function(){modeTap(b.getAttribute('data-m'))}});
 [].forEach.call(doc.querySelectorAll('.c-step button'),function(b){b.onclick=function(){stepTap(b.getAttribute('data-k'),+b.getAttribute('data-d'))}});
 [].forEach.call(doc.querySelectorAll('.c-tog'),function(b){b.onchange=function(){var k=b.getAttribute('data-t');H.tog[k]=[b.checked,Date.now()+4000];renderTh();sendAuto(k+'='+(b.checked?1:0))}});
 var g=$('cGraph');
 if(g){g.addEventListener('pointermove',hover);g.addEventListener('pointerdown',hover);g.addEventListener('pointerleave',function(){hover(null)});}
}

W.cmd=function(c,n){
 if(H.j&&H.j.monitorOnly&&c!='chamber')return;
 if(H.d&&H.d.lcdThermo&&(c=='up'||c=='down'||c=='level'))return;
 fetch('/api/cmd?c='+c+(n!==undefined?'&n='+n:'')).then(function(){setTimeout(tick,300)}).catch(function(){});
};
W.setUnit=function(u){H.unit=u;H.unitHold=Date.now()+4000;render();fetch('/api/unit?u='+u).catch(function(){})};
W.cyclePoll=function(){var p=H.j?H.j.poll:-1;if(p<0)return;cmd('chamber',p==5?30:(p==30?0:5))};
W.mainBtn=function(){if(H.d&&H.d.action)cmd(H.d.action)};
function navigate(path){if(W.heaterNavigate)W.heaterNavigate(path);else location.href=path}
W.setTheme=function(t){fetch('/api/theme?t='+t).then(function(r){if(!r.ok)throw new Error();navigate('/')}).catch(function(){navigate('/'+t)})};
W.T=function(c){return H.unit=='F'?c*9/5+32:c};
W.fmtT=function(c,ap){return (c===null||c===undefined)?'--':(ap?'~':'')+Math.round(T(c))};
W.rgb=function(c){return 'rgb('+c[0]+','+c[1]+','+c[2]+')'};
W.mix=function(stops,x){
 if(x<=stops[0][0])return rgb(stops[0][1]);
 for(var i=1;i<stops.length;i++){if(x<=stops[i][0]){var a=stops[i-1],b=stops[i],f=(x-a[0])/(b[0]-a[0]);
  return rgb([0,1,2].map(function(k){return Math.round(a[1][k]+(b[1][k]-a[1][k])*f)}))}}
 return rgb(stops[stops.length-1][1]);
};
function pad(n){return n<10?'0'+n:''+n}
function dur(s){if(s<60)return s+' s';if(s<600)return Math.floor(s/60)+'m '+pad(s%60)+'s';if(s<3600)return Math.floor(s/60)+' min';return Math.floor(s/3600)+'h '+pad(Math.floor(s%3600/60))+'m'}
function hrs(s){return s<36000?(s/3600).toFixed(1)+' h':Math.round(s/3600)+' h'}
W.dur=dur;

// Phase from the flags, for a v1.1 bridge that doesn't send one.
function guess(st,f,p,g){
 if(st=='OFF')return 'IDLE';if(st=='FAULT')return 'FAULT';
 if(st=='RUN'){if(!f&&!p&&!g)return 'START';if(f&&!p&&!g)return 'FAN';if(f&&!p&&g)return 'PREHEAT';if(p&&g)return 'IGNITION';return 'RUN'}
 if(st=='COOL'){if(p)return 'SHUTDOWN';if(g)return 'CLEARING';if(f)return 'PURGE';return 'COOL'}
 return 'UNK';
}
function derive(j){
 var d={};
 d.dead=j.stale?'NO LINK':(j.age>5?'NO REPLY':'');
 var st=d.dead?'':j.state;d.st=st;
 d.off=st=='OFF';d.run=st=='RUN';d.cool=st=='COOL';d.fault=st=='FAULT';
 d.fan=!d.dead&&!!j.run;d.glow=!d.dead&&!!j.glow;d.pump=!d.dead&&!!j.pump;
 var ph=d.dead?'UNK':(j.phase||guess(st,d.fan,d.pump,d.glow));d.phase=ph;
 d.lcdThermo=ph=='THERMO';
 d.starting=d.run&&ph!='RUN'&&!d.lcdThermo;
 d.burn=d.run&&d.pump;
 d.level=d.run&&!d.lcdThermo?j.level:0;
 d.c=(d.dead||j.chamberC===null||j.chamberC===undefined)?null:j.chamberC;d.approx=!!j.approx;
 d.ecode=(d.fault&&j.ecode>=0)?j.ecode:-1;
 d.ecodeStr=d.ecode>=0?'E-'+pad(d.ecode):'';
 var p=PH[ph]||PH.UNK;
 d.label=d.dead?d.dead:d.lcdThermo?'THERMOSTAT':ph=='RUN'?'RUN · L'+d.level:(d.fault&&d.ecodeStr)?'FAULT '+d.ecodeStr:p[0];
 d.desc=d.dead?(j.stale?'No data from the blue-wire task':'Heater not answering'):d.lcdThermo?'LCD is setting the heat. Stop, or switch to manual to set the level.':ph=='RUN'?'Burning at level '+d.level:
  d.fault?(d.ecodeStr?'Fault '+d.ecodeStr+' · ':'')+(j.bridge>=12?'tap START to clear':'clear it on the heater display'):p[1];
 d.canClear=!j.monitorOnly&&d.fault&&j.bridge>=12;
 d.action=d.dead||j.monitorOnly?null:d.off?'on':d.run?'off':d.canClear?'on':null;
 d.actionText=j.monitorOnly?'LISTEN-ONLY':d.dead?d.dead:d.off?'START':d.run?'STOP':d.canClear?'CLEAR + START':d.fault?'FAULT':d.cool?'COOLING DOWN':'WAITING';
 d.volts=j.volts>0?j.volts:null;
 return d;
}
W.derive=derive;

// ---- room sensor + auto modes ----
var SPMAX=21.11;   // 70 F - matches SP_MAX_C on the ESP32
var TS={sp:['abs',0,SPMAX],frostOn:['abs',-20,15],frostOff:['abs',-15,SPMAX],frostLvl:['lvl',1,6],mtMin:['min',60,720,30],chFloor:['cha',60,200],
 ease:['dlt',0.5,10],onBand:['dlt',0.3,5],offBand:['dlt',0.3,6],minRun:['min',10,180],minOff:['min',5,120],coldRest:['min',30,360,15]};
// toggle -> the setting rows it controls (dimmed when it's off)
var TOG={thStart:['onBand'],thFull:['ease'],thSmooth:[],shutoff:['offBand'],frBoost:[],frIdle:['coldRest'],dispManual:[],chGuard:['chFloor'],mtOn:['mtMin']};
// settings live in three places in /api/status; the page treats them as one list
function cfgAll(){var j=H.j||{},a=j.auto||{},sf=j.safe||{},o={};for(var k in a)o[k]=a[k];
 if(sf.mtMin!==undefined){o.mtOn=sf.mtOn;o.mtMin=sf.mtMin}return o}
H.pend={};H.pendT=null;H.armMode=null;H.armUntil=0;H.tog={};
function togRow(k,label,sub){return '<div class="c-row"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><input type="checkbox" class="c-tog" data-t="'+k+'" id="g_'+k+'" aria-label="'+label+'"></div>'}
function tval(k){var t=H.tog[k];if(t&&Date.now()<t[1])return t[0];return cfgAll()[k]}
function stepRow(k,label,sub){return '<div class="c-row" id="r_'+k+'"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><div class="c-step"><button data-k="'+k+'" data-d="-1" aria-label="'+label+' down">&minus;</button><b id="v_'+k+'">--</b><button data-k="'+k+'" data-d="1" aria-label="'+label+' up">+</button></div></div>'}
W.stepRow=stepRow;
function isF(){return H.unit=='F'}
function aval(k){return H.pend[k]!==undefined?H.pend[k]:cfgAll()[k]}
function fmtV(k,v){
 if(v===undefined||v===null)return '--';
 var t=TS[k][0],F=isF();
 if(t=='min'&&v>=120&&v%60==0)return v/60+' h';
 if(t=='min'&&v>90)return Math.floor(v/60)+'h '+pad(v%60)+'m';
 if(t=='abs')return F?Math.round(v*9/5+32)+'\u00b0':(Math.round(v*2)/2).toFixed(1)+'\u00b0';
 if(t=='dlt')return F?Math.round(v*9/5)+'\u00b0':(Math.round(v*2)/2).toFixed(1)+'\u00b0';
 if(t=='lvl')return 'L'+v;
 if(t=='cha')return F?Math.round(v*9/5+32)+'\u00b0':Math.round(v)+'\u00b0';
 return v+' min';
}
function stepTap(k,d){
 var v=aval(k);if(v===undefined)return;
 var t=TS[k][0],F=isF(),n;
 if(t=='abs')n=F?((Math.round(v*9/5+32)+d)-32)*5/9:Math.round(v*2)/2+d*0.5;
 else if(t=='dlt')n=F?(Math.round(v*9/5)+d)*5/9:Math.round(v*2)/2+d*0.5;
 else if(t=='lvl')n=v+d;else if(t=='cha')n=Math.round(v/5)*5+d*5;else n=v+d*(TS[k][3]||5);
 n=Math.max(TS[k][1],Math.min(TS[k][2],n));
 if(t=='abs'||t=='dlt')n=Math.round(n*100)/100;
 if(k=='frostOff'&&n<aval('frostOn')+1)n=aval('frostOn')+1;
 if(k=='frostOn'&&n>aval('frostOff')-1)n=aval('frostOff')-1;
 H.pend[k]=n;renderTh();
 clearTimeout(H.pendT);H.pendT=setTimeout(flushPend,700);
}
function flushPend(){
 var q=[];for(var k in H.pend)q.push(k+'='+H.pend[k]);
 if(!q.length)return;
 sendAuto(q.join('&'),function(){setTimeout(function(){H.pend={};},2500)});
}
function sendAuto(q,done){fetch('/api/auto?'+q).then(function(r){if(!r.ok)return r.text().then(function(t){$('tMsg').textContent=t})}).then(function(){if(done)done();setTimeout(tick,300)}).catch(function(){})}
function modeTap(m){
 var cur=(H.j&&H.j.auto&&H.j.auto.mode)||'manual';
 if(m==cur)return;
 if(m!='manual'&&!(H.armMode==m&&Date.now()<H.armUntil)){H.armMode=m;H.armUntil=Date.now()+3000;renderTh();setTimeout(renderTh,3100);return}
 H.armMode=null;sendAuto('mode='+m);
}
function renderTh(){
 var j=H.j;if(!j||!$('tRoom'))return;
 var r=j.room||{},a=j.auto||{},F=isF(),u=F?'\u00b0F':'\u00b0C';
 $('tRoom').innerHTML=r.t===null||r.t===undefined?'--':(F?Math.round(r.t*9/5+32):r.t.toFixed(1))+'<small>'+u+'</small>';
 var sens=r.sensor==='ds18b20'?'DS18B20':'DHT22', pin=r.pin||(r.sensor==='ds18b20'?33:32);
 $('tRh').textContent=r.rh!==null&&r.rh!==undefined?Math.round(r.rh)+'% humidity':(r.t!==null&&r.t!==undefined?'':(r.reads?'sensor stopped answering':(r.fails>3?'no reading - check the '+sens+' wiring (GPIO'+pin+')':'waiting for the room sensor')));
 var mode=a.mode||'manual';
 [].forEach.call($('tMode').children,function(b){var m=b.getAttribute('data-m'),arm=H.armMode==m&&Date.now()<H.armUntil;
  b.className=(m==mode?'sel':'')+(arm?' arm':'');b.textContent=arm?'Tap to confirm':{manual:'Manual',thermo:'Thermostat',frost:'Frost guard'}[m]});
 var sf=j.safe||{},tC=function(c){return c===undefined||c===null?'--':(F?Math.round(c*9/5+32):(Math.round(c*10)/10).toFixed(1))+u};
 var msg=mode=='manual'?'You control the heater.':a.msg||'';
 if(mode=='manual'&&sf.ask)msg='Waiting on you - tap Keep running or it shuts off in '+(Math.floor(sf.left/60)+1)+' min.';
 else if(mode=='manual'&&sf.left>=0)msg+=' Keep-running check in '+dur(sf.left)+'.';
 if(sf.hi)msg='Master shut-off holding - no starts until the room is under '+tC(sf.clear)+'.'+(mode=='manual'?'':' '+msg);
 $('tMsg').textContent=H.armMode&&Date.now()<H.armUntil?'This lets the controller start the heater on its own.':msg;
 if($('tHiV')){$('tHiV').textContent=tC(sf.limit);$('tHiSub').textContent='heater off in every mode, no starts until under '+tC(sf.clear)+(sf.hi?' - holding now':'')}

 if($('tGuard'))$('tGuard').textContent=a.gMsg||'';
 $('tThermo').style.display=mode=='thermo'?'':'none';
 $('tFrost').style.display=mode=='frost'?'':'none';
 for(var k in TS){var e=$('v_'+k);if(e)e.textContent=fmtV(k,aval(k))}
 for(var g in TOG){var cb=$('g_'+g);if(!cb)continue;var on=tval(g);if(on!==undefined)cb.checked=!!on;
  TOG[g].forEach(function(rk){var row=$('r_'+rk);if(row)row.classList.toggle('dis',on===false)})}
 if($('mThermo')){$('mThermo').style.display=mode=='frost'?'none':'';$('mFrost').style.display=mode=='thermo'?'none':''}
 $('rNow').textContent=r.t===null||r.t===undefined?'':(F?Math.round(r.t*9/5+32):r.t.toFixed(1))+u;
 if($('fLearn')){var L=[];if(a.lag!=null)L.push('room warms ~'+Math.round(a.lag)+' min after a start');
  if(a.rest===-1)L.push('a stop now would not need a restart');else if(a.rest!=null)L.push('a stop now would rest ~'+dur(a.rest*60));
  $('fLearn').textContent=L.length?'Learned: '+L.join(' · ')+'.':'Learns the room\'s cooling and warm-up over the first cycle.'}
 var wx=j.wx||{},we=$('cWx');
 if(we){we.hidden=wx.t==null;if(wx.t!=null){var wt='Outside '+(F?Math.round(wx.t*9/5+32):Math.round(wx.t))+u;
  we.textContent='\u2601 '+(F?Math.round(wx.t*9/5+32):Math.round(wx.t))+u;we.setAttribute('aria-label',wt);
  we.title=wt+(wx.place?' · '+wx.place:'')+' · '+(wx.src=='phone'?'via this phone':'Open-Meteo')+' · '+dur(wx.age)+' old'}}
}
function niceStep(span){var c=[1,2,5,10,20];for(var i=0;i<c.length;i++)if(span/c[i]<=4)return c[i];return 50}
function drawRoom(){
 var g=$('rGraph');if(!g)return;
 var h=H.hist,j=H.j,F=isF();
 if(!h||!h.r){g.innerHTML='<text class="g-empty" x="170" y="58" text-anchor="middle">Waiting for room readings</text>';return}
 var r=h.r,n=r.length,a=(j&&j.auto)||{},cv=function(c){return F?c*9/5+32:c};
 var lines=[];if(a.mode=='thermo')lines.push(['set',a.sp]);if(a.mode=='frost'){lines.push(['start',a.frostOn]);lines.push(['stop',a.frostOff])}
 var vals=[];r.forEach(function(v){if(v!==null)vals.push(cv(v))});
 if(!vals.length){g.innerHTML='<text class="g-empty" x="170" y="58" text-anchor="middle">No room readings yet - they log every 15 s</text>';return}
 var all=vals.concat(lines.map(function(l){return cv(l[1])}));
 var lo=Math.min.apply(null,all),hi=Math.max.apply(null,all),minSpan=F?8:4;
 if(hi-lo<minSpan){var m=(hi+lo)/2;lo=m-minSpan/2;hi=m+minSpan/2}
 var step=niceStep(hi-lo);lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;
 var x0=34,x1=334,y0=8,y1=88,o='';
 function X(k){return x0+(x1-x0)*k/(n-1)}
 function Y(v){return y1-(y1-y0)*(v-lo)/(hi-lo)}
 for(var t=lo;t<=hi+0.001;t+=step){var y=Y(t).toFixed(1);o+='<line class="g-grid" x1="'+x0+'" x2="'+x1+'" y1="'+y+'" y2="'+y+'"/><text class="g-ax" x="'+(x0-6)+'" y="'+(+y+3.5)+'" text-anchor="end">'+Math.round(t)+'</text>'}
 lines.forEach(function(l){var y=Y(cv(l[1])).toFixed(1);o+='<line class="g-sp" x1="'+x0+'" x2="'+x1+'" y1="'+y+'" y2="'+y+'"/><text class="g-spl" x="'+(x1-2)+'" y="'+(+y-4)+'" text-anchor="end">'+l[0]+' '+(F?Math.round(cv(l[1])):(Math.round(l[1]*2)/2).toFixed(1))+'\u00b0</text>'});
 var seg=null,segs=[];
 for(var i=0;i<n;i++){if(r[i]===null){seg=null;continue}if(!seg){seg=[];segs.push(seg)}seg.push(X(i).toFixed(1)+','+Y(cv(r[i])).toFixed(1))}
 segs.forEach(function(sg){o+=sg.length>1?'<polyline class="g-room" points="'+sg.join(' ')+'"/>':'<circle class="g-dot" r="2.5" cx="'+sg[0].split(',')[0]+'" cy="'+sg[0].split(',')[1]+'"/>'});
 o+='<text class="g-ax" x="'+x0+'" y="106">-60 min</text><text class="g-ax" x="'+((x0+x1)/2)+'" y="106" text-anchor="middle">-30</text><text class="g-ax" x="'+x1+'" y="106" text-anchor="end">now</text>';
 g.innerHTML=o;
}

// Four bars: dot, inner arc, middle arc, outer arc. Thresholds are the usual Wi-Fi steps.
function sigInfo(j){
 var r=j?j.rssi:null;
 if(r===null||r===undefined||r>=0)return {n:0,col:'#5c6770',db:'--'};
 var n=r>=-55?4:r>=-67?3:r>=-75?2:1;
 var col=n>=4?'#3ddc84':n===3?'#8be04e':n===2?'#ffd400':r>=-85?'#ff9f1a':'#ff4d2e';
 return {n:n,col:col,db:r+' dBm'};
}
function paintSig(svg,info,dim){
 if(!svg)return;
 dim=dim||'#3a4452';
 var bits=svg.querySelectorAll('[data-bar]');
 for(var i=0;i<bits.length;i++){
  var el=bits[i],on=+el.getAttribute('data-bar')<=info.n,c=on?info.col:dim;
  if(el.tagName.toLowerCase()==='circle')el.setAttribute('fill',c);else el.style.stroke=c;
 }
}
function bindSig(el){
 if(!el||el.getAttribute('data-sig'))return;
 el.setAttribute('data-sig','1');el.style.cursor='pointer';el.setAttribute('role','button');el.tabIndex=0;
 function toggle(ev){
  if(ev)ev.preventDefault();
  H.showDb=!H.showDb;
  try{localStorage.setItem('heaterLinkDb',H.showDb?'1':'0')}catch(e){}
  if(W.render)W.render();
 }
 el.addEventListener('click',toggle);
 el.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' ')toggle(ev)});
}
function linkSig(el,svg,label,fallback,dim){
 var info=sigInfo(H.j||{});
 bindSig(el);paintSig(svg,info,dim);
 if(label){label.textContent=H.showDb?info.db:fallback;label.style.color=H.showDb?info.col:'';label.classList.toggle('db',!!H.showDb)}
 if(el){
  el.setAttribute('aria-pressed',H.showDb?'true':'false');
  el.setAttribute('aria-label',H.showDb?('Signal '+info.db+', tap for bars'):('Signal '+(info.n?info.n+' of 4 bars':'unavailable')+', tap for dBm'));
 }
 return info;
}
W.linkSig=linkSig;

function render(){
 if($('cSub')&&!H.fail)$('cSub').style.color='';
 if($('uC')){$('uC').className=H.unit=='C'?'sel':'';$('uF').className=H.unit=='F'?'sel':'';}
 if(H.gUnit!=H.unit){drawGraph();drawRoom()}
 var j=H.j;if(!j)return;
 var d=H.d=derive(j);
 if($('cSub')){
  var connection={bluetooth:'Bluetooth',hotspot:'Hotspot',wifi:'Wi-Fi'}[j.connection]||'Connected';
  $('cSub').textContent=connection+(j.ip&&j.ip!='0.0.0.0'?' · '+j.ip:'')+
   (j.mode=='PB'?' · piggyback':j.mode=='SA'?' · standalone':'');
  $('cSub').style.color='';
 }
 renderTh();drawRoom();
 var a=$('alert');
 if(a){if(j.alert){a.className='c-alert '+(j.alertLvl=='bad'?'bad':'warn');$('cAlertT').textContent=j.alert}else a.className='c-alert';
  if($('cKeep'))$('cKeep').style.display=(j.alert&&j.safe&&j.safe.ask)?'block':'none'}
 var s=j.stats||{};
 if($('sV')){
  var v=$('sV');
  if(d.volts){var lo=d.volts<=11,hi=d.volts>=15;v.textContent=d.volts+' V'+(lo?' low':hi?' high':'');v.className=d.volts<=10?'bad':(lo||hi)?'warn':''}
  else{v.textContent='--';v.className=''}
  $('sRun').textContent=s.runFor>=0?dur(s.runFor):'--';
  $('sLight').textContent=s.light>=0?dur(s.light):'--';
  $('sTodayL').textContent=s.clock?'Today':'Since boot';
  $('sToday').textContent=s.today!==undefined?dur(s.today):'--';
  $('sTot').textContent=s.total!==undefined?hrs(s.total):'--';
  $('sStarts').textContent=s.starts!==undefined?s.starts:'--';
 }
 if($('cPoll'))$('cPoll').textContent=j.poll<0?'Chamber poll: needs bridge v1.1+':'Chamber poll: '+(j.poll>0?'every '+j.poll+'s':'off')+' (tap to change)';
 if($('cLog'))$('cLog').textContent=j.log;
 try{if(W.draw)W.draw(j,d)}catch(e){if(W.console)console.log(e)}
 var mb=$('bToManual');
 if(!mb){
  mb=doc.createElement('button');mb.id='bToManual';mb.className='c-btn';mb.type='button';
  mb.textContent='Switch to manual';mb.onclick=function(){cmd('manual')};
  var host=$('common');
  if(host)host.insertBefore(mb,host.firstChild);
 }
 mb.hidden=!d.lcdThermo||!!j.monitorOnly;
 [].forEach.call(doc.querySelectorAll('button'),function(b){
  var oc=b.getAttribute('onclick')||'';
  if(oc.indexOf("cmd('level")<0&&oc.indexOf("cmd('up")<0&&oc.indexOf("cmd('down")<0)return;
  b.disabled=!!(d.lcdThermo||j.monitorOnly);
 });
}
W.render=render;

// ---- chamber history graph: one series, fixed scale, state band underneath ----
var G={x0:34,x1:334,y0:8,y1:92};
function gy(t,max){return G.y1-(G.y1-G.y0)*Math.max(0,Math.min(max,t))/max}
function drawGraph(){
 var g=$('cGraph');H.gUnit=H.unit;if(!g||!H.hist)return;
 var h=H.hist,c=h.c||[],sb=h.s||'',n=c.length,F=H.unit=='F';
 if(n<2)return;
 var max=F?500:250,ticks=F?[0,200,400]:[0,100,200],o='',i;
 function X(k){return G.x0+(G.x1-G.x0)*k/(n-1)}
 ticks.forEach(function(t){var y=gy(t,max).toFixed(1);
  o+='<line class="g-grid" x1="'+G.x0+'" x2="'+G.x1+'" y1="'+y+'" y2="'+y+'"/><text class="g-ax" x="'+(G.x0-6)+'" y="'+(+y+3.5)+'" text-anchor="end">'+t+'</text>'});
 var cols={R:'var(--gRun)',C:'var(--gCool)',F:'var(--bad)'},bw=(G.x1-G.x0)/(n-1);
 for(i=0;i<n;i++){var col=cols[sb.charAt(i)];if(col)o+='<rect x="'+(X(i)-bw/2).toFixed(1)+'" y="'+(G.y1+5)+'" width="'+(bw+0.4).toFixed(2)+'" height="5" fill="'+col+'"/>'}
 var segs=[],cur=null,peak=null;
 for(i=0;i<n;i++){
  if(c[i]===null){cur=null;continue}
  var t=F?c[i]*9/5+32:c[i];if(peak===null||c[i]>peak)peak=c[i];
  if(!cur){cur=[];segs.push(cur)}cur.push([X(i),gy(t,max)]);
 }
 segs.forEach(function(sg){
  var p=sg.map(function(q){return q[0].toFixed(1)+','+q[1].toFixed(1)}).join(' ');
  if(sg.length==1){o+='<circle class="g-dot" cx="'+sg[0][0].toFixed(1)+'" cy="'+sg[0][1].toFixed(1)+'" r="2.5"/>';return}
  o+='<polygon class="g-area" points="'+sg[0][0].toFixed(1)+','+G.y1+' '+p+' '+sg[sg.length-1][0].toFixed(1)+','+G.y1+'"/><polyline class="g-line" points="'+p+'"/>';
 });
 if(peak===null)o+='<text class="g-empty" x="'+((G.x0+G.x1)/2)+'" y="'+((G.y0+G.y1)/2+4)+'" text-anchor="middle">No chamber readings yet - they log while it runs</text>';
 o+='<text class="g-ax" x="'+G.x0+'" y="120">-60 min</text><text class="g-ax" x="'+((G.x0+G.x1)/2)+'" y="120" text-anchor="middle">-30</text><text class="g-ax" x="'+G.x1+'" y="120" text-anchor="end">now</text>';
 o+='<g id="gHov" style="display:none"><line class="g-x" id="gX" y1="'+G.y0+'" y2="'+G.y1+'"/><circle class="g-dot" id="gD" r="4"/><text class="g-tip" id="gT" y="'+(G.y0+9)+'"></text></g>';
 g.innerHTML=o;
 $('gPeak').textContent=peak===null?'':'peak '+Math.round(F?peak*9/5+32:peak)+'°'+H.unit;
}
function hover(e){
 var hv=$('gHov');if(!hv||!H.hist)return;
 if(!e){hv.style.display='none';return}
 var g=$('cGraph'),r=g.getBoundingClientRect(),c=H.hist.c,n=c.length;
 var x=(e.clientX-r.left)*340/r.width,k=Math.round((x-G.x0)/(G.x1-G.x0)*(n-1));
 if(k<0||k>=n){hv.style.display='none';return}
 var F=H.unit=='F',px=G.x0+(G.x1-G.x0)*k/(n-1),ago=Math.round((n-1-k)*(H.hist.step||15)/60);
 var v=c[k],txt=(ago?'-'+ago+' min':'now')+'  '+(v===null?'no reading':Math.round(F?v*9/5+32:v)+'°'+H.unit);
 hv.style.display='';$('gX').setAttribute('x1',px);$('gX').setAttribute('x2',px);
 var d=$('gD');if(v===null)d.style.display='none';else{d.style.display='';d.setAttribute('cx',px);d.setAttribute('cy',gy(F?v*9/5+32:v,F?500:250))}
 var t=$('gT');t.textContent=txt;var right=px>G.x1-110;t.setAttribute('x',right?px-6:px+6);t.setAttribute('text-anchor',right?'end':'start');
}

var statusBusy=false,historyBusy=false;
function tick(){
 if(statusBusy)return;statusBusy=true;
 var ac=W.AbortController?new AbortController():null,to=setTimeout(function(){if(ac)ac.abort()},W.heaterNavigate?15000:6000);
 fetch('/api/status',ac?{signal:ac.signal,cache:'no-store'}:{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){H.fail=0;H.j=j;W.DieselSettings.observe(j);if(Date.now()>H.unitHold&&j.unit)H.unit=j.unit;render()})
 .catch(function(){H.fail=(H.fail||0)+1;if(H.fail>=1&&$('cSub')){$('cSub').textContent='can\'t reach the controller - retrying ('+H.fail+')';$('cSub').style.color='var(--warn)'}})
 .finally(function(){clearTimeout(to);statusBusy=false});
}
function hist(){
 if(historyBusy)return;historyBusy=true;
 fetch('/api/history').then(function(r){return r.json()}).then(function(h){H.hist=h;drawGraph();drawRoom()})
 .catch(function(){}).finally(function(){historyBusy=false});
}
W.tick=tick;
build();W.DieselSettings.setup();render();tick();hist();
setInterval(tick,W.heaterNavigate?3000:2000);setInterval(hist,15000);
})();
