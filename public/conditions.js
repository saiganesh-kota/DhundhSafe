'use strict';
/* DhundhSafe drill conditions — the link between the LIVE fog app and the DRILL.
   Pure functions, shared by the browser (window.DhundhConditions: game.js,
   app.js) and Node (src/core.js, tests). No DOM, no network.

   1. kmToLeg      : highway KM  -> which leg of the 8-point drill route
   2. drillConditions : sensors + driver reports -> per-leg status + blocking
                     issues (verified hazards) + pending (unverified) reports
   3. rerouteAround   : move the route off the hazards (warden "Reroute")

   Route = 8 points: 0 start, 1..7 task zones. Leg i runs ROUTE[i]->ROUTE[i+1].
   Legs 1..5 cover highway KM 0..100 (leg 0 = on-ramp, leg 6 = approach to
   the safe stay), so KM 42 -> leg 3, KM 67 -> leg 4, KM 91 -> leg 5. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.DhundhConditions=factory();
})(typeof self!=='undefined'?self:this,function(){

var CLEAR=7;                 /* route must pass >7 units from a hazard to avoid it */
var MAX_ISSUES=4;
var DEFAULT_SENSORS=[
  {id:'km-18',name:'KM 18 · Toll plaza',visibility:120,trend:'falling'},
  {id:'km-42',name:'KM 42 · River bridge',visibility:20,trend:'dense'},
  {id:'km-67',name:'KM 67 · Dhaba exit',visibility:55,trend:'stable'},
  {id:'km-91',name:'KM 91 · City entry',visibility:240,trend:'clearing'}];
var CROSS=[-48,-32,-16,0,16,32,48];
var GRID={xs:CROSS,zs:[-12,0,12]};
var HAZARD_LABEL={'dense-fog':'Dense fog','stopped-vehicle':'Stopped vehicle','pileup':'Pileup',
  'black-ice':'Black ice','low-visibility':'Low visibility','other':'Hazard'};

function riskFor(v){
  v=Number(v);
  if(v<30)return{level:'critical',label:'CRITICAL — do not enter',speed:0,gap:'Park off-road',color:'red'};
  if(v<75)return{level:'high',label:'HIGH — convoy only',speed:25,gap:'8 seconds',color:'orange'};
  if(v<150)return{level:'medium',label:'MEDIUM — slow down',speed:40,gap:'6 seconds',color:'amber'};
  if(v<300)return{level:'low',label:'LOW — stay alert',speed:60,gap:'4 seconds',color:'mint'};
  return{level:'clear',label:'CLEAR',speed:80,gap:'3 seconds',color:'green'};
}

/* ---- KM -> route position ---- */
function kmToPos(km){
  km=Number(km);if(!isFinite(km)||km<0)km=0;
  if(km<=100)return 1+km/100*5;                       /* legs 1..5 */
  return 6+Math.min(1,(km-100)/50)*0.99;              /* leg 6 */
}
function kmToLeg(km){
  var pos=kmToPos(km),leg=Math.min(6,Math.floor(pos));
  return{leg:leg,t:Math.max(0.3,Math.min(0.7,pos-leg)),pos:pos};
}
function legKmLabel(leg){
  if(leg===0)return'on-ramp';
  if(leg===6)return'safe-stay approach';
  return'KM '+((leg-1)*20)+'–'+(leg*20);
}
function pointOnLeg(points,leg,t){
  var a=points[leg],b=points[leg+1];
  return[Math.round((a[0]+(b[0]-a[0])*t)*10)/10,Math.round((a[1]+(b[1]-a[1])*t)*10)/10];
}
function sensorKm(s){var m=/KM\s*(\d+)/.exec(s&&s.name||'');return m?Number(m[1]):null;}

/* ---- severity: what makes a reading block the route ---- */
function severity(vis,hazard){
  vis=Number(vis);
  var physical=hazard==='pileup'||hazard==='stopped-vehicle';
  if(vis<30)return'blocked';
  if(physical&&vis<150)return'blocked';
  if(vis<150||hazard==='black-ice')return'caution';
  return'clear';
}
var RANK={nodata:0,clear:1,caution:2,blocked:3};

/* reports: annotated public shape (id,km,visibility,hazard,note,at,status,verifiedBy).
   Only status 'verified' counts toward risk; 'unverified' becomes `pending`
   (the warden decides); 'rejected' is ignored. User reports older than 1 h
   expire; sensor-network seed data never does. */
