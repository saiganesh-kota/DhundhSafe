'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const core=require('./core');
const rooms=new Map();
const reports=[{id:'seed-km42',km:42,visibility:20,hazard:'dense-fog',note:'River bridge, near zero visibility',risk:core.riskFor(20),at:Date.now()-600000},{id:'seed-km67',km:67,visibility:55,hazard:'stopped-vehicle',note:'Truck on shoulder, hazards on',risk:core.riskFor(55),at:Date.now()-300000}];
const alerts=[];
const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const SEC_HEADERS={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com https://unpkg.com 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://*.execute-api.us-east-1.amazonaws.com wss://*.execute-api.us-east-1.amazonaws.com https://nominatim.openstreetmap.org https://router.project-osrm.org https://api.open-meteo.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"};
function json(res,code,obj){if(res.destroyed||res.writableEnded)return;res.writeHead(code,Object.assign({'Content-Type':'application/json','Cache-Control':'no-store'},SEC_HEADERS));res.end(JSON.stringify(obj));}
/* Rate limiting (security checklist): the AWS API throttles at the
   gateway (50 burst / 100 rps); the local server had none, so a script
   could hammer room creation / reports. 600 API requests/minute/IP is
   far above real play (lobby poll is 30/min) and stops abuse loops. */
const hits=new Map();
function rateLimited(req){
  const ip=req.socket.remoteAddress||'unknown', now=Date.now();
  let h=hits.get(ip);
  if(!h||now-h.start>=60000){h={start:now,count:0};hits.set(ip,h);}
  if(hits.size>10000)hits.clear();
  return ++h.count>600;
}
function body(req){return new Promise((resolve,reject)=>{let chunks=[],size=0,tooLarge=false;
  /* Drain an oversized body (discarding chunks) instead of destroying the
     socket, so the client gets a clean 400 rather than a closed connection.
     Buffer the raw bytes and decode once at the end: decoding each chunk
     separately (d+=c) corrupts any multi-byte character split across
     chunks — a Hindi/emoji report note arrived as replacement chars. */
  req.on('data',c=>{size+=c.length;if(size>16384){tooLarge=true;chunks=[];return;}chunks.push(c);});
  req.on('error',reject);
  req.on('end',()=>{if(tooLarge)return reject(new Error('body too large'));
    const d=Buffer.concat(chunks).toString('utf8');
    let parsed;try{parsed=JSON.parse(d||'{}')}catch{return reject(new Error('invalid JSON'));}
    /* 'null' / '5' / '[]' are valid JSON but not valid requests: handlers
       read fields off the body, so a non-object used to crash the server. */
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))
      return reject(new Error('body must be a JSON object'));
    resolve(parsed);});});}
