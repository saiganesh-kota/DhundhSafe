import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand, SubscribeCommand } from '@aws-sdk/client-sns';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { createHash } from 'node:crypto';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});
const sfn = new SFNClient({});
const ses = new SESClient({});
const FROM_EMAIL = (process.env.ALERT_FROM_EMAIL||'').trim();
const TABLE = process.env.ROOMS_TABLE, TOPIC = process.env.ALERT_TOPIC_ARN;
/* TOPIC is the driver fog-alert topic (user email signups subscribe to
   it): fog/hazard reports and pileup-risk escalation publish there so
   confirmed subscribers get the alert by email, plus the weekly
   reminder. Internal patrol/operator traffic (route sent, safe stay,
   CloudWatch alarm) stays on the separate patrol topic, or every driver
   who signed up for fog alerts would also receive operator traffic. */
const PATROL = process.env.PATROL_TOPIC_ARN || TOPIC;
/* hint fields: parity with core.OBJECTIVES / local GET /api/objectives,
   which the Lambda previously omitted. */
export const OBJECTIVES = [
  { id:'hazards', title:'Hazard lights ON', who:'driver', x:-48, z:0, hint:'Slow down, hazards on, press E' },
  { id:'lowbeam', title:'Low beam + defogger', who:'driver', x:-48, z:12, hint:'Clear snow/fog from windshield, press E' },
  { id:'sensor', title:'Fog sensor report', who:'driver', x:-16, z:12, hint:'Report visibility at sensor, press E' },
  { id:'verify', title:'Warden verifies pileup risk', who:'warden', x:-16, z:-12, hint:'Warden: Observe, Verify, Send route' },
  { id:'convoy', title:'Join convoy, keep 8s gap', who:'driver', x:16, z:-12, hint:'Follow patrol slowly, press E in convoy zone' },
  { id:'blackice', title:'Black-ice patch: gentle brake', who:'driver', x:16, z:12, hint:'No sudden brake on ice, press E slowly' },
  { id:'exit', title:'Safe stay: dhaba shelter', who:'driver', x:48, z:12, hint:'Park safely at dhaba shelter, stay warm till fog clears' }];
/* CORS lockdown: echo Access-Control-Allow-Origin only for the deployed
   site / S3 fallback / localhost (ALLOWED_ORIGINS from the template),
   never '*'. Security headers on every API response. */