function drillConditions(reports,sensors,basePoints,now){
  now=now||Date.now();
  sensors=(sensors&&sensors.length)?sensors:DEFAULT_SENSORS;
  var legs=[];
  for(var i=0;i<7;i++)legs.push({leg:i,label:legKmLabel(i),visibility:null,status:'nodata',
    hazard:null,pending:0,readings:0,risk:null});
  var cand=[],pending=[];
  function addReading(r,src){
    var L=kmToLeg(r.km),g=legs[L.leg],sev=severity(r.visibility,r.hazard);
    /* A fog sensor on its own only slows traffic (caution). A route detour is
       forced only by a VERIFIED driver report (stopped vehicle, pileup, dense
       fog): the warden accepts it, or rejects it and no reroute is needed. */
    if(src==='sensor'&&sev==='blocked')sev='caution';
    g.readings++;
    if(g.visibility===null||r.visibility<g.visibility){g.visibility=r.visibility;g.risk=riskFor(r.visibility);}
    if(RANK[sev]>RANK[g.status]){g.status=sev;g.hazard=r.hazard;}
    if(sev==='blocked')cand.push({leg:L.leg,t:L.t,km:Number(r.km),visibility:Number(r.visibility),
      hazard:r.hazard,src:src,reportId:r.id||null,by:r.verifiedBy||null});
  }
  sensors.forEach(function(s){
    var km=sensorKm(s);if(km===null)return;
    addReading({km:km,visibility:s.visibility,hazard:s.visibility<75?'dense-fog':'low-visibility',
      id:null,verifiedBy:'fog sensor'},'sensor');
  });
  (reports||[]).forEach(function(r){
    if(!r||typeof r.km!=='number'||typeof r.visibility!=='number')return;
    if(r.status==='rejected')return;
    var seed=r.verifiedBy==='sensor network';
    if(!seed&&now-r.at>3600000)return;
    if(r.status==='verified'){addReading(r,'report');return;}
    var L=kmToLeg(r.km);legs[L.leg].pending++;
    if(severity(r.visibility,r.hazard)==='blocked')
      pending.push({reportId:r.id||null,leg:L.leg,t:L.t,km:Number(r.km),visibility:Number(r.visibility),
        hazard:r.hazard,note:r.note||'',
        pos:basePoints?pointOnLeg(basePoints,L.leg,L.t):null});
  });
  /* one issue per leg: lowest visibility wins; keep every source */
  var byLeg={};
  cand.forEach(function(c){
    var cur=byLeg[c.leg];
    if(!cur||c.visibility<cur.visibility||(c.visibility===cur.visibility&&c.src==='report'))byLeg[c.leg]=c;
    byLeg[c.leg].srcs=(cur&&cur.srcs||[]).concat(c.src);
  });
  var issues=Object.keys(byLeg).map(function(k){
    var c=byLeg[k],srcs=c.srcs.filter(function(v,i,a){return a.indexOf(v)===i;});
    return{id:'L'+c.leg,leg:c.leg,t:c.t,km:c.km,visibility:c.visibility,hazard:c.hazard,
      label:HAZARD_LABEL[c.hazard]||'Hazard',reportId:c.reportId,
      verifiedBy:(c.by&&c.by!=='fog sensor'?c.by:(srcs.indexOf('sensor')>=0?'fog sensor':'report')),
      sources:srcs,pos:basePoints?pointOnLeg(basePoints,c.leg,c.t):null};
  }).sort(function(a,b){return a.visibility-b.visibility;}).slice(0,MAX_ISSUES);
  return{legs:legs,issues:issues,pending:pending};
}

/* ---- geometry ---- */
function distPointSeg(p,a,b){
  var dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;
  var t=l2?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2)):0;
  return Math.hypot(p[0]-(a[0]+dx*t),p[1]-(a[1]+dz*t));
}
function distToRoute(points,p){
  var d=Infinity;
  for(var i=0;i<points.length-1;i++)d=Math.min(d,distPointSeg(p,points[i],points[i+1]));
  return d;
}
function routeLength(points){
  var s=0;for(var i=1;i<points.length;i++)s+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  return s;
}
function segCross(a,b,c,d){
  function o(p,q,r){return(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);}
  var o1=o(a,b,c),o2=o(a,b,d),o3=o(c,d,a),o4=o(c,d,b);
  return o1*o2<0&&o3*o4<0;
}
function validRoute(p){
  if(!p||p.length!==8)return false;
  var i,j;
  for(i=0;i<8;i++){
    if(!isFinite(p[i][0])||!isFinite(p[i][1]))return false;
    if(p[i][0]<-62||p[i][0]>56||p[i][1]<-15||p[i][1]>15)return false;
  }
  for(i=1;i<8;i++)if(Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1])<7.5)return false;
  for(i=1;i<7;i++){                      /* no near-U-turns */
    var ux=p[i][0]-p[i-1][0],uz=p[i][1]-p[i-1][1],vx=p[i+1][0]-p[i][0],vz=p[i+1][1]-p[i][1];
    var cos=(ux*vx+uz*vz)/(Math.hypot(ux,uz)*Math.hypot(vx,vz));
    if(cos<-0.342)return false;          /* > 110 degrees */
  }
  for(i=0;i<7;i++)for(j=i+2;j<7;j++)if(segCross(p[i],p[i+1],p[j],p[j+1]))return false;
  return true;
}
function clone(p){return p.map(function(q){return[q[0],q[1]];});}
function round1(v){return Math.round(v*10)/10;}