async function handle(req,res){
  const url=new URL(req.url,'http://x');
  if(url.pathname.startsWith('/api/')&&rateLimited(req)){
    res.setHeader('Retry-After','60');
    return json(res,429,{error:'too many requests - slow down'});}
  if(req.method==='GET'&&url.pathname==='/api/health') return json(res,200,{ok:true,service:'dhundhsafe',mode:'local'});
  if(req.method==='GET'&&url.pathname==='/api/objectives') return json(res,200,{objectives:core.OBJECTIVES});
  if(req.method==='GET'&&url.pathname==='/api/dashboard') return json(res,200,core.dashboard(reports));
  if(req.method==='GET'&&url.pathname==='/api/reports') return json(res,200,{reports:core.annotateReports(reports).slice(-20).reverse()});
  if(req.method==='POST'&&(url.pathname==='/api/reports'||url.pathname==='/api/route'||url.pathname==='/api/alerts')){
    let b; try{b=await body(req);}catch(e){return json(res,400,{error:e.message});}
    try{
      if(url.pathname==='/api/reports'){const who=require('crypto').createHash('sha256').update(String(req.socket.remoteAddress)).digest('hex').slice(0,10);
        if(reports.filter(x=>x.reporter===who&&Date.now()-x.at<600000).length>=5)return json(res,429,{error:'Too many reports. Try again in a few minutes.'});
        const r=core.validateReport(b,who);reports.push(r);if(reports.length>200)reports.splice(0,reports.length-200);
        const ann=core.annotateReports(reports);return json(res,201,{report:ann[ann.length-1],dashboard:core.dashboard(reports)});}
      if(url.pathname==='/api/route') return json(res,200,{plan:core.routePlan(b)});
      const a=core.validateAlert(b);alerts.push(a);if(alerts.length>200)alerts.splice(0,alerts.length-200);return json(res,201,{alert:a,message:'Fog alerts on for '+a.route});
    }catch(e){return json(res,400,{error:e.message});}
  }
  /* Warden decision on a driver report: Verify / Reject / undo. This is what
     makes a report count (or stop counting) for the dashboard risk AND for
     the drill (hazards + the route the warden must reroute). */
  const vm=url.pathname.match(/^\/api\/reports\/([A-Za-z0-9-]{3,40})\/verify$/);
  if(vm&&req.method==='POST'){
    let b; try{b=await body(req);}catch(e){return json(res,400,{error:e.message});}
    const out=core.verifyReport(reports,vm[1],b.verdict);
    if(!out.ok)return json(res,out.error==='report not found'?404:400,{error:out.error});
    return json(res,200,{report:out.report,dashboard:core.dashboard(reports)});
  }
  if(req.method==='POST'&&url.pathname==='/api/rooms'){
    let b={}; try{b=await body(req);}catch(e){return json(res,400,{error:e.message});}
    let code=/^[A-Z0-9]{5}$/.test(String(b.code||''))?String(b.code):core.makeCode();
    /* Only a requested code returns its existing room (repeat create);
       a generated code that collides must regenerate, not hand back
       someone else's room (Lambda parity; the while below was dead). */
    if(String(b.code||'')===code&&rooms.has(code)) return json(res,200,{room:rooms.get(code)});
    while(rooms.has(code)) code=core.makeCode();
    const room=core.createRoom(code); rooms.set(code,room);
    if(rooms.size>500)rooms.delete(rooms.keys().next().value);
    return json(res,201,{room});
  }
  const m=url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{5})(?:\/(join|start|warden|complete))?$/);
  if(m){
    const room=rooms.get(m[1]);
    /* Nonexistent room is 404 for every action, matching the Lambda;
       locally join/start/warden/complete used to fall through to the
       core handlers and return 400 ('room not found' / 'not playing'). */
    if(!room) return json(res,404,{error:'room not found'});
    if(req.method==='GET'&&!m[2]) return json(res,200,{room,debrief:core.debrief(room)});
    if(req.method!=='POST'||!m[2]) return json(res,404,{error:'not found'});
    let b; try{b=await body(req);}catch(e){return json(res,400,{error:e.message});} let out;
    /* Lambda parity: malformed requests are 400 and are rejected before
       room-state checks (bad warden action / bad speed / bad objective /
       Task-4 warden gate), while state conflicts (seat taken, not
       playing, out of order, wrong objective) are 409. Locally every
       core error used to return 400, so the same request got a
       different status locally than on the deployed API. */
    if(m[2]==='warden'&&!['observe','verify','route','speed','warning','convoy','reroute'].includes(b.action))
      return json(res,400,{error:'bad warden action'});
    if(m[2]==='warden'&&b.action==='speed'&&![15,25,40,60].includes(typeof b.value==='number'?b.value:NaN))
      return json(res,400,{error:'speed limit must be 15, 25, 40 or 60'});
    if(m[2]==='complete'&&(!Number.isInteger(b.step)||b.step<0||b.step>=core.OBJECTIVES.length))
      return json(res,400,{error:'bad objective'});
    if(m[2]==='complete'&&b.step===3&&room.wardenStage<3)
      return json(res,400,{error:'warden must observe, verify, send route first'});
    if(m[2]==='join') out=core.joinRoom(room,b.role,typeof b.name==='string'?b.name.slice(0,40):''); /* non-string name must not coerce to '[object Object]' seat identity (core parity) */
    else if(m[2]==='start') out=core.startRoom(room);
    else if(m[2]==='warden') out=['speed','warning','convoy','reroute'].includes(b.action)
      ?core.wardenControl(room,b.action,b.value):core.wardenAction(room,b.action);
    else if(m[2]==='complete') out=core.completeObjective(room,b.step);
    else out={ok:false,error:'bad route'};
    if(!out.ok) return json(res,
      ['seat taken','not playing','out of order','wrong objective'].includes(out.error)?409:400,
      {error:out.error});
    const resp={room:room||out.room,debrief:core.debrief(room)};
    if(out.stage!==undefined)resp.stage=out.stage;
    if(out.speedLimit!==undefined)resp.speedLimit=out.speedLimit;
    if(out.convoy!==undefined)resp.convoy=out.convoy;
    return json(res,200,resp);
  }
  /* Unknown /api/* routes are JSON 404, matching the Lambda: GET
     /api/unknown, /api/rooms and /api/rooms/abc previously fell through
     to static-file handling and returned a plain-text 404 with no
     JSON body or no-store header. */
  if(url.pathname.startsWith('/api/')) return json(res,404,{error:'not found'});
  /* Static files are read-only: only GET/HEAD, like the API routes above.
     POST/DELETE to /game.js previously returned 200 with the full body. */
  if(req.method!=='GET'&&req.method!=='HEAD') return json(res,404,{error:'not found'});
  let file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const full=path.join(__dirname,'..','public',file);
  if(!full.startsWith(path.join(__dirname,'..','public')+path.sep)||!fs.existsSync(full)||!fs.statSync(full).isFile()){res.writeHead(404);return res.end('not found');}
  /* no-cache: a redeployed game.js/styles.css must not be masked by a
     heuristically cached old build (the "still old version" trap). */
  res.writeHead(200,Object.assign({'Content-Type':MIME[path.extname(full)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':fs.statSync(full).size},SEC_HEADERS));
  if(req.method==='HEAD') return res.end();
  fs.createReadStream(full).pipe(res);
}
const server=http.createServer((req,res)=>{
  handle(req,res).catch((e)=>{if(process.env.DEBUG_ERR)console.error(e);json(res,500,{error:'internal error'});});});
if(require.main===module){
  const p=Number(process.env.PORT||8080);
  if(!Number.isInteger(p)||p<1||p>65535){console.error('PORT must be a number 1-65535');process.exit(1);}
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'
    ?'Port '+p+' is already in use — DhundhSafe may already be running at http://localhost:'+p
    :'Server error: '+e.message);process.exit(1);});
  server.listen(p,()=>console.log('DhundhSafe http://localhost:'+p));
}
module.exports={server,rooms,reports,alerts};
