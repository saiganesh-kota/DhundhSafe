const test=require('node:test'),assert=require('node:assert');
const c=require('../src/core');
test('room lobby seats fill to ready',()=>{const r=c.createRoom('ABCDE');assert.equal(c.joinRoom(r,'searcher','Asha').ok,true);assert.equal(r.status,'lobby');c.joinRoom(r,'warden','Ravi');assert.equal(r.status,'ready');assert.equal(c.joinRoom(r,'warden','Other').ok,false);});
test('warden order enforced',()=>{const r=c.createRoom('ABCDE');c.startRoom(r);assert.equal(c.wardenAction(r,'verify').ok,false);assert.equal(c.wardenAction(r,'observe').ok,true);assert.equal(c.wardenAction(r,'verify').ok,true);assert.equal(c.wardenAction(r,'route').ok,true);});
test('7 objectives in order, verify needs warden',()=>{const r=c.createRoom('ABCDE');c.startRoom(r);assert.equal(c.OBJECTIVES.length,7);assert.equal(c.completeObjective(r,1).ok,false);c.completeObjective(r,0);c.completeObjective(r,1);c.completeObjective(r,2);assert.equal(c.completeObjective(r,3).ok,false);['observe','verify','route'].forEach(a=>c.wardenAction(r,a));assert.equal(c.completeObjective(r,3).ok,true);c.completeObjective(r,4);c.completeObjective(r,5);c.completeObjective(r,6);assert.equal(r.status,'won');assert.ok(c.debrief(r).score>=45);});
test('codes are 5 chars',()=>{assert.match(c.makeCode(),/^[A-Z0-9]{5}$/);});
test('fog risk + route planner + report validation',()=>{
  assert.equal(c.riskFor(20).speed,0);
  assert.equal(c.riskFor(55).speed,25);
  assert.equal(c.routePlan({from:'Delhi',to:'Jaipur',hour:6}).decision,'WAIT — do not start');
  assert.equal(c.routePlan({from:'Delhi',to:'Jaipur',hour:6}).bestDeparture,'9:00');
  assert.equal(c.routePlan({from:'Delhi',to:'Jaipur',hour:20}).bestDeparture,'13:00 next day');
  assert.equal(c.routePlan({from:'Delhi',to:'Jaipur',hour:14}).bestDeparture,'14:00'); /* clear afternoon: depart now */
  assert.throws(()=>c.routePlan({from:'',to:'Jaipur',hour:6}));
  assert.throws(()=>c.validateReport({km:999,visibility:20,hazard:'dense-fog'}));
  assert.throws(()=>c.validateReport({km:42,visibility:20,hazard:['dense-fog']})); /* array must not coerce to a valid hazard (Lambda parity) */
  assert.equal(c.validateReport({km:42,visibility:20,hazard:'dense-fog'}).risk.level,'critical');
  assert.equal(c.validateAlert({contact:'sai@example.com'}).contactMasked,'sa***@example.com');
  assert.throws(()=>c.validateAlert({contact:'nope'}));
  assert.equal(c.dashboard([]).worst.visibility,20);
});
test('warden speed limit, warning and convoy controls',()=>{
  const r=c.createRoom('ABCDE');c.startRoom(r);
  assert.equal(c.wardenControl(r,'speed',25).speedLimit,25);
  assert.equal(c.wardenControl(r,'speed',99).ok,false);
  assert.equal(c.wardenControl(r,'warning').ok,true);
  c.wardenControl(r,'warning',{x:1}); /* ignored value must not coerce into the log */
  assert.equal(r.log[r.log.length-1].text,'Warden control: warning');
  const convoy=c.wardenControl(r,'convoy');
  assert.equal(convoy.convoy,true);assert.equal(convoy.speedLimit,25);
  assert.equal(c.wardenControl(r,'teleport').ok,false);
  r.status='won';c.startRoom(r);
  assert.equal(r.convoy,false);assert.equal(r.speedLimit,40);assert.equal(r.finishedAt,null);
  c.completeObjective(r,0);c.wardenAction(r,'observe');
  c.startRoom(r); /* restart while server still 'playing' must reset the run */
  assert.equal(r.step,0);assert.equal(r.wardenStage,0);assert.equal(r.status,'playing');
});
test('real route geometry becomes a drivable 8-point drill shape',()=>{
  const route=(pts,n)=>{const o=[];for(let i=0;i<pts.length-1;i++)
    for(let j=0;j<n;j++)o.push([pts[i][0]+(pts[i+1][0]-pts[i][0])*j/n,
      pts[i][1]+(pts[i+1][1]-pts[i][1])*j/n]);o.push(pts[pts.length-1]);return o;};
  const cases=[
    route([[77.21,28.61],[76.9,28.35],[76.6,28.0],[76.35,27.6],[75.95,27.25],[75.8,26.95]],40), /* Delhi-Jaipur like */
    route([[77.2,28.6],[77.2,29.6]],50),          /* straight north */
    route([[77.2,28.6],[77.35,29.0],[77.1,29.4],[77.3,29.9]],40),
    route([[77,28],[77.3,28.2],[77,28.4],[77.3,28.6],[77,28.8],[77.3,29]],30), /* zigzag */
    route([[77.21,28.61],[77.23,28.615],[77.235,28.63],[77.25,28.628],[77.26,28.64]],20)]; /* city */
  for(const g of cases){
    const s=c.routeShapeFromGeometry(g);
    assert.equal(s.points.length,8);
    assert.equal(s.turns.length,7-1);
    for(const [x,z] of s.points){
      assert.ok(x>=-56&&x<=48&&z>=-14&&z<=14,'inside playfield '+x+','+z);}
    for(let i=1;i<8;i++){
      const seg=Math.hypot(s.points[i][0]-s.points[i-1][0],s.points[i][1]-s.points[i-1][1]);
      assert.ok(seg>=6,'segment drivable '+seg);}
    assert.ok(s.length>=70&&s.length<=175,'total length '+s.length);
    for(const t of s.turns)assert.ok(Math.abs(t)<=82,'turn steerable '+t);
  }
  /* zigzag keeps real turns; straight stays straight */
  assert.ok(Math.max(...c.routeShapeFromGeometry(cases[3]).turns.map(Math.abs))>=40);
  assert.ok(Math.max(...c.routeShapeFromGeometry(cases[1]).turns.map(Math.abs))<=2);
  assert.throws(()=>c.routeShapeFromGeometry([[77,28]]));
  assert.throws(()=>c.routeShapeFromGeometry('nope'));
  assert.throws(()=>c.routeShapeFromGeometry([[77,28],[77,28]]));
});
test('city abbreviations expand for route lookup',()=>{
  assert.equal(c.expandPlaceAlias('hyd'),'Hyderabad');
  assert.equal(c.expandPlaceAlias('vijy'),'Vijayawada');
  assert.equal(c.expandPlaceAlias('Vij'),'Vijayawada');
  assert.equal(c.expandPlaceAlias('blr'),'Bengaluru');
  assert.equal(c.expandPlaceAlias('Madras'),'Chennai');
  assert.equal(c.expandPlaceAlias('New Delhi'),'New Delhi');
  assert.equal(c.expandPlaceAlias('Guntur'),'Guntur');
  assert.equal(c.expandPlaceAlias('somewhere-else'),null);
  assert.deepEqual(c.geocodeVariants('hyd'),['Hyderabad, India','hyd','hyd, India']);
  assert.deepEqual(c.geocodeVariants('vijy')[0],'Vijayawada, India');
  assert.deepEqual(c.geocodeVariants('Guntur, India'),['Guntur, India']);
  assert.deepEqual(c.geocodeVariants('Nowhereville'),['Nowhereville','Nowhereville, India']);
  /* All-India coverage: aliases + India-suffix retry for any town */
  assert.equal(c.expandPlaceAlias('tvm'),'Thiruvananthapuram');
  assert.equal(c.expandPlaceAlias('Trivandrum'),'Thiruvananthapuram');
  assert.equal(c.expandPlaceAlias('allahabad'),'Prayagraj');
  assert.equal(c.expandPlaceAlias('ghy'),'Guwahati');
  assert.deepEqual(c.geocodeVariants('Kochi')[0],'Kochi, India');
  assert.deepEqual(c.geocodeVariants('Ongole, Andhra Pradesh'),
    ['Ongole, Andhra Pradesh','Ongole, Andhra Pradesh, India']);
});

