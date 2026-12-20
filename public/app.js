'use strict';
/* DhundhSafe live app: dashboard, reports, route planner, alerts.
   Uses /api when served; falls back to in-browser demo data for file preview. */
(function(){
function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
  return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
/* id fields: parity with core.SENSORS / Lambda dashboard, which the
   demo sensors previously omitted (same shape-parity class as the
   Lambda objectives-hint fix). */
var SENSORS=[
 {id:'km-18',name:'KM 18 · Toll plaza',visibility:120,trend:'falling'},
 {id:'km-42',name:'KM 42 · River bridge',visibility:20,trend:'dense'},
 {id:'km-67',name:'KM 67 · Dhaba exit',visibility:55,trend:'stable'},
 {id:'km-91',name:'KM 91 · City entry',visibility:240,trend:'clearing'}];
/* risk/at fields: core.validateReport and the Lambda both attach them
   to every report (seed and submitted); demo reports carried neither,
   so the demo dashboard/report shape differed from local/AWS. */
var demoReports=[
 {id:'seed-km42',km:42,visibility:20,hazard:'dense-fog',note:'River bridge, near zero visibility',risk:riskFor(20),at:Date.now()-600000},
 {id:'seed-km67',km:67,visibility:55,hazard:'stopped-vehicle',note:'Truck on shoulder, hazards on',risk:riskFor(55),at:Date.now()-300000}];
function riskFor(v){
  if(v<30)return{level:'critical',label:'CRITICAL — do not enter',speed:0,gap:'Park off-road',color:'red'};
  if(v<75)return{level:'high',label:'HIGH — convoy only',speed:25,gap:'8 seconds',color:'orange'};
  if(v<150)return{level:'medium',label:'MEDIUM — slow down',speed:40,gap:'6 seconds',color:'amber'};
  if(v<300)return{level:'low',label:'LOW — stay alert',speed:60,gap:'4 seconds',color:'mint'};
  return{level:'clear',label:'CLEAR',speed:80,gap:'3 seconds',color:'green'};
}
function demoDashboard(){
  var sensors=SENSORS.map(function(s){return{id:s.id,name:s.name,visibility:s.visibility,trend:s.trend,risk:riskFor(s.visibility)};});
  var worst=sensors.reduce(function(a,b){return a.visibility<b.visibility?a:b;});
  return{sensors:sensors,worst:worst,overall:riskFor(worst.visibility),
    /* latest 8 only, like core.dashboard / Lambda dashboard: the demo
       list previously grew without bound as reports were submitted */
    reports:demoReports.slice(-8).reverse(),
    advice:'Dense fog at '+worst.name+'. Hold at a safe stay, hazards on, wait for warden route.'};
}
/* Rejected reports: the warden's own device keeps one for a 10 s undo window,
   everybody else never sees it. Only verified/unverified reports stay listed. */
var undoUntil={},undoTimer=0;
function undoSecs(id){var u=undoUntil[id];return u?Math.ceil((u-Date.now())/1000):0;}
function undoTick(){
  var now=Date.now(),any=false;
  Object.keys(undoUntil).forEach(function(k){if(undoUntil[k]<=now)delete undoUntil[k];else any=true;});
  if(lastDash)renderDashboard(lastDash);
  if(!any){clearInterval(undoTimer);undoTimer=0;}}
function renderDashboard(d){
  if(!$('sensor-grid'))return;lastDash=d;
  $('dash-badge').textContent=d.overall.label;
  $('dash-advice').textContent=d.advice;
  $('sensor-grid').innerHTML=d.sensors.map(function(s){
    return '<div class="sensor"><b>'+esc(s.name)+'</b><span class="vis">'+esc(s.visibility)+'m</span>'+
      '<small>'+esc(s.risk.label)+' · max '+(s.risk.speed?s.risk.speed+' km/h':'STOP')+
      ' · gap '+esc(s.risk.gap)+' · '+esc(s.trend)+'</small></div>';}).join('');
  var wm=wardenOn();
  $('report-list').innerHTML=(d.reports||[]).filter(function(r){
    return r.status!=='rejected'||(wm&&undoSecs(r.id)>0);}).map(function(r){
    var badge=r.status?(r.status==='verified'?' <span class="vbadge ok">✔ Verified'+(r.verifiedBy==='warden'?' by warden':'')+'</span>'
      :r.status==='rejected'?' <span class="vbadge rej">✖ Rejected · removing in '+undoSecs(r.id)+'s</span>':' <span class="vbadge">Unverified</span>'):'';
    var C=window.DhundhConditions,leg=C?C.kmToLeg(r.km).leg:null;
    var chip=(C&&r.status==='verified'&&C.severity(r.visibility,r.hazard)==='blocked')?' <span class="drill-chip" title="This verified report is a hazard in the drill">🧭 drill hazard · zone '+(leg||1)+'→'+(leg===6?'safe stay':(leg+1))+'</span>':'';
    var tools='';
    if(wm&&r.id){var id=esc(r.id);
      var accepted=r.status==='verified'&&r.verifiedBy==='warden';
      tools='<div class="rep-tools">'+(r.status==='rejected'?'<button type="button" data-id="'+id+'" data-v="clear">↺ Undo ('+undoSecs(r.id)+'s)</button>'
        :(accepted?'':'<button type="button" data-id="'+id+'" data-v="verified">✔ Accept</button>')+
         '<button type="button" class="no" data-id="'+id+'" data-v="rejected">✖ Reject</button>')+'</div>';}
    return '<li class="'+(r.status==='unverified'?'unver':r.status==='rejected'?'rej':'')+'"><b>KM '+esc(r.km)+'</b> · '+esc(r.visibility)+'m · '+esc(r.hazard)+badge+chip+
      (r.note?' — '+esc(r.note):'')+tools+'</li>';}).join('')||'<li>No reports yet. Be the first.</li>';
}
/* Warden mode: the warden decides whether a report counts. Auto-on when this
   device is the warden of a drill; otherwise a manual switch. */
var lastDash=null;
function wardenOn(){var cb=$('warden-mode');return !!(cb&&cb.checked)||!!(window.DhundhWarden&&window.DhundhWarden.active());}
function decideReport(id,verdict,btn){
  if(btn)btn.disabled=true;
  if(verdict==='rejected'){undoUntil[id]=Date.now()+10000;if(!undoTimer)undoTimer=setInterval(undoTick,1000);}
  else delete undoUntil[id];
  var msg=$('warden-mode-note');
  api('/api/reports/'+encodeURIComponent(id)+'/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({verdict:verdict})})
    .then(function(j){if(!j||!validDashboard(j.dashboard))throw badShape();dashSeq++;renderDashboard(j.dashboard);lastDash=j.dashboard;
      if(msg){msg.hidden=false;msg.textContent='Saved. The dashboard risk and the next drill now use your decision.';}})
    .catch(function(err){
      if(err&&err.status){delete undoUntil[id];if(msg){msg.hidden=false;msg.textContent='⚠️ '+err.message;}if(btn)btn.disabled=false;return;}
      /* no API (file preview): decide locally in the demo list */
      var r=demoReports.filter(function(x){return x.id===id;})[0];
      if(r){if(verdict==='clear'){delete r.wardenVerdict;r.status=undefined;}else{r.status=verdict;}r.verifiedBy=verdict==='clear'?null:'warden';}
      renderDashboard(demoDashboard());});
}
var wmToggle=$('warden-mode');
if(wmToggle)wmToggle.addEventListener('change',function(){
  var n=$('warden-mode-note');if(n)n.hidden=!wmToggle.checked;
  api('/api/dashboard').then(function(d){renderDashboard(d);}).catch(function(){renderDashboard(demoDashboard());});});
var repList=$('report-list');
if(repList)repList.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('button[data-id]'):null;if(!b)return;
  decideReport(b.getAttribute('data-id'),b.getAttribute('data-v'),b);});
function api(path,opts){
  /* Timeout: a stalled fetch left form buttons disabled forever and
     stacked up dashboard refreshes. Abort falls into the existing
     network-hiccup path (demo fallback / retry on next refresh). */
  var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
  var abortTimer=ctl?setTimeout(function(){ctl.abort();},10000):null;
  opts=opts||{};if(ctl)opts.signal=ctl.signal;
  /* Demo fallback is only for no-API contexts (file preview / static
     hosting, where config.js leaves DHUNDH_API_URL empty). On the
     deployed site the API URL is configured, so a network failure or
     timeout is a real outage: surfacing demo sensors, or telling a
     driver their fog report was "added (demo mode)", fakes live data
     exactly when the real feed is down. Tag it as a server error so
     the existing handlers show "unavailable / retry" instead. */
  var deployed=!!window.DHUNDH_API_URL;
  function unreachable(){
    var e=new Error('live API unreachable — check connection and retry');
    e.status=503;return e;}
  return fetch((window.DHUNDH_API_URL||'')+path,opts).then(function(r){
    /* Keep the abort timer running until the body settles: clearing it
       on headers left a stalled r.json() hanging the form forever. */
    return r.json().then(function(j){
      if(abortTimer)clearTimeout(abortTimer);
      if(!r.ok){var e=new Error(j.error||'request failed');e.status=r.status;throw e;}
      return j;},function(){
      if(abortTimer)clearTimeout(abortTimer);
      /* Non-JSON reply: an HTTP error page (e.g. gateway 502) is a real
         server error and must not fall back to demo data; a 200 HTML page
         means static hosting with no API, where demo mode is correct —
         unless an API URL is configured, where it is a misrouted live
         API and must surface as an error, not demo data. */
      if(!r.ok){var e=new Error('request failed ('+r.status+')');e.status=r.status;throw e;}
      if(deployed)throw unreachable();
      throw new Error('no api');});
  },function(err){if(abortTimer)clearTimeout(abortTimer);
    throw deployed?unreachable():err;});
}
/* A 200 reply with the wrong JSON shape (misrouted API, another service
   answering on this path) used to crash renderDashboard/show inside the
   .then, leaving the badge on "Loading…" forever — and for the forms it
   fell into the demo fallback, telling the driver a report/alert was
   saved when the live API never accepted it. Treat a malformed shape
   like the other live-API errors: say unavailable/retry, never fake it. */
function badShape(){
  var e=new Error('unexpected response from live API — check connection and retry');
  e.status=503;return e;}
/* Deep shape check: the shallow check (sensors is an array, overall
   has a label) let sensors:[{}] through, renderDashboard then threw
   on s.risk.label, and that TypeError has no err.status — so the
   catch fell into the demo fallback and faked live sensors on the
   deployed site, the exact failure badShape exists to prevent.
   Validate every field renderDashboard/show actually dereferences. */
function validRisk(r){
  return !!r&&typeof r.label==='string'&&typeof r.gap==='string'&&
    typeof r.speed==='number'&&isFinite(r.speed);}
function validDashboard(d){
  return !!d&&Array.isArray(d.sensors)&&d.sensors.length>0&&
    d.sensors.every(function(s){return !!s&&typeof s.name==='string'&&
      typeof s.visibility==='number'&&isFinite(s.visibility)&&
      typeof s.trend==='string'&&validRisk(s.risk);})&&
    !!d.overall&&typeof d.overall.label==='string'&&
    typeof d.advice==='string'&&
    (d.reports==null||(Array.isArray(d.reports)&&d.reports.every(function(r){
      return !!r&&typeof r.km==='number'&&typeof r.visibility==='number'&&
        typeof r.hazard==='string';})));}
var dashSeq=0;
function loadDashboard(){
  /* Sequence guard: the 30s auto-refresh can overlap a slow request (or a
     report submit), and the older response landing last would overwrite
     fresher data — or resurrect the error badge after recovery. */
  var seq=++dashSeq;
  api('/api/dashboard').then(function(d){
    if(!validDashboard(d))throw badShape();
    if(seq===dashSeq)renderDashboard(d);})
  .catch(function(err){
    if(seq!==dashSeq)return;
    if(err&&err.status){ /* server answered with an error: say so, never fake live data */
      if($('dash-badge'))$('dash-badge').textContent='⚠️ Live dashboard unavailable — retrying';
      if($('dash-advice'))$('dash-advice').textContent='Sensor feed error ('+err.message+'). Treat fog as dense: slow down, hazards on.';
      return;}
    renderDashboard(demoDashboard());});
}
function formData(form){var o={};new FormData(form).forEach(function(v,k){o[k]=v;});return o;}
/* Loading state: a disabled button alone looks frozen while AWS
   processes. Show progress text on the button + status line, restore
   the original label when the request settles. */
function busy(btn,label){var orig=btn.textContent;btn.disabled=true;btn.textContent=label;
  return function(){btn.disabled=false;btn.textContent=orig;};}
var reportForm=$('report-form');
if(reportForm)reportForm.addEventListener('submit',function(e){
  e.preventDefault();var data=formData(reportForm);
  data.km=Number(data.km);data.visibility=Number(data.visibility);
  var btn=reportForm.querySelector('button');var doneBtn=busy(btn,'⏳ Sending report…');$('report-msg').textContent='Sending to warden…';
  api('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    .then(function(j){
      if(!j||!j.report||!validRisk(j.report.risk)||!validDashboard(j.dashboard))throw badShape();
      $('report-msg').textContent=(j.report.status==='verified'?'✅ Verified ('+j.report.verifiedBy+'). Risk: ':'📝 Saved as unverified until a sensor or another driver confirms it. Risk if true: ')+j.report.risk.label;
      dashSeq++; /* an in-flight refresh started before this report must not overwrite it */
      renderDashboard(j.dashboard);})
    .catch(function(err){
      if(err&&err.status){$('report-msg').textContent='⚠️ '+err.message;return;}
      if(!(data.km>=0&&data.km<=500&&data.visibility>=0&&data.visibility<=2000)){
        $('report-msg').textContent='⚠️ Check km (0–500) and visibility (0–2000).';return;}
      if(['dense-fog','stopped-vehicle','pileup','black-ice','low-visibility','other'].indexOf(data.hazard)<0){
        $('report-msg').textContent='⚠️ Unknown hazard type.';return;}
      data.note=String(data.note||'').slice(0,160);
      data.risk=riskFor(data.visibility);data.at=Date.now();
      demoReports.push(data);
      if(demoReports.length>200)demoReports.splice(0,demoReports.length-200); /* local server cap parity */
      dashSeq++;renderDashboard(demoDashboard());
      $('report-msg').textContent='✅ Report added (demo mode). Risk: '+riskFor(data.visibility).label;})
    .then(function(){doneBtn();});
});