/* candidate re-shapes for a blocked leg: move its movable end nodes (never
   start/finish) sideways. Grid mode snaps to real cross-roads / lanes. */
function candidatesFor(pts,leg,grid){
  var out=[],a=pts[leg],b=pts[leg+1],mv=[leg,leg+1].filter(function(k){return k>=1&&k<=6;});
  if(!mv.length)return out;
  function shifted(fn){var c=clone(pts);mv.forEach(function(k){fn(c[k]);});return c;}
  var dx=b[0]-a[0],dz=b[1]-a[1];
  if(grid&&Math.abs(dx)<0.5){
    grid.xs.forEach(function(x){if(Math.abs(x-a[0])>0.5)out.push(shifted(function(q){q[0]=x;}));});
  }else if(grid&&Math.abs(dz)<0.5){
    grid.zs.forEach(function(z){if(Math.abs(z-a[1])>0.5)out.push(shifted(function(q){q[1]=z;}));});
  }else{
    var l=Math.hypot(dx,dz)||1,nx=-dz/l,nz=dx/l;
    [10,16,22].forEach(function(D){[1,-1].forEach(function(s){
      out.push(shifted(function(q){q[0]=round1(q[0]+nx*D*s);q[1]=round1(q[1]+nz*D*s);}));});});
  }
  return out;
}
/* issues: [{id,leg,pos:[x,z]}]. Searches combinations of per-hazard detours and
   returns the one that avoids the most hazards, then adds the least distance. */
function rerouteAround(points,issues,opts){
  var res=rerouteSearch(points,issues,opts&&opts.grid||null);
  /* grid snapping failed for some hazard: retry with free sideways offsets */
  if(opts&&opts.grid&&res.failed.length){
    var free=rerouteSearch(points,issues,null);
    if(free.failed.length<res.failed.length)res=free;
  }
  return res;
}
function rerouteSearch(points,issues,grid){
  var hz=(issues||[]).filter(function(h){return h&&h.pos;}).slice(0,MAX_ISSUES);
  var best={score:-Infinity,pts:clone(points)};
  function score(pts){
    var av=0;hz.forEach(function(h){if(distToRoute(pts,h.pos)>CLEAR)av++;});
    return av*1e6-routeLength(pts);
  }
  function dfs(k,pts){
    if(k===hz.length){var s=score(pts);if(s>best.score)best={score:s,pts:pts};return;}
    dfs(k+1,pts);                                  /* leave this one */
    if(distToRoute(pts,hz[k].pos)>CLEAR)return;    /* already avoided */
    candidatesFor(pts,hz[k].leg,grid).forEach(function(c){if(validRoute(c))dfs(k+1,c);});
  }
  dfs(0,clone(points));
  var avoided=[],failed=[];
  hz.forEach(function(h){(distToRoute(best.pts,h.pos)>CLEAR?avoided:failed).push(h.id);});
  var changed=best.pts.some(function(p,i){return p[0]!==points[i][0]||p[1]!==points[i][1];});
  return{points:best.pts.map(function(p){return[round1(p[0]),round1(p[1])];}),
    avoided:avoided,failed:failed,changed:changed,
    addedLength:Math.round(routeLength(best.pts)-routeLength(points))};
}
function issueAvoided(points,issue){return !!issue.pos&&distToRoute(points,issue.pos)>CLEAR;}

return{CLEAR:CLEAR,GRID:GRID,CROSS:CROSS,DEFAULT_SENSORS:DEFAULT_SENSORS,HAZARD_LABEL:HAZARD_LABEL,
  riskFor:riskFor,kmToPos:kmToPos,kmToLeg:kmToLeg,legKmLabel:legKmLabel,pointOnLeg:pointOnLeg,
  severity:severity,drillConditions:drillConditions,distToRoute:distToRoute,routeLength:routeLength,
  validRoute:validRoute,rerouteAround:rerouteAround,issueAvoided:issueAvoided};
});
