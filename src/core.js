'use strict';
const OBJECTIVES = [
  { id:'hazards', title:'Hazard lights ON', who:'driver', x:-48, z:0, hint:'Slow down, hazards on, press E' },
  { id:'lowbeam', title:'Low beam + defogger', who:'driver', x:-48, z:12, hint:'Clear snow/fog from windshield, press E' },
  { id:'sensor', title:'Fog sensor report', who:'driver', x:-16, z:12, hint:'Report visibility at sensor, press E' },
  { id:'verify', title:'Warden verifies pileup risk', who:'warden', x:-16, z:-12, hint:'Warden: Observe, Verify, Send route' },
  { id:'convoy', title:'Join convoy, keep 8s gap', who:'driver', x:16, z:-12, hint:'Follow patrol slowly, press E in convoy zone' },
  { id:'blackice', title:'Black-ice patch: gentle brake', who:'driver', x:16, z:12, hint:'No sudden brake on ice, press E slowly' },
  { id:'exit', title:'Safe stay: dhaba shelter', who:'driver', x:48, z:12, hint:'Park safely at dhaba shelter, stay warm till fog clears' },
];
function makeCode(rand=()=>require('crypto').randomInt(2**32)/2**32){const A='ABCDEFGHJKMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<5;i++)s+=A[Math.floor(rand()*A.length)];return s;}
function pushLog(room,now,text){room.log.push({at:now,text});if(room.log.length>60)room.log.splice(0,room.log.length-60);}
function createRoom(code, now=Date.now()){return {code, seats:{searcher:null,warden:null}, step:0, status:'lobby', createdAt:now, startedAt:null, finishedAt:null, wardenStage:0, speedLimit:40, convoy:false, log:[]};}
function joinRoom(room, role, name){
  if(!room) return {ok:false,error:'room not found'};
  if(!['searcher','warden'].includes(role)) return {ok:false,error:'bad role'};
  if(room.seats[role] && room.seats[role]!==name) return {ok:false,error:'seat taken'};
  /* Non-string name (JSON object/array) must not be stored coerced as
     '[object Object]' / 'a,b': it becomes the seat identity the
     seat-taken check compares against. Fall back to the role name. */
  room.seats[role]=(typeof name==='string'&&name)?name:role;
  if(room.seats.searcher && room.seats.warden && room.status==='lobby'){room.status='ready';}
  return {ok:true,room};
}
function startRoom(room, now=Date.now()){
  if(!room) return {ok:false,error:'room not found'};
  /* Restart/replay after timeout or mid-drill: server status is still
     'playing' with the old step, so start must reset it, not no-op. */
  const preStart=room.status==='lobby'||room.status==='ready';
  room.status='playing'; room.startedAt=now; room.finishedAt=null; room.step=0; room.wardenStage=0;
  if(!preStart){room.speedLimit=40; room.convoy=false;} /* replay resets; pre-start warden controls survive */
  delete room.warningAt;room.rerouted=false;
  pushLog(room,now,'Drill started'); return {ok:true,room};
}
function wardenAction(room, action, now=Date.now()){
  const order=['observe','verify','route'];
  if(!room||room.status!=='playing') return {ok:false,error:'not playing'};
  if(order[room.wardenStage]!==action) return {ok:false,error:'out of order'};
  room.wardenStage++; pushLog(room,now,'Warden: '+action);
  return {ok:true,room,stage:room.wardenStage};
}
function completeObjective(room, step, now=Date.now()){
  if(!room||room.status!=='playing') return {ok:false,error:'not playing'};
  if(step!==room.step) return {ok:false,error:'wrong objective'};
  if(step===3 && room.wardenStage<3) return {ok:false,error:'warden must observe, verify, send route first'};
  room.step++; pushLog(room,now,'Objective done: '+OBJECTIVES[step].title);
  if(room.step>=OBJECTIVES.length){room.status='won';room.finishedAt=now;}
  return {ok:true,room};
}
function debrief(room){
  if(!room||!room.startedAt) return null;
  const secs=Math.round(((room.finishedAt||Date.now())-room.startedAt)/1000);
  const score=Math.min(100,Math.round(Math.min(room.step,7)/7*55)+(room.status==='won'?Math.max(0,Math.min(10,Math.round((70-secs)/6))):0)); /* tasks/55 + time/10; safety/35 tracked in game client */
  return {seconds:secs,score,objectivesDone:room.step,status:room.status};
}

const SENSORS=[
 {id:'km-18',name:'KM 18 · Toll plaza',visibility:120,trend:'falling'},
 {id:'km-42',name:'KM 42 · River bridge',visibility:20,trend:'dense'},
 {id:'km-67',name:'KM 67 · Dhaba exit',visibility:55,trend:'stable'},
 {id:'km-91',name:'KM 91 · City entry',visibility:240,trend:'clearing'}];
function riskFor(visibility){
  const v=Number(visibility);
  if(!Number.isFinite(v)||v<0)throw new Error('visibility must be a non-negative number');
  if(v<30)return{level:'critical',label:'CRITICAL — do not enter',speed:0,gap:'Park off-road',color:'red'};
  if(v<75)return{level:'high',label:'HIGH — convoy only',speed:25,gap:'8 seconds',color:'orange'};
  if(v<150)return{level:'medium',label:'MEDIUM — slow down',speed:40,gap:'6 seconds',color:'amber'};
  if(v<300)return{level:'low',label:'LOW — stay alert',speed:60,gap:'4 seconds',color:'mint'};
  return{level:'clear',label:'CLEAR',speed:80,gap:'3 seconds',color:'green'};
}
function dashboard(reports){
  const sensors=SENSORS.map(s=>({...s,risk:riskFor(s.visibility)}));
  const worst=sensors.reduce((a,b)=>a.visibility<b.visibility?a:b);
  const ann=annotateReports(reports||[]);
  const live=ann.filter(r=>r.status==='verified'&&Date.now()-r.at<3600000).map(r=>r.visibility);
  const minVis=Math.min(worst.visibility,...live);
  return{sensors,worst,overall:riskFor(minVis),
    reports:ann.slice(-8).reverse(),
    advice:worst.visibility<30
      ?'Dense fog at '+worst.name+'. Do not drive in it: park off the road, hazards on, and wait for it to clear.'
      :'Drive at recommended speed, keep gap, hazards on in fog patches.'};
}
const HAZARDS=['dense-fog','stopped-vehicle','pileup','black-ice','low-visibility','other'];
/* Number(null)===0, Number(true)===1, Number('')===0: JSON null/boolean/
   empty must be rejected, not silently read as km 0 / hour 0. Numeric
   strings from forms stay accepted. */
function numField(v){
  if(typeof v==='number')return v;
  if(typeof v==='string'&&v.trim()!=='')return Number(v);
  return NaN;
}
/* Same strictness for text fields: String({}) is '[object Object]' and
   String(['Jaipur']) is 'Jaipur', so a malformed JSON body used to be
   accepted and stored/displayed coerced (route from '[object Object]',
   report note '[object Object]') instead of rejected/defaulted like
   the numeric fields above. Only real strings count as text. */
function strField(v){return typeof v==='string'?v:'';}
/* A driver report is Verified only when it matches a nearby fog sensor
   or a different driver near it (within 3 km, 30 min) reports the same.
   Seed reports have no reporter id and count as sensor-network data. */
function annotateReports(list){
  return list.map(r=>{
    const skm=x=>Number(/KM\s*(\d+)/.exec(x.name)[1]);
    const s=SENSORS.reduce((a,b)=>Math.abs(skm(a)-r.km)<=Math.abs(skm(b)-r.km)?a:b);
    const sensorOk=Math.abs(skm(s)-r.km)<=5&&r.visibility<=150&&Math.abs(s.visibility-r.visibility)<=60;
    /* a report the warden rejected must not vouch for another one */
    const peers=list.some(o=>o!==r&&o.reporter&&r.reporter&&o.wardenVerdict!=='rejected'&&o.reporter!==r.reporter&&Math.abs(o.km-r.km)<=3&&Math.abs(o.at-r.at)<=1800000);
    const seed=!r.reporter;
    const {reporter,wardenVerdict,...pub}=r;
    let status=(seed||sensorOk||peers)?'verified':'unverified';
    let verifiedBy=seed?'sensor network':sensorOk?'matches fog sensor':peers?'another driver agrees':null;
    /* the warden's decision overrides the automatic check, both ways */
    if(wardenVerdict==='verified'){status='verified';verifiedBy='warden';}
    else if(wardenVerdict==='rejected'){status='rejected';verifiedBy='warden';}
    return{...pub,status,verifiedBy};
  });
}
function makeReportId(){return 'r'+Date.now().toString(36)+require('crypto').randomBytes(3).toString('hex');}
/* Warden decision on one report. verdict: 'verified' | 'rejected' | 'clear'
   (clear = undo, back to the automatic check). */
function verifyReport(list,id,verdict){
  if(typeof id!=='string'||!id)return{ok:false,error:'report id required'};
  if(!['verified','rejected','clear'].includes(verdict))return{ok:false,error:'verdict must be verified, rejected or clear'};
  const r=list.find(x=>x.id===id);
  if(!r)return{ok:false,error:'report not found'};
  if(verdict==='clear')delete r.wardenVerdict;else r.wardenVerdict=verdict;
  r.wardenAt=Date.now();
  return{ok:true,report:annotateReports(list).find(x=>x.id===id)};
}
function validateReport(input,reporter){
  const km=numField(input&&input.km),visibility=numField(input&&input.visibility);
  /* strField, not String(): String(['dense-fog']) is 'dense-fog', so a
     malformed JSON array hazard was accepted locally while the Lambda
     (hazards.includes on the raw value) rejects it — same request,
     different verdict local vs deployed. */
  const hazard=strField(input&&input.hazard);
  if(!Number.isFinite(km)||km<0||km>500)throw new Error('km must be between 0 and 500');
  if(!Number.isFinite(visibility)||visibility<0||visibility>2000)throw new Error('visibility must be between 0 and 2000');
  if(!HAZARDS.includes(hazard))throw new Error('unknown hazard type');
  return{km,visibility,hazard,note:strField(input.note).slice(0,160),
    risk:riskFor(visibility),at:Date.now(),reporter:reporter||null,id:makeReportId()};
}
function routePlan(input){
  const from=strField(input&&input.from).trim().slice(0,60);
  const to=strField(input&&input.to).trim().slice(0,60);
  const hour=numField(input&&input.hour);
  if(!from||!to)throw new Error('from and to are required');
  if(!Number.isInteger(hour)||hour<0||hour>23)throw new Error('hour must be 0-23');
  const fogByHour=[55,40,30,25,20,18,22,45,90,180,320,520,700,760,720,640,520,380,240,150,110,85,70,60];
  const visibility=fogByHour[hour],risk=riskFor(visibility);
  let bestHour=hour;for(let h=0;h<24;h++)if(fogByHour[h]>fogByHour[bestHour])bestHour=h;
  /* Already clear (>=300m): departing now is the safer departure.
     Without this, a clear 14:00 (720m) advised waiting until
     "13:00 next day" for a marginal +40m. */
  const saferHour=visibility>=300?hour
    :fogByHour[(hour+3)%24]>visibility?(hour+3)%24:bestHour;
  return{from,to,hour,visibility,risk,
    decision:risk.speed===0?'WAIT — do not start':risk.level==='high'?'CONVOY ONLY':'GO WITH CARE',
    bestDeparture:saferHour+':00'+(saferHour<hour?' next day':''),bestVisibility:fogByHour[saferHour],
    stops:['KM 18 toll plaza','KM 67 dhaba exit','KM 91 city entry'],
    checklist:['Hazard lights working','Fog lamps / low beam','Full fuel + phone charged',
      'Water, blanket, torch','Share live location with family']};
}
function maskContact(contact){
  const c=strField(contact).trim();
  if(c.includes('@')){const[a,b]=c.split('@');return a.slice(0,2)+'***@'+b;}
  return c.length>4?'***'+c.slice(-4):'***';
}
function validateAlert(input){
  const contact=strField(input&&input.contact).trim();
  const route=strField(input&&input.route).trim().slice(0,60)||'NH-48';
  const okEmail=contact.length<=254&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact);
  const okPhone=/^\+?[0-9]{10,15}$/.test(contact.replace(/[\s-]/g,''));
  if(!okEmail&&!okPhone)throw new Error('enter a valid email or phone');
  return{contactMasked:maskContact(contact),route,channel:okEmail?'email':'sms',at:Date.now()};
}
function wardenControl(room,action,value,now=Date.now()){
  if(!room||!['lobby','ready','playing'].includes(room.status))return{ok:false,error:'not playing'};
  if(action==='speed'){
    const v=typeof value==='number'?value:NaN; /* reject "25"/[25] coercion, same strictness as numField */
    if(![15,25,40,60].includes(v))return{ok:false,error:'speed limit must be 15, 25, 40 or 60'};
    room.speedLimit=v;
  }else if(action==='warning'){room.warningAt=now;}
  else if(action==='convoy'){room.convoy=true;room.speedLimit=25;}
  else if(action==='reroute'){room.rerouted=true;}
  else return{ok:false,error:'unknown warden action'};
  /* Log only the validated speed value: warning/convoy ignore value,
     so embedding it stored a malformed caller's object coerced as
     '[object Object]' — or an unbounded string — in the room log. */
  pushLog(room,now,'Warden control: '+action+(action==='speed'?' '+value:''));
  return{ok:true,room,speedLimit:room.speedLimit||40,convoy:!!room.convoy};
}
/* Common Indian city abbreviations people actually type in the route
   planner (hyd, vijy, blr...). Nominatim finds nothing for 'vijy', so
   the real-route lookup failed on the laptop while full names worked
   on the phone. Same map copied in public/app.js; tests pin it here. */