/* ---- Real route + real weather (friend feedback) ----
   From/To are geocoded with OpenStreetMap Nominatim, the driving
   route comes from OSRM, current conditions from Open-Meteo — all
   free, no key. Every call times out and any failure falls back to
   the planner advice above; nothing here fakes a real route or real
   fog. The drill's fog is always simulated for training. */
var routeSeq=0,lastRealRoute=null;
function fetchJsonTimeout(url,ms){
  var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
  var timer=ctl?setTimeout(function(){ctl.abort();},ms||8000):null;
  return fetch(url,ctl?{signal:ctl.signal}:undefined).then(function(r){
    if(timer)clearTimeout(timer);
    if(!r.ok)throw new Error('lookup failed ('+r.status+')');
    return r.json();},function(e){if(timer)clearTimeout(timer);throw e;});}
var CITY_ALIASES={hyd:'Hyderabad',hyderabad:'Hyderabad',vijy:'Vijayawada',vij:'Vijayawada',
  vijayawada:'Vijayawada',blr:'Bengaluru',bangalore:'Bengaluru',bengaluru:'Bengaluru',
  madras:'Chennai',chennai:'Chennai',delhi:'Delhi',newdelhi:'New Delhi',mum:'Mumbai',
  bombay:'Mumbai',mumbai:'Mumbai',pune:'Pune',guntur:'Guntur',jaipur:'Jaipur',
  kolkata:'Kolkata',calcutta:'Kolkata',ahmedabad:'Ahmedabad',amd:'Ahmedabad',
  lucknow:'Lucknow',lko:'Lucknow',kanpur:'Kanpur',nagpur:'Nagpur',indore:'Indore',
  bhopal:'Bhopal',patna:'Patna',kochi:'Kochi',cochin:'Kochi',coimbatore:'Coimbatore',
  vizag:'Visakhapatnam',visakhapatnam:'Visakhapatnam',tirupati:'Tirupati',nellore:'Nellore',
  warangal:'Warangal',kurnool:'Kurnool',rajahmundry:'Rajahmundry',kakinada:'Kakinada',
  mysore:'Mysuru',mysuru:'Mysuru',madurai:'Madurai',trichy:'Tiruchirappalli',
  surat:'Surat',vadodara:'Vadodara',baroda:'Vadodara',agra:'Agra',varanasi:'Varanasi',
  amritsar:'Amritsar',ludhiana:'Ludhiana',chandigarh:'Chandigarh',dehradun:'Dehradun',
  guwahati:'Guwahati',bhubaneswar:'Bhubaneswar',bbsr:'Bhubaneswar',raipur:'Raipur',
  ranchi:'Ranchi',goa:'Panaji',panaji:'Panaji',kozhikode:'Kozhikode',calicut:'Kozhikode',
  tvm:'Thiruvananthapuram',trivandrum:'Thiruvananthapuram',thiruvananthapuram:'Thiruvananthapuram',
  cbe:'Coimbatore',pondicherry:'Puducherry',puducherry:'Puducherry',salem:'Salem',erode:'Erode',
  vellore:'Vellore',kollam:'Kollam',thrissur:'Thrissur',palakkad:'Palakkad',kannur:'Kannur',
  mangalore:'Mangaluru',mangaluru:'Mangaluru',hubli:'Hubballi',belgaum:'Belagavi',belagavi:'Belagavi',
  gulbarga:'Kalaburagi',kalaburagi:'Kalaburagi',davangere:'Davanagere',shimoga:'Shivamogga',
  hassan:'Hassan',tumkur:'Tumakuru',anantapur:'Anantapur',kadapa:'Kadapa',ongole:'Ongole',
  eluru:'Eluru',machilipatnam:'Machilipatnam',srinagar:'Srinagar',jammu:'Jammu',shimla:'Shimla',
  haridwar:'Haridwar',meerut:'Meerut',aligarh:'Aligarh',bareilly:'Bareilly',gorakhpur:'Gorakhpur',
  allahabad:'Prayagraj',prayagraj:'Prayagraj',jhansi:'Jhansi',gwalior:'Gwalior',jabalpur:'Jabalpur',
  ujjain:'Ujjain',kota:'Kota',jodhpur:'Jodhpur',udaipur:'Udaipur',bikaner:'Bikaner',ajmer:'Ajmer',
  siliguri:'Siliguri',durgapur:'Durgapur',asansol:'Asansol',howrah:'Howrah',cuttack:'Cuttack',
  rourkela:'Rourkela',sambalpur:'Sambalpur',gaya:'Gaya',muzaffarpur:'Muzaffarpur',
  bhagalpur:'Bhagalpur',dhanbad:'Dhanbad',jamshedpur:'Jamshedpur',bokaro:'Bokaro',deoghar:'Deoghar',
  shillong:'Shillong',imphal:'Imphal',aizawl:'Aizawl',kohima:'Kohima',itanagar:'Itanagar',
  agartala:'Agartala',gangtok:'Gangtok',dispur:'Dispur',ghy:'Guwahati',nashik:'Nashik',
  aurangabad:'Chhatrapati Sambhajinagar',solapur:'Solapur',kolhapur:'Kolhapur',amravati:'Amravati',
  akola:'Akola',thane:'Thane',rajkot:'Rajkot',jamnagar:'Jamnagar',bhavnagar:'Bhavnagar',
  gandhinagar:'Gandhinagar',anand:'Anand',nadiad:'Nadiad',pnq:'Pune',jai:'Jaipur',pat:'Patna',
  ccu:'Kolkata',maa:'Chennai',bom:'Mumbai',del:'Delhi',goi:'Panaji',ixc:'Chandigarh'};