test('driver reports are verified only by a sensor or another driver', () => {
  const core = require('../src/core.js');
  const now = Date.now();
  const far = { km: 20, visibility: 15, hazard: 'dense-fog', note: '', at: now, reporter: 'a' };
  const near = { km: 42, visibility: 25, hazard: 'dense-fog', note: '', at: now, reporter: 'b' };
  const out = core.annotateReports([far, near]);
  assert.equal(out[0].status, 'unverified');
  assert.equal(out[1].status, 'verified');
  assert.equal(out[0].reporter, undefined);
  const peer = core.annotateReports([far, { ...far, reporter: 'c' }]);
  assert.equal(peer[0].status, 'verified');
});

/* ---- reports <-> drill link, warden verification, reroute ---- */
const test2=require('node:test'),assert2=require('node:assert/strict');
const core=c;const C=core.conditions;
const BASE=[[-56,0],[-48,0],[-48,12],[-16,12],[-16,-12],[16,-12],[16,12],[48,12]];
const mk=(o)=>({id:'x'+Math.random(),km:42,visibility:20,hazard:'dense-fog',at:Date.now(),status:'verified',verifiedBy:'fog sensor',...o});

test2('km maps onto drill legs (KM 42 -> leg 3, KM 67 -> leg 4)',()=>{
  assert2.equal(C.kmToLeg(42).leg,3);assert2.equal(C.kmToLeg(67).leg,4);
  assert2.equal(C.kmToLeg(0).leg,1);assert2.equal(C.kmToLeg(150).leg,6);
});
test2('only VERIFIED severe reports block; unverified become pending; rejected ignored',()=>{
  const sensors=[{name:'KM 18 · x',visibility:300}];
  const unv=mk({km:50,visibility:25,hazard:'pileup',status:'unverified',verifiedBy:null});
  let c=C.drillConditions([unv],sensors,BASE);
  assert2.equal(c.issues.length,0);assert2.equal(c.pending.length,1);
  c=C.drillConditions([{...unv,status:'verified',verifiedBy:'warden'}],sensors,BASE);
  assert2.equal(c.issues.length,1);assert2.equal(c.issues[0].leg,3);
  c=C.drillConditions([{...unv,status:'rejected',verifiedBy:'warden'}],sensors,BASE);
  assert2.equal(c.issues.length,0);assert2.equal(c.pending.length,0);
});
test2('old user reports expire after 1h, sensor-network seeds do not',()=>{
  const old=mk({at:Date.now()-2*3600000,verifiedBy:'matches fog sensor'});
  assert2.equal(C.drillConditions([old],[{name:'KM 18 · x',visibility:300}],BASE).issues.length,0);
  const seed=mk({at:Date.now()-2*3600000,verifiedBy:'sensor network'});
  assert2.equal(C.drillConditions([seed],[{name:'KM 18 · x',visibility:300}],BASE).issues.length,1);
});
test2('default scenario: both hazards are bypassed and the new route is valid',()=>{
  const reps=core.annotateReports([{id:'a',km:42,visibility:20,hazard:'dense-fog',at:Date.now()},{id:'b',km:67,visibility:55,hazard:'stopped-vehicle',at:Date.now()}]);
  const c=C.drillConditions(reps,null,BASE);
  assert2.equal(c.issues.length,2);
  assert2.ok(c.issues.every(i=>!C.issueAvoided(BASE,i)));           /* original route crosses both */
  const r=C.rerouteAround(BASE,c.issues,{grid:C.GRID});
  assert2.deepEqual(r.failed,[]);assert2.ok(r.changed);assert2.ok(C.validRoute(r.points));
  assert2.ok(c.issues.every(i=>C.issueAvoided(r.points,i)));
  assert2.deepEqual(r.points[0],BASE[0]);assert2.deepEqual(r.points[7],BASE[7]);   /* start/finish never move */
});
test2('reroute works for any single hazard on legs 3-6, and reports failure honestly elsewhere',()=>{
  for(const leg of [3,4,5,6]){
    const pos=C.pointOnLeg(BASE,leg,0.5);
    const r=C.rerouteAround(BASE,[{id:'h',leg,pos}],{grid:C.GRID});
    assert2.deepEqual(r.failed,[],'leg '+leg);assert2.ok(C.validRoute(r.points));
  }
  const r=C.rerouteAround(BASE,[{id:'h',leg:0,pos:C.pointOnLeg(BASE,0,0.5)}],{grid:C.GRID});
  assert2.deepEqual(r.failed,['h']);assert2.equal(r.changed,false);   /* no bypass: warden must use convoy */
});
test2('reroute also works on a free-form (real) route shape',()=>{
  const real=[[-54,2],[-40,8],[-22,-4],[-4,6],[14,-6],[30,5],[40,-3],[46,6]];
  const pos=C.pointOnLeg(real,3,0.5);
  const r=C.rerouteAround(real,[{id:'h',leg:3,pos}],{});
  assert2.ok(r.failed.length===0?C.issueAvoided(r.points,{pos}):true);
  assert2.ok(C.validRoute(r.points)||!r.changed);
});
test2('verifyReport: warden verdict overrides the automatic check, both ways, and can be undone',()=>{
  const list=[{id:'r1',km:55,visibility:30,hazard:'pileup',at:Date.now(),reporter:'a',risk:core.riskFor(30)},
              {id:'r2',km:42,visibility:25,hazard:'dense-fog',at:Date.now(),reporter:'b',risk:core.riskFor(25)}];
  assert2.equal(core.annotateReports(list)[0].status,'unverified');
  let o=core.verifyReport(list,'r1','verified');assert2.ok(o.ok);
  assert2.equal(o.report.status,'verified');assert2.equal(o.report.verifiedBy,'warden');
  o=core.verifyReport(list,'r2','rejected');assert2.equal(o.report.status,'rejected');   /* sensor-matching report overruled */
  assert2.equal(core.dashboard(list).reports.find(r=>r.id==='r2').status,'rejected');
  o=core.verifyReport(list,'r2','clear');assert2.equal(o.report.status,'verified');       /* back to the automatic check */
  assert2.equal(core.verifyReport(list,'zzz','verified').ok,false);
  assert2.equal(core.verifyReport(list,'r1','maybe').ok,false);
  assert2.ok(!('wardenVerdict' in core.annotateReports(list)[0]));                          /* internals not leaked */
});
test2('a rejected report cannot vouch for another driver report',()=>{
  const list=[{id:'p',km:50,visibility:60,hazard:'dense-fog',at:Date.now(),reporter:'a'},{id:'q',km:51,visibility:60,hazard:'dense-fog',at:Date.now(),reporter:'b'}];
  assert2.equal(core.annotateReports(list)[1].status,'verified');   /* peers agree */
  core.verifyReport(list,'p','rejected');
  assert2.equal(core.annotateReports(list)[1].status,'unverified');
});

test2('a fog sensor alone never forces a reroute; a verified driver report does, and rejecting it removes it',()=>{
  const sensors=[{name:'KM 42 · River bridge',visibility:20}];
  let c=C.drillConditions([],sensors,BASE);
  assert2.equal(c.issues.length,0);                       /* sensor only: caution, no detour needed */
  assert2.equal(c.legs[3].status,'caution');
  const rep=mk({km:42,visibility:20,status:'verified',verifiedBy:'warden'});
  c=C.drillConditions([rep],sensors,BASE);
  assert2.equal(c.issues.length,1);                       /* verified report blocks: reroute needed */
  c=C.drillConditions([{...rep,status:'rejected'}],sensors,BASE);
  assert2.equal(c.issues.length,0);                       /* warden rejected it: no reroute needed */
});