const ALLOWED=(process.env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
let reqOrigin='';
const json=(code,obj)=>({statusCode:code,headers:{'Content-Type':'application/json',
  ...(ALLOWED.includes(reqOrigin)?{'Access-Control-Allow-Origin':reqOrigin,'Vary':'Origin'}:{}),
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Strict-Transport-Security':'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Cache-Control':'no-store'},body:JSON.stringify(obj)});
function makeCode(){const A='ABCDEFGHJKMNPQRSTUVWXYZ23456789';const r=new Uint32Array(5);globalThis.crypto.getRandomValues(r);let s='';for(let i=0;i<5;i++)s+=A[r[i]%A.length];return s;}
async function getRoom(code){const r=await db.send(new GetCommand({TableName:TABLE,Key:{code}}));return r.Item||null;}
async function alert(msg){try{await sns.send(new PublishCommand({TopicArn:PATROL,Subject:'DhundhSafe alert',Message:msg}));}catch(e){}}
/* Driver-topic email: fog/hazard reports, pileup-risk escalation and
   the weekly reminder. SNS only delivers to subscribers who clicked
   the confirmation link in their signup email (AWS anti-spam rule). */
async function alertDrivers(subject,msg){
  /* Direct SES mail first (when a verified sender is configured):
     no SNS confirmation needed for verified addresses. Failures are
     swallowed/logged - SNS publish below is the fallback for everyone
     else (and the only path until SES production access). */
  if(FROM_EMAIL){
    try{
      const emails=new Set(); let startKey;
      do{
        const r=await db.send(new ScanCommand({TableName:TABLE,
          FilterExpression:'begins_with(code,:p) AND channel=:c',
          ExpressionAttributeValues:{':p':'ALERT#',':c':'email'},
          ExclusiveStartKey:startKey}));
        for(const it of (r.Items||[])) if(it.contact) emails.add(it.contact);
        startKey=r.LastEvaluatedKey;
      }while(startKey&&emails.size<200);
      /* Parallel batches: sequential sends could time out the 15s
         Lambda before the HTTP response / SNS fallback. */
      const list=[...emails].slice(0,200);
      for(let i=0;i<list.length;i+=25){
        await Promise.allSettled(list.slice(i,i+25).map(to=>
          ses.send(new SendEmailCommand({Source:FROM_EMAIL,
            Destination:{ToAddresses:[to]},
            Message:{Subject:{Data:subject},Body:{Text:{Data:msg}}}}))
          .catch(e=>console.log('SES direct alert failed for a signup:',e.name||'error'))));
      }
    }catch(e){console.log('SES direct alert scan failed:',e.name||'error');}
  }
  try{await sns.send(new PublishCommand({TopicArn:TOPIC,Subject:subject,Message:msg}));}catch(e){}
}
const HAZARD_LABELS={'dense-fog':'Dense fog','stopped-vehicle':'Stopped vehicle',
  'pileup':'Pileup','black-ice':'Black ice','low-visibility':'Low visibility','other':'Hazard'};
/* Number(null)===0 / Number(true)===1: reject JSON null/boolean/empty
   instead of silently reading them as km 0 / hour 0 (parity with core). */
function numField(v){
  if(typeof v==='number')return v;
  if(typeof v==='string'&&v.trim()!=='')return Number(v);
  return NaN;
}
/* Same strictness for text fields (core parity): String({}) is
   '[object Object]', so a malformed JSON body used to be accepted and
   stored/displayed coerced (route from '[object Object]', report note,
   alert route, warden seat name) instead of rejected/defaulted. */
function strField(v){return typeof v==='string'?v:'';}

const SENSORS=[
 {id:'km-18',name:'KM 18 · Toll plaza',visibility:120,trend:'falling'},
 {id:'km-42',name:'KM 42 · River bridge',visibility:20,trend:'dense'},
 {id:'km-67',name:'KM 67 · Dhaba exit',visibility:55,trend:'stable'},
 {id:'km-91',name:'KM 91 · City entry',visibility:240,trend:'clearing'}];
function riskFor(v){v=Number(v);
  if(v<30)return{level:'critical',label:'CRITICAL — do not enter',speed:0,gap:'Park off-road',color:'red'};
  if(v<75)return{level:'high',label:'HIGH — convoy only',speed:25,gap:'8 seconds',color:'orange'};
  if(v<150)return{level:'medium',label:'MEDIUM — slow down',speed:40,gap:'6 seconds',color:'amber'};
  if(v<300)return{level:'low',label:'LOW — stay alert',speed:60,gap:'4 seconds',color:'mint'};
  return{level:'clear',label:'CLEAR',speed:80,gap:'3 seconds',color:'green'};}
/* Seed reports parity: the local server and the in-browser demo both
   start with these two driver reports, but the Lambda returned an
   empty list until someone submitted one, so the deployed dashboard
   showed "No reports yet" where local/demo showed the KM 42 / KM 67
   reports. Show the same seeds until the first real report arrives
   (sample data must not outrank a real report); a DynamoDB error
   still returns [] rather than faking a feed during an outage. */
function seedReports(){
  return[{id:'seed-km42',km:42,visibility:20,hazard:'dense-fog',note:'River bridge, near zero visibility',risk:riskFor(20),at:Date.now()-600000},
    {id:'seed-km67',km:67,visibility:55,hazard:'stopped-vehicle',note:'Truck on shoulder, hazards on',risk:riskFor(55),at:Date.now()-300000}];
}
async function listReports(limit){
  try{let items=[],lastKey;
    do{const r=await db.send(new ScanCommand({TableName:TABLE,
      FilterExpression:'begins_with(code,:p)',ExpressionAttributeValues:{':p':'REPORT#'},
      ExclusiveStartKey:lastKey}));
      items=items.concat(r.Items||[]);lastKey=r.LastEvaluatedKey;}while(lastKey);
    /* dashboard shows latest 8 (core.dashboard parity); the reports
       endpoint returns 20, matching the local server */
    if(!items.length)items=seedReports();
    return annotate(items.sort((a,b)=>b.at-a.at)).slice(0,limit||8).map(pubItem);}catch{return[];}
}
/* Parity with core.debrief / local server: room responses carry a
   debrief (seconds, tasks/55 + time/10 score; safety/35 is tracked
   in the game client). Lambda previously omitted it entirely. */
/* Local API parity / hygiene: DynamoDB ttl (and the internal
   REPORT#/ALERT# partition keys) are storage details, not API fields.
   Local server responses never carried them; strip before returning. */
function pubRoom(room){if(!room)return room;const{ttl,...rest}=room;return rest;}
function annotate(list){
  return list.map(r=>{
    const skm=x=>Number(/KM\s*(\d+)/.exec(x.name)[1]);
    const s=SENSORS.reduce((a,b)=>Math.abs(skm(a)-r.km)<=Math.abs(skm(b)-r.km)?a:b);
    const sensorOk=Math.abs(skm(s)-r.km)<=5&&r.visibility<=150&&Math.abs(s.visibility-r.visibility)<=60;
    const peers=list.some(o=>o!==r&&o.reporter&&r.reporter&&o.wardenVerdict!=='rejected'&&o.reporter!==r.reporter&&Math.abs(o.km-r.km)<=3&&Math.abs(o.at-r.at)<=1800000);
    const seed=!r.reporter;
    let status=(seed||sensorOk||peers)?'verified':'unverified';
    let verifiedBy=seed?'sensor network':sensorOk?'matches fog sensor':peers?'another driver agrees':null;
    /* the warden's decision overrides the automatic check (core parity) */
    if(r.wardenVerdict==='verified'){status='verified';verifiedBy='warden';}
    else if(r.wardenVerdict==='rejected'){status='rejected';verifiedBy='warden';}
    return{...r,status,verifiedBy};});
}
function pubItem(item){const{ttl,code,contact,reporter,wardenVerdict,wardenAt,...rest}=item;
  const id=rest.id||(code?String(code).replace(/^REPORT#/,'').replace('#','-'):undefined);
  return id?{...rest,id}:rest;} /* contact: raw signup email, internal only for SES direct alerts */
function debrief(room){
  if(!room||!room.startedAt)return null;
  const secs=Math.round(((room.finishedAt||Date.now())-room.startedAt)/1000);
  const score=Math.min(100,Math.round(Math.min(room.step,7)/7*55)
    +(room.status==='won'?Math.max(0,Math.min(10,Math.round((70-secs)/6))):0));
  return{seconds:secs,score,objectivesDone:room.step,status:room.status};
}
async function dashboard(){
  const sensors=SENSORS.map(x=>({...x,risk:riskFor(x.visibility)}));
  const worst=sensors.reduce((a,b)=>a.visibility<b.visibility?a:b);
  const reps=await listReports();
  const live=reps.filter(r=>r.status==='verified'&&Date.now()-r.at<3600000).map(r=>r.visibility);
  return{sensors,worst,overall:riskFor(Math.min(worst.visibility,...live)),reports:reps,
    advice:'Dense fog at '+worst.name+'. Hold at a safe stay, hazards on, wait for warden route.'};
}

async function handle(event){
  if(event.body&&event.body.length>16384)return json(400,{error:'request too large'});
  const path=event.rawPath||'', method=event.requestContext?.http?.method||'GET';
  reqOrigin=(event.headers&&(event.headers.origin||event.headers.Origin))||'';
  let body={}; try{body=JSON.parse(event.body||'{}');}
  catch{return json(400,{error:'invalid JSON'});}
  if(!body||typeof body!=='object'||Array.isArray(body))
    return json(400,{error:'body must be a JSON object'});
  if(method==='GET'&&path.endsWith('/api/health'))return json(200,{ok:true,service:'dhundhsafe',mode:'aws-lambda'}); /* GET-only, local/template parity */
  if(method==='GET'&&path.endsWith('/api/objectives'))return json(200,{objectives:OBJECTIVES});

  if(method==='GET'&&path.endsWith('/api/dashboard'))return json(200,await dashboard());
  if(method==='GET'&&path.endsWith('/api/reports'))return json(200,{reports:await listReports(20)});
  if(method==='POST'&&path.endsWith('/api/reports')){
    const km=numField(body.km),visibility=numField(body.visibility);
    const hazards=['dense-fog','stopped-vehicle','pileup','black-ice','low-visibility','other'];
    if(!(km>=0&&km<=500))return json(400,{error:'km must be between 0 and 500'});
    if(!(visibility>=0&&visibility<=2000))return json(400,{error:'visibility must be between 0 and 2000'});
    if(!hazards.includes(body.hazard))return json(400,{error:'unknown hazard type'});
    const who=createHash('sha256').update(String(event.requestContext?.http?.sourceIp||'')).digest('hex').slice(0,10);
    const recent=(await db.send(new ScanCommand({TableName:TABLE,FilterExpression:'begins_with(code,:p) AND reporter = :w AND #a > :t',
      ExpressionAttributeNames:{'#a':'at'},ExpressionAttributeValues:{':p':'REPORT#',':w':who,':t':Date.now()-600000}}))).Items||[];
    if(recent.length>=5)return json(429,{error:'Too many reports. Try again in a few minutes.'});
    const rid=Date.now()+'-'+Math.random().toString(36).slice(2,7);
    const report={reporter:who,id:rid,code:'REPORT#'+rid.replace('-','#'),
      km,visibility,hazard:body.hazard,note:strField(body.note).slice(0,160),
      risk:riskFor(visibility),at:Date.now(),ttl:Math.floor(Date.now()/1000)+604800};
    await db.send(new PutCommand({TableName:TABLE,Item:report}));
    const risk=report.risk, label=HAZARD_LABELS[body.hazard]||'Hazard';
    const advice=risk.speed===0?'Do not enter this stretch. Park off-road at a safe stay, hazards on, and wait for the fog to clear.'
      :'Max safe speed '+risk.speed+' km/h, keep a '+risk.gap+' following gap, hazard lights and low beam on.';
    await alert('DhundhSafe report KM '+km+': '+body.hazard+', visibility '+visibility+'m.');
    await alertDrivers('DhundhSafe fog alert: KM '+km+', visibility '+visibility+'m',
      label+' reported at KM '+km+'. Visibility is about '+visibility+'m ('+risk.label+').'
      +(report.note?' Driver note: '+report.note.replace(/https?:\/\/\S+|www\.\S+/gi,'[link removed]'):'')
      +'\n\n'+advice
      +'\nCheck the live fog dashboard and safe-departure planner in DhundhSafe before you start, and keep safe stops (KM 18, KM 67, KM 91) in mind.'
      +'\nBefore you leave: hazard lights + fog lamps working, low beam, full fuel, water/blanket/torch, share live location.');
    return json(201,{report:pubItem(report),dashboard:await dashboard()});
  }
  /* Warden decision on a driver report (core.verifyReport parity). */
  const vm=path.match(/\/api\/reports\/([A-Za-z0-9-]{3,40})\/verify$/);
  if(method==='POST'&&vm){
    const verdict=body.verdict;
    if(!['verified','rejected','clear'].includes(verdict))return json(400,{error:'verdict must be verified, rejected or clear'});
    if(vm[1].startsWith('seed-'))return json(400,{error:'sample reports cannot be changed — submit a real report first'});
    try{
      await db.send(new UpdateCommand({TableName:TABLE,Key:{code:'REPORT#'+vm[1].replace('-','#')},
        UpdateExpression:verdict==='clear'?'REMOVE wardenVerdict SET wardenAt=:t':'SET wardenVerdict=:v, wardenAt=:t',
        ConditionExpression:'attribute_exists(code)',
        ExpressionAttributeValues:verdict==='clear'?{':t':Date.now()}:{':v':verdict,':t':Date.now()}}));
    }catch(e){
      if(e&&e.name==='ConditionalCheckFailedException')return json(404,{error:'report not found'});
      return json(500,{error:'could not save the warden decision'});}
    const list=await listReports(20);
    return json(200,{report:list.find(r=>r.id===vm[1])||null,dashboard:await dashboard()});
  }
  if(method==='POST'&&path.endsWith('/api/route')){
    const from=strField(body.from).trim().slice(0,60),to=strField(body.to).trim().slice(0,60);
    const hour=numField(body.hour);
    if(!from||!to)return json(400,{error:'from and to are required'});
    if(!Number.isInteger(hour)||hour<0||hour>23)return json(400,{error:'hour must be 0-23'});
    const fog=[55,40,30,25,20,18,22,45,90,180,320,520,700,760,720,640,520,380,240,150,110,85,70,60];
    const visibility=fog[hour],risk=riskFor(visibility);
    let bestHour=hour;for(let h=0;h<24;h++)if(fog[h]>fog[bestHour])bestHour=h;
    const saferHour=visibility>=300?hour /* already clear: depart now, not tomorrow (core parity) */
      :fog[(hour+3)%24]>visibility?(hour+3)%24:bestHour;
    return json(200,{plan:{from,to,hour,visibility,risk,
      decision:risk.speed===0?'WAIT — do not start':risk.level==='high'?'CONVOY ONLY':'GO WITH CARE',
      bestDeparture:saferHour+':00'+(saferHour<hour?' next day':''),bestVisibility:fog[saferHour],
      stops:['KM 18 toll plaza','KM 67 dhaba exit','KM 91 city entry'],
      checklist:['Hazard lights working','Fog lamps / low beam','Full fuel + phone charged',
        'Water, blanket, torch','Share live location with family']}});
  }
  if(method==='POST'&&path.endsWith('/api/alerts')){
    const contact=strField(body.contact).trim();
    if(contact.length>254)return json(400,{error:'enter a valid email or phone'});
    const route=strField(body.route).trim().slice(0,60)||'NH-48';
    const okEmail=/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact);
    const okPhone=/^\+?[0-9]{10,15}$/.test(contact.replace(/[\s-]/g,''));
    if(!okEmail&&!okPhone)return json(400,{error:'enter a valid email or phone'});
    const masked=okEmail?contact.split('@')[0].slice(0,2)+'***@'+contact.split('@')[1]:'***'+contact.slice(-4); /* split first: slice(0,2) on 'a@b.co' gave 'a@***@b.co' (core maskContact parity) */
    const item={code:'ALERT#'+Date.now()+'#'+Math.random().toString(36).slice(2,7),
      contactMasked:masked,contact:okEmail?contact:undefined,route,channel:okEmail?'email':'sms',at:Date.now(),
      ttl:Math.floor(Date.now()/1000)+2592000};
    await db.send(new PutCommand({TableName:TABLE,Item:item}));
    if(okEmail){
      try{await sns.send(new SubscribeCommand({TopicArn:TOPIC,Protocol:'email',Endpoint:contact}));}
      catch(e){return json(201,{alert:pubItem(item),message:'Alert signup saved, but email subscription could not start. Try again for '+route});}
      return json(201,{alert:pubItem(item),message:FROM_EMAIL?'Fog alerts on for '+route+' — alert mail will come direct to your email (verified addresses; also tap Confirm subscription in the AWS mail as backup)':'Check your email and click the confirmation link — after confirming, fog report alerts for '+route+' will come to your mail'});
    }
    return json(201,{alert:pubItem(item),message:'Phone alerts are off on AWS (SMS sandbox). Use email for fog alerts on '+route});
  }
  if(method==='POST'&&path.endsWith('/api/rooms')){
    /* String() first: a JSON number/array code (12345 / ["ABCDE"]) passes
       the regex via String() but would then be used as a non-string
       DynamoDB key and 500; local server already coerces. */
    let code=/^[A-Z0-9]{5}$/.test(String(body.code||''))?String(body.code):makeCode();
    /* Compare the coerced string: body.code===code is false for a numeric
       code (12345 !== '12345'), so an existing room was skipped and a
       different random room created instead of returning it (local parity). */
    const requested=String(body.code||'')===code;
    if(requested){const existing=await getRoom(code);
      if(existing)return json(200,{room:pubRoom(existing)});}
    /* A generated code that loses the conditional-put race must
       regenerate and retry, not return the other player's room
       (local server parity); only a requested code returns existing. */
    for(let attempt=0;attempt<8;attempt++){
      if(!requested)while(await getRoom(code))code=makeCode();
      const room={code,seats:{searcher:null,warden:null},step:0,status:'lobby',
        createdAt:Date.now(),startedAt:null,finishedAt:null,wardenStage:0,
        speedLimit:40,convoy:false,log:[],ttl:Math.floor(Date.now()/1000)+86400};
      try{
        await db.send(new PutCommand({TableName:TABLE,Item:room,
          ConditionExpression:'attribute_not_exists(code)'}));
        return json(201,{room:pubRoom(room)});
      }catch(e){
        if(e.name!=='ConditionalCheckFailedException')throw e;
        if(requested)return json(200,{room:pubRoom(await getRoom(code))});
        code=makeCode();}
    }
    return json(409,{error:'could not allocate a room code, try again'});
  }
  const m=path.match(/\/api\/rooms\/([A-Z0-9]{5})(?:\/(join|start|warden|complete))?$/);
  if(m){
    const room=await getRoom(m[1]);
    if(!room)return json(404,{error:'room not found'});
    if(method==='GET'&&!m[2])return json(200,{room:pubRoom(room),debrief:debrief(room)});
    if(method!=='POST'||!m[2])return json(404,{error:'not found'});
    const ttl=Math.floor(Date.now()/1000)+86400;
    async function atomicUpdate(expr,cond,values){
      /* TTL is a DynamoDB reserved word: bare 'ttl=:ttl' in an update
         expression is a ValidationException, so alias it as #ttl.
         (status is likewise aliased as #st at the call sites.) */
      expr=expr.replace(/\bttl=/g,'#ttl=');
      // DynamoDB rejects placeholders that the expressions do not use, so send only the used ones.
      const used=expr+' '+cond, names={};
      if(used.includes('#st'))names['#st']='status';
      if(used.includes('#ttl'))names['#ttl']='ttl';
      if(used.includes('#log'))names['#log']='log'; /* LOG is also reserved */
      if(used.includes('#role'))names['#role']=body.role;
      try{
        const params={TableName:TABLE,Key:{code:m[1]},
          UpdateExpression:expr,ConditionExpression:cond,
          ExpressionAttributeValues:{...values,':ttl':ttl},ReturnValues:'ALL_NEW'};
        if(Object.keys(names).length)params.ExpressionAttributeNames=names;
        const r=await db.send(new UpdateCommand(params));
        return r.Attributes;
      }catch(e){if(e.name==='ConditionalCheckFailedException')return null;throw e;}
    }
    /* Room log parity: core pushLog records start / warden / control /
       objective entries (capped at the latest 60), but the Lambda never
       appended, so the deployed room log stayed [] forever. Append
       atomically in each update below, then trim to 60 like core; the
       trim is conditional on the log being unchanged, so a concurrent
       append is never overwritten by a stale snapshot. */
    const logEntry=(text)=>[{at:Date.now(),text}];
    async function trimLog(updated){
      if(!updated||!Array.isArray(updated.log)||updated.log.length<=60)return updated;
      try{
        const r=await db.send(new UpdateCommand({TableName:TABLE,Key:{code:m[1]},
          UpdateExpression:'SET #log=:trimmed',ConditionExpression:'#log=:old',
          ExpressionAttributeNames:{'#log':'log'},
          ExpressionAttributeValues:{':trimmed':updated.log.slice(-60),':old':updated.log},
          ReturnValues:'ALL_NEW'}));
        return r.Attributes;
      }catch(e){return updated;} /* lost the race: next append trims again */
    }
    if(m[2]==='join'){
      if(!['searcher','warden'].includes(body.role))return json(400,{error:'bad role'});
      const name=(typeof body.name==='string'&&body.name)?body.name.slice(0,40):body.role;
      /* Seats start as DynamoDB NULL (JS null marshals to the NULL type),
         so attribute_not_exists is false for an empty seat; the canonical
         empty-seat test is attribute_type(..., 'NULL'), not '= :null'. */
      /* attribute_exists(code) is load-bearing: DynamoDB Update upserts,
         so without it a join racing the room's TTL deletion would
         resurrect a partial room (code + one seat + ttl, no status/step)
         instead of failing. A conditional failure on a room that no
         longer exists is 404, not 'seat taken' (local parity). */
      const updated=await atomicUpdate(
        'SET seats.#role=:name, ttl=:ttl','attribute_exists(code) AND (attribute_not_exists(seats.#role) OR attribute_type(seats.#role,:nulltype) OR seats.#role=:name)',
        {':name':name,':nulltype':'NULL'});
      if(!updated){
        if(!await getRoom(m[1]))return json(404,{error:'room not found'});
        return json(409,{error:'seat taken'});}
      if(updated.seats&&updated.seats.searcher&&updated.seats.warden&&updated.status==='lobby'){
        const ready=await atomicUpdate('SET #st=:ready, ttl=:ttl','#st=:lobby',
          {':ready':'ready',':lobby':'lobby'});
        if(ready)return json(200,{room:pubRoom(ready),debrief:debrief(ready)});}
      return json(200,{room:pubRoom(updated),debrief:debrief(updated)});
    }else if(m[2]==='start'){
      /* Restart/replay after timeout or mid-drill: status is still 'playing'
         with the old step, so start resets the run (stale ladder is guarded
         by startedAt in escalate). */
      const preStart=room.status==='lobby'||room.status==='ready';
      const startExpr=(preStart
        ?'SET #st=:playing, startedAt=:now, finishedAt=:null, step=:zero, wardenStage=:zero, ttl=:ttl'
        :'SET #st=:playing, startedAt=:now, finishedAt=:null, step=:zero, wardenStage=:zero, speedLimit=:lim, convoy=:false, ttl=:ttl')
        +', #log=list_append(if_not_exists(#log,:empty),:entry)'
        +' REMOVE warningAt'; /* parity with core startRoom: no stale warning on replay */
      const startVals={':playing':'playing',':now':Date.now(),':zero':0,':null':null,':lim':40,':false':false,
        ':empty':[],':entry':logEntry('Drill started')};
      Object.keys(startVals).forEach(k=>{if(!startExpr.includes(k))delete startVals[k];});
      const updated=await trimLog(await atomicUpdate(startExpr,'attribute_exists(code)',startVals));
      /* The only condition is attribute_exists(code), so a failure means
         the room was deleted (TTL) after the existence check above:
         that is 404, not 200 with room:null. */
      if(!updated)return json(404,{error:'room not found'});
      if(process.env.STATE_MACHINE_ARN){
        try{await sfn.send(new StartExecutionCommand({
          stateMachineArn:process.env.STATE_MACHINE_ARN,
          name:'room-'+m[1]+'-'+Date.now(),
          input:JSON.stringify({code:m[1],startedAt:updated.startedAt})}));}catch(e){}
      }
      return json(200,{room:pubRoom(updated),debrief:debrief(updated)});
    }else if(m[2]==='warden'&&['speed','warning','convoy','reroute'].includes(body.action)){
      if(body.action==='speed'&&![15,25,40,60].includes(typeof body.value==='number'?body.value:NaN))
        return json(400,{error:'speed limit must be 15, 25, 40 or 60'});
      const expr=(body.action==='warning'?'SET warningAt=:now, ttl=:ttl'
        :body.action==='reroute'?'SET reroutedAt=:now, ttl=:ttl'
        :body.action==='convoy'?'SET convoy=:true, speedLimit=:lim, ttl=:ttl'
        :'SET speedLimit=:lim, ttl=:ttl')
        +', #log=list_append(if_not_exists(#log,:empty),:entry)';
      const vals={':now':Date.now(),':true':true,
        ':lim':body.action==='convoy'?25:Number(body.value),':playing':'playing',':lobby':'lobby',':ready':'ready',
        /* Log only the validated speed value (core parity): warning/
           convoy ignore value, so embedding it stored a malformed
           caller's object coerced as '[object Object]' — or an
           unbounded string — in the DynamoDB room log. */
        ':empty':[],':entry':logEntry('Warden control: '+body.action+(body.action==='speed'?' '+body.value:''))};
      const used=expr+' #st IN (:playing,:lobby,:ready)';
      Object.keys(vals).forEach(k=>{if(!used.includes(k))delete vals[k];});
      const updated=await trimLog(await atomicUpdate(expr,'#st IN (:playing,:lobby,:ready)',vals));
      if(!updated){
        if(!await getRoom(m[1]))return json(404,{error:'room not found'});
        return json(409,{error:'not playing'});}
      return json(200,{room:pubRoom(updated),debrief:debrief(updated),speedLimit:updated.speedLimit||40,convoy:!!updated.convoy});
    }else if(m[2]==='warden'){
      const order=['observe','verify','route'];
      const stage=order.indexOf(body.action);
      if(stage<0)return json(400,{error:'bad warden action'});
      /* Local parity: not-playing and out-of-order are distinct 409s
         (core wardenAction), not one merged message. */
      if(room.status!=='playing')return json(409,{error:'not playing'});
      const updated=await trimLog(await atomicUpdate(
        'SET wardenStage=:next, ttl=:ttl, #log=list_append(if_not_exists(#log,:empty),:entry)',
        'wardenStage=:stage AND #st=:playing',
        {':next':stage+1,':stage':stage,':playing':'playing',
         ':empty':[],':entry':logEntry('Warden: '+body.action)}));
      if(!updated){
        if(!await getRoom(m[1]))return json(404,{error:'room not found'});
        return json(409,{error:'out of order'});}
      if(body.action==='route')await alert('DhundhSafe room '+m[1]+': route sent to driver.');
      return json(200,{room:pubRoom(updated),debrief:debrief(updated),stage:updated.wardenStage});
    }else if(m[2]==='complete'){
      const step=typeof body.step==='number'?body.step:NaN;
      if(!Number.isInteger(step)||step<0||step>=OBJECTIVES.length)return json(400,{error:'bad objective'});
      if(step===3&&room.wardenStage<3)return json(400,{error:'warden must observe, verify, send route first'});
      /* Local parity: complete outside a drill is 'not playing',
         a stale/double step inside one is 'wrong objective'
         (core completeObjective), not one merged message. */
      if(room.status!=='playing')return json(409,{error:'not playing'});
      const won=step+1>=OBJECTIVES.length;
      const vals={':next':step+1,':step':step,':playing':'playing',
        ':empty':[],':entry':logEntry('Objective done: '+OBJECTIVES[step].title)};
      if(won){vals[':won']='won';vals[':now']=Date.now();}
      if(step===3)vals[':three']=3;
      const updated=await trimLog(await atomicUpdate(
        (won?'SET step=:next, #st=:won, finishedAt=:now, ttl=:ttl':'SET step=:next, ttl=:ttl')
          +', #log=list_append(if_not_exists(#log,:empty),:entry)',
        'step=:step AND #st=:playing'+(step===3?' AND wardenStage>=:three':''),vals));
      if(!updated){
        if(!await getRoom(m[1]))return json(404,{error:'room not found'});
        return json(409,{error:'wrong objective'});}
      if(won)await alert('DhundhSafe room '+m[1]+': driver reached the dhaba safe stay.');
      return json(200,{room:pubRoom(updated),debrief:debrief(updated)});
    }
  }
  return json(404,{error:'not found'});
}
export async function escalate(event){
  const code=event?.code;if(!code)return {ok:false};
  const room=await getRoom(code);
  /* Stale ladder from a previous run must not alert during a replay:
     only escalate if this execution belongs to the current drill start. */
  if(event?.startedAt&&room&&room.startedAt!==event.startedAt)return {ok:true,stale:true};
  if(room&&room.status==='playing'){
    await alert('DhundhSafe room '+code+': still in fog zone after 75s — alert patrol, close entry ramp.');
    await alertDrivers('DhundhSafe fog alert: pileup risk, driver still in fog zone',
      'A driver is still in the dense-fog zone after 75 seconds and has not reached a safe stay. Pileup risk is high.'
      +'\n\nDo not enter the fog stretch. Slow down early, hazard lights and low beam on, keep a long following gap, and park off-road at a safe stay (KM 18, KM 67, KM 91) until the warden route is clear.'
      +'\nCheck the live fog dashboard in DhundhSafe before starting your trip.');}
  return {ok:true};
}
export async function reminder(){
  await alertDrivers('DhundhSafe fog reminder','DhundhSafe weekly reminder: check fog sensors before the morning commute.');
  return {ok:true};
}

export async function handler(event){
  try{return await handle(event);}
  catch(e){console.log('handler error:',e&&e.name||'error');
    return json(500,{error:'server error — please retry'});}
}