function expandPlaceAlias(name){
  var key=String(name||'').toLowerCase().replace(/[^a-z]/g,'');
  return CITY_ALIASES[key]||null;}
function geocodeVariants(name){
  var clean=String(name||'').trim(),alias=expandPlaceAlias(clean),out=[];
  /* Alias first (hyd -> Hyderabad, India), then exactly what the user
     typed, then typed + India: abbreviations like 'vijy' found nothing
     on Nominatim, so the laptop route lookup failed while the full
     names on the phone worked. */
  if(alias)out.push(alias+', India');
  out.push(clean);
  if(!/india/i.test(clean))out.push(clean+', India');
  return out.filter(function(v,i){return v&&out.indexOf(v)===i;});}
function geocodePlace(name){
  var variants=geocodeVariants(name);
  function attempt(i){
    return fetchJsonTimeout('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q='+
      encodeURIComponent(variants[i]),8000).then(function(j){
      if(!Array.isArray(j)||!j.length||!isFinite(Number(j[0].lat))||!isFinite(Number(j[0].lon)))
        throw new Error('place not found: '+name);
      return{lat:Number(j[0].lat),lon:Number(j[0].lon),
        label:String(j[0].display_name||name).split(',').slice(0,2).join(',')};})
    .catch(function(err){
      if(i+1<variants.length)return attempt(i+1);
      throw new Error('place not found: '+name+
        ' — try the full city name, e.g. Hyderabad, Vijayawada, Guntur, Delhi, Jaipur');});}
  return attempt(0);}