const CITY_ALIASES={hyd:'Hyderabad',hyderabad:'Hyderabad',vijy:'Vijayawada',vij:'Vijayawada',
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
  const key=String(name||'').toLowerCase().replace(/[^a-z]/g,'');
  return CITY_ALIASES[key]||null;}
function geocodeVariants(name){
  const clean=String(name||'').trim(),alias=expandPlaceAlias(clean),out=[];
  if(alias)out.push(alias+', India');
  out.push(clean);
  if(!/india/i.test(clean))out.push(clean+', India');
  return out.filter((v,i)=>v&&out.indexOf(v)===i);}
/* Real-route practice shape: turn an OSRM route geometry ([lon,lat]
   pairs) into the drill's 8-point turning route (start + 7 task
   zones). The real route's turns are kept — the biggest heading
   changes become the task points, remaining gaps are split evenly —
   then segment lengths are compressed (sqrt) and the whole shape is
   rotated so start->finish runs west->east and fitted into the
   playfield. Shape/turns are the real route's; scale/orientation are
   normalised so any city pair is drivable in the 60s drill. Pure and
   shared (copied) by public/game.js; tests pin the behaviour here. */
function routeShapeFromGeometry(coords){
  if(!Array.isArray(coords)||coords.length<2)throw new Error('route geometry needed');
  const pts=[];
  for(const c of coords){
    if(!Array.isArray(c)||!Number.isFinite(c[0])||!Number.isFinite(c[1]))continue;
    pts.push([c[0],c[1]]);
  }
  if(pts.length<2)throw new Error('route geometry needed');
  const lat0=pts.reduce((a,p)=>a+p[1],0)/pts.length;
  const kx=111320*Math.cos(lat0*Math.PI/180),ky=110540;
  /* metres, north = -z so the minimap shape matches the real map */
  let xy=pts.map(p=>[(p[0]-pts[0][0])*kx,-(p[1]-pts[0][1])*ky]);
  xy=xy.filter((p,i)=>i===0||Math.hypot(p[0]-xy[i-1][0],p[1]-xy[i-1][1])>1);
  if(xy.length<2)throw new Error('route too short');
  const cum=[0];
  for(let i=1;i<xy.length;i++)cum.push(cum[i-1]+Math.hypot(xy[i][0]-xy[i-1][0],xy[i][1]-xy[i-1][1]));
  const total=cum[cum.length-1];
  if(total<50)throw new Error('route too short');
  function atArc(d){
    d=Math.max(0,Math.min(total,d));
    let i=1;while(i<cum.length-1&&cum[i]<d)i++;
    const seg=cum[i]-cum[i-1]||1,t=(d-cum[i-1])/seg;
    return[xy[i-1][0]+(xy[i][0]-xy[i-1][0])*t,xy[i-1][1]+(xy[i][1]-xy[i-1][1])*t];
  }
  /* turn candidates: heading change over a +-2.5%-of-route window */
  const win=total*0.025,cands=[];
  for(let d=total*0.07;d<total*0.93;d+=total/160){
    const a=atArc(d-win),b=atArc(d),c=atArc(d+win);
    const h1=Math.atan2(b[0]-a[0],b[1]-a[1]),h2=Math.atan2(c[0]-b[0],c[1]-b[1]);
    let dh=h2-h1;while(dh>Math.PI)dh-=2*Math.PI;while(dh<-Math.PI)dh+=2*Math.PI;
    cands.push({d,turn:Math.abs(dh)});
  }
  cands.sort((a,b)=>b.turn-a.turn);
  const picked=[];
  for(const c of cands){
    if(picked.length>=6)break;
    if(c.turn<0.18)break; /* under ~10 degrees is not a real turn */
    if(picked.every(p=>Math.abs(p-c.d)>total*0.09))picked.push(c.d);
  }
  /* fill remaining task points at even fractions of the route, so a
     straight highway still gets evenly spaced practice zones */
  for(let i=1;i<7&&picked.length<6;i++){
    const d=total*i/7;
    if(picked.every(p=>Math.abs(p-d)>total*0.05))picked.push(d);
  }
  while(picked.length<6){
    const bounds=[0,...picked.sort((a,b)=>a-b),total];
    let best=0,bestGap=0;
    for(let i=1;i<bounds.length;i++)
      if(bounds[i]-bounds[i-1]>bestGap){bestGap=bounds[i]-bounds[i-1];best=i;}
    picked.push((bounds[best-1]+bounds[best])/2);
  }
  picked.sort((a,b)=>a-b);
  const nodes=[0,...picked,total].map(atArc);
  /* segment lengths: sqrt-compressed so a 200km highway leg and a
     2km city leg both stay drivable, clamped, total ~150 units */
  let lens=[];
  for(let i=1;i<nodes.length;i++)
    lens.push(Math.sqrt(Math.hypot(nodes[i][0]-nodes[i-1][0],nodes[i][1]-nodes[i-1][1])));
  const lsum=lens.reduce((a,b)=>a+b,0);
  lens=lens.map(l=>Math.max(11,Math.min(36,l/lsum*150)));
  const lsum2=lens.reduce((a,b)=>a+b,0);
  lens=lens.map(l=>l/lsum2*150);
  /* headings from the real nodes, turn clamped to 80 degrees so a
     hairpin on the real route stays steerable in fog */
  const heads=[];let prev=null;
  for(let i=1;i<nodes.length;i++){
    let h=Math.atan2(nodes[i][0]-nodes[i-1][0],nodes[i][1]-nodes[i-1][1]);
    if(prev!==null){
      let dh=h-prev;while(dh>Math.PI)dh-=2*Math.PI;while(dh<-Math.PI)dh+=2*Math.PI;
      dh=Math.max(-1.4,Math.min(1.4,dh));h=prev+dh;
    }
    heads.push(h);prev=h;
  }
  let shape=[[0,0]];
  for(let i=0;i<7;i++)
    shape.push([shape[i][0]+Math.sin(heads[i])*lens[i],shape[i][1]+Math.cos(heads[i])*lens[i]]);
  /* rotate start->finish axis to west->east, fit box x[-54,46] z[-13,13] */
  const end=shape[7],axis=Math.atan2(end[1],end[0]);
  const ca=Math.cos(-axis),sa=Math.sin(-axis);
  shape=shape.map(p=>[p[0]*ca-p[1]*sa,p[0]*sa+p[1]*ca]);
  const xs=shape.map(p=>p[0]),zs=shape.map(p=>p[1]);
  const w=Math.max(...xs)-Math.min(...xs)||1,h=Math.max(...zs)-Math.min(...zs)||1;
  const scale=Math.min(100/w,26/h);
  const cx=(Math.max(...xs)+Math.min(...xs))/2,cz=(Math.max(...zs)+Math.min(...zs))/2;
  const points=shape.map(p=>[
    Math.round((p[0]-cx)*scale*10)/10-4,
    Math.round((p[1]-cz)*scale*10)/10]);
  const turns=[];
  for(let i=1;i<7;i++){
    const h1=Math.atan2(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
    const h2=Math.atan2(points[i+1][0]-points[i][0],points[i+1][1]-points[i][1]);
    let dh=(h2-h1)*180/Math.PI;while(dh>180)dh-=360;while(dh<-180)dh+=360;
    turns.push(Math.round(dh));
  }
  let length=0;
  for(let i=1;i<8;i++)length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  return{points,turns,length:Math.round(length)};
}
module.exports={OBJECTIVES,makeCode,createRoom,joinRoom,startRoom,wardenAction,wardenControl,
  completeObjective,debrief,SENSORS,HAZARDS,riskFor,dashboard,validateReport,annotateReports,verifyReport,makeReportId,routePlan,validateAlert,maskContact,
  conditions:require('../public/conditions.js'),
  routeShapeFromGeometry,expandPlaceAlias,geocodeVariants};