/* Place autocomplete for ALL India: Nominatim search (free, NO API
   key), countrycodes=in, debounced + cached so typing does not spam
   the free service. Suggestions fill the From/To box on tap; any
   Indian city/town/village in OpenStreetMap can be picked, not only
   the alias list above. */
var placeCache={};
function attachPlaceAutocomplete(input,listId){
  if(!input||typeof document==='undefined')return;
  var list=document.getElementById(listId);if(!list)return;
  var timer=null,seq=0;
  input.addEventListener('input',function(){
    var q=String(input.value||'').trim();
    clearTimeout(timer);
    if(q.length<3){list.innerHTML='';return;}
    timer=setTimeout(function(){
      var query=expandPlaceAlias(q)||q,my=++seq;
      function fill(items){
        if(my!==seq)return;
        list.innerHTML='';
        (items||[]).slice(0,5).forEach(function(it){
          var o=document.createElement('option');
          o.value=String(it.display_name||'').split(',').slice(0,2).join(',').trim();
          o.label=String(it.display_name||'');
          if(o.value)list.appendChild(o);});}
      if(placeCache[query]){fill(placeCache[query]);return;}
      fetchJsonTimeout('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q='+
        encodeURIComponent(query),8000).then(function(j){
        placeCache[query]=Array.isArray(j)?j:[];
        fill(placeCache[query]);}).catch(function(){/* offline: typing full name still works */});
    },600);});
}
function weatherText(code){
  if(code===0)return'clear sky';
  if(code>=1&&code<=3)return'partly cloudy';
  if(code===45||code===48)return'fog';
  if(code>=51&&code<=57)return'drizzle';
  if(code>=61&&code<=67)return'rain';
  if(code>=71&&code<=77)return'snow';
  if(code>=80&&code<=82)return'rain showers';
  if(code>=95)return'thunderstorm';
  return'weather code '+code;}
function loadRealRoute(data,seq){
  var box=$('real-route');if(!box)return;
  box.innerHTML='<p>⏳ Finding your real route ('+esc(data.from)+' → '+esc(data.to)+')…</p>';
  geocodePlace(data.from).then(function(a){
    return geocodePlace(data.to).then(function(b){return[a,b];});
  }).then(function(pair){
    var a=pair[0],b=pair[1];
    var osrm='https://router.project-osrm.org/route/v1/driving/'+
      a.lon+','+a.lat+';'+b.lon+','+b.lat+'?overview=full&geometries=geojson';
    var midLat=((a.lat+b.lat)/2).toFixed(4),midLon=((a.lon+b.lon)/2).toFixed(4);
    var meteo='https://api.open-meteo.com/v1/forecast?latitude='+midLat+'&longitude='+midLon+
      '&current=temperature_2m,weather_code&hourly=visibility&forecast_days=1&timezone=auto';
    return Promise.all([
      fetchJsonTimeout(osrm,10000),
      fetchJsonTimeout(meteo,8000).catch(function(){return null;})
    ]).then(function(res){return{a:a,b:b,route:res[0],meteo:res[1]};});
  }).then(function(r){
    if(seq!==routeSeq)return;
    var route=r.route&&r.route.routes&&r.route.routes[0];
    if(!route||!route.geometry||!Array.isArray(route.geometry.coordinates)||
       route.geometry.coordinates.length<2)throw new Error('no driving route found');
    var distKm=Math.round(route.distance/100)/10;
    var durMin=Math.round(route.duration/60);
    var durText=durMin>=60?Math.floor(durMin/60)+'h '+(durMin%60)+'m':durMin+' min';
    lastRealRoute={from:data.from,to:data.to,distanceKm:distKm,durationMin:durMin,
      geometry:route.geometry.coordinates};
    var weatherHtml='<p>🌡️ Live weather on your route: <b>unavailable right now</b> — planner advice above still applies.</p>';
    var m=r.meteo;
    if(m&&m.current&&isFinite(m.current.temperature_2m)){
      var temp=Math.round(m.current.temperature_2m);
      var code=m.current.weather_code;
      var vis=null;
      if(m.hourly&&Array.isArray(m.hourly.visibility)&&Array.isArray(m.hourly.time)){
        var nowH=new Date().getHours();
        vis=m.hourly.visibility[Math.min(nowH,m.hourly.visibility.length-1)];}
      var foggy=(code===45||code===48)||(typeof vis==='number'&&vis<300);
      weatherHtml='<p>🌡️ <b>Real condition on your route now:</b> '+temp+'°C, '+esc(weatherText(code))+
        (typeof vis==='number'?', visibility ~'+(vis>=1000?(Math.round(vis/100)/10)+' km':Math.round(vis)+' m'):'')+
        ' (Open-Meteo, route midpoint).</p>'+
        (foggy
          ?'<p>⚠️ Real fog / low visibility there now — follow the planner decision above before leaving.</p>'
          :'<p>☀️ No fog on your route right now'+(temp>=30?' — it is hot/clear today':'')+
           '. The planner decision is fog-season morning advice. '+
           '<b>Simulated fog practice</b> — fog is simulated for training even if your route is clear/hot today, so you are ready when fog comes.</p>');
    }
    box.innerHTML='<p>🛣️ <b>Real route:</b> '+esc(r.a.label)+' → '+esc(r.b.label)+
      ' · <b>'+distKm+' km</b> · ~'+durText+' drive (OpenStreetMap / OSRM).</p>'+
      weatherHtml+
      '<p class="practice-btns"><button type="button" class="btn practice-btn" id="practice-route">🎮 Practice this route in the drill</button>'+
      '<button type="button" class="btn practice-btn" id="practice-route-warden">👥 Practice this route with Warden (2-player)</button></p>'+
      '<p class="app-note">The drill road shape and turns come from your actual route; '+
      'the 7 tasks are safety actions you do on any foggy road, practised at zones along it.</p>';
    var btn=$('practice-route');
    if(btn)btn.addEventListener('click',function(){
      if(window.DhundhPracticeRoute&&lastRealRoute&&window.DhundhPracticeRoute(lastRealRoute))return;
      box.innerHTML+='<p>⚠️ 3D drill is still loading — wait a moment and tap again.</p>';});
    var wbtn=$('practice-route-warden');
    if(wbtn)wbtn.addEventListener('click',function(){
      if(window.DhundhPracticeRoute&&lastRealRoute&&window.DhundhPracticeRoute(lastRealRoute,true))return;
      box.innerHTML+='<p>⚠️ 3D drill is still loading — wait a moment and tap again.</p>';});
  }).catch(function(err){
    if(seq!==routeSeq)return;
    lastRealRoute=null;
    box.innerHTML='<p>🛣️ Real route lookup unavailable ('+esc(err.message)+
      ') — planner advice above still applies. You can practice on the standard route with '+
      '<b>Practice solo</b>. Short names like <b>hyd</b>, <b>vijy</b>, <b>blr</b> work too — '+
      'or try the full city name (Hyderabad, Vijayawada, Guntur) and check again.</p>'+
      '<p>🌡️ Live weather unavailable.</p>';
  });
}
var routeForm=$('route-form');
if(routeForm){attachPlaceAutocomplete(routeForm.querySelector('[name=from]'),'place-from-list');
  attachPlaceAutocomplete(routeForm.querySelector('[name=to]'),'place-to-list');}
if(routeForm)routeForm.addEventListener('submit',function(e){
  e.preventDefault();var data=formData(routeForm);data.hour=Number(data.hour);
  function show(plan){
    $('route-result').innerHTML='<div class="decision">'+esc(plan.decision)+'</div>'+
      '<p><b>'+esc(plan.from)+' → '+esc(plan.to)+'</b> at '+esc(plan.hour)+':00 · visibility ~'+
      esc(plan.visibility)+'m · '+esc(plan.risk.label)+'</p>'+
      '<p>Max speed <b>'+(plan.risk.speed?plan.risk.speed+' km/h':'STOP')+'</b> · gap '+esc(plan.risk.gap)+
      ' · safer departure <b>'+esc(plan.bestDeparture)+'</b> (~'+esc(plan.bestVisibility)+'m)</p>'+
      '<p>Safe stops: '+plan.stops.map(esc).join(' · ')+'</p>'+
      /* The planner API (core/Lambda/demo) returns a checklist, but
         show() never rendered it: drivers got the decision and stops
         with none of the before-you-leave checks the plan carries. */
      (plan.checklist&&plan.checklist.length
        ?'<p><b>Before you leave:</b></p><ul>'+
          plan.checklist.map(function(c){return '<li>'+esc(c)+'</li>';}).join('')+'</ul>'
        :'')+
      '<div id="real-route"></div>';
    loadRealRoute({from:plan.from,to:plan.to},++routeSeq);
  }
  data.from=String(data.from||'').trim();data.to=String(data.to||'').trim();
  if(!data.from||!data.to||!Number.isInteger(data.hour)||data.hour<0||data.hour>23){
    $('route-result').innerHTML='<p>⚠️ Enter from, to and departure hour 0–23.</p>';return;}
  var rbtn=routeForm.querySelector('button');var doneRoute=busy(rbtn,'⏳ Checking fog…');$('route-result').innerHTML='<p>⏳ Checking fog on your route…</p>';
  api('/api/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    .then(function(j){
      /* checklist/hour too: show() maps plan.checklist, so a malformed
         200 with checklist as a string passed this check, threw a
         TypeError with no err.status, and the catch faked a demo plan
         on the deployed site (same class as the dashboard deep check). */
      if(!j||!j.plan||!validRisk(j.plan.risk)||!Array.isArray(j.plan.stops)||
         !j.plan.stops.every(function(s){return typeof s==='string';})||
         typeof j.plan.decision!=='string'||typeof j.plan.from!=='string'||
         typeof j.plan.to!=='string'||typeof j.plan.visibility!=='number'||
         !isFinite(j.plan.visibility)||typeof j.plan.bestDeparture!=='string'||
         typeof j.plan.bestVisibility!=='number'||!isFinite(j.plan.bestVisibility)||
         typeof j.plan.hour!=='number'||!isFinite(j.plan.hour)||
         (j.plan.checklist!=null&&(!Array.isArray(j.plan.checklist)||
           !j.plan.checklist.every(function(c){return typeof c==='string';}))))
        throw badShape();
      show(j.plan);})
    .catch(function(err){
      if(err&&err.status){$('route-result').innerHTML='<p>⚠️ '+esc(err.message)+'</p>';return;}
      var fog=[55,40,30,25,20,18,22,45,90,180,320,520,700,760,720,640,520,380,240,150,110,85,70,60];
      var v=fog[data.hour]||60,r=riskFor(v);
      show({from:data.from,to:data.to,hour:data.hour,visibility:v,risk:r,
        decision:r.speed===0?'WAIT — do not start':v<75?'CONVOY ONLY':'GO WITH CARE',
        bestDeparture:(function(sh){return sh+':00'+(sh<data.hour?' next day':'');})(v>=300?data.hour:(fog[(data.hour+3)%24]>v)?(data.hour+3)%24:13),
        bestVisibility:fog[v>=300?data.hour:((fog[(data.hour+3)%24]>v)?(data.hour+3)%24:13)],
        stops:['KM 18 toll plaza','KM 67 dhaba exit','KM 91 city entry'],
        checklist:['Hazard lights working','Fog lamps / low beam','Full fuel + phone charged',
          'Water, blanket, torch','Share live location with family']});})
    .then(function(){doneRoute();});
});
var alertForm=$('alert-form');
if(alertForm)alertForm.addEventListener('submit',function(e){
  e.preventDefault();var data=formData(alertForm);
  var abtn=alertForm.querySelector('button');var doneAlert=busy(abtn,'⏳ Turning on…');$('alert-msg').textContent='Saving your alert signup…';
  api('/api/alerts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    .then(function(j){
      if(!j||!j.alert||typeof j.alert.contactMasked!=='string'||
         typeof j.message!=='string')throw badShape();
      $('alert-msg').textContent='✅ '+j.message+' ('+j.alert.contactMasked+')';})
    .catch(function(err){
      if(err&&err.status){$('alert-msg').textContent='⚠️ '+err.message;return;}
      var c=String(data.contact||'').trim(); /* server trims too: demo must not reject padded input */
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)&&!/^\+?[0-9]{10,15}$/.test(c.replace(/[\s-]/g,''))){
        $('alert-msg').textContent='⚠️ Enter a valid email or phone.';return;}
      $('alert-msg').textContent='✅ Fog alerts on for '+(String(data.route||'').trim()||'NH-48')+' (demo mode).';})
    .then(function(){doneAlert();});
});
/* Driver checklist ticks must survive a reload: a driver who ticks
   hazards/fuel/blanket, then reopens the app at the dhaba, should not
   find every box unticked again. Persist by position; storage can
   throw (private mode / file preview), so never let it break the app. */
(function(){
  var boxes=document.querySelectorAll('.checklist input[type="checkbox"]');
  if(!boxes.length)return;
  try{
    var saved=JSON.parse(window.localStorage.getItem('dhundhsafe-checklist')||'[]');
    boxes.forEach(function(b,i){b.checked=!!saved[i];});
  }catch(e){}
  boxes.forEach(function(b){b.addEventListener('change',function(){
    try{window.localStorage.setItem('dhundhsafe-checklist',JSON.stringify(
      Array.prototype.map.call(boxes,function(x){return x.checked;})));}catch(e){}
  });});
})();
loadDashboard();
/* Skip the 30s refresh while the tab is hidden (phone locked / app
   switched): it only burns battery and API calls nobody sees, and a
   backlog of throttled timers can fire together on return. Refresh
   immediately when the tab becomes visible again so the dashboard
   is never stale when the driver actually looks at it. */
setInterval(function(){if(!document.hidden)loadDashboard();},30000);
document.addEventListener('visibilitychange',function(){
  if(!document.hidden)loadDashboard();});
})();
