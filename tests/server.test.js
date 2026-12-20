const test=require('node:test'),assert=require('node:assert');
const {server}=require('../src/server');
test('api room flow',async()=>{
  await new Promise(r=>server.listen(0,r)); const base='http://127.0.0.1:'+server.address().port;
  const h=await (await fetch(base+'/api/health')).json(); assert.equal(h.ok,true);
  const created=await (await fetch(base+'/api/rooms',{method:'POST'})).json();
  const code=created.room.code; assert.match(code,/^[A-Z0-9]{5}$/);
  const post=(p,b)=>fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b||{})}).then(r=>r.json());
  await post(`/api/rooms/${code}/join`,{role:'searcher',name:'Asha'});
  await post(`/api/rooms/${code}/join`,{role:'warden',name:'Ravi'});
  await post(`/api/rooms/${code}/start`);
  await post(`/api/rooms/${code}/complete`,{step:0});
  const room=await (await fetch(base+`/api/rooms/${code}`)).json();
  assert.equal(room.room.step,1);
  const dash=await (await fetch(base+'/api/dashboard')).json();
  assert.equal(dash.worst.visibility,20);
  const rep=await fetch(base+'/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({km:42,visibility:18,hazard:'pileup',note:'test'})});
  assert.equal(rep.status,201);
  const bad=await fetch(base+'/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({km:999,visibility:18,hazard:'pileup'})});
  assert.equal(bad.status,400);
  const plan=await post('/api/route',{from:'Delhi',to:'Jaipur',hour:6});
  assert.equal(plan.plan.decision,'WAIT — do not start');
  const alert=await post('/api/alerts',{contact:'sai@example.com',route:'NH-48'});
  assert.equal(alert.alert.contactMasked,'sa***@example.com');
  server.close();
});
test('every route, bad input and double clicks',async()=>{
  const {server:s2}=require('../src/server');
  if(!s2.listening)await new Promise(r=>s2.listen(0,r));
  const base='http://127.0.0.1:'+s2.address().port;
  const post=(p,b)=>fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:typeof b==='string'?b:JSON.stringify(b||{})});
  assert.equal((await fetch(base+'/api/objectives')).status,200);
  assert.equal((await fetch(base+'/api/reports')).status,200);
  assert.equal((await fetch(base+'/api/rooms/ZZZZZ')).status,404);
  assert.equal((await post('/api/route',{from:'',to:'Jaipur',hour:6})).status,400);
  assert.equal((await post('/api/route',{from:'Delhi',to:'Jaipur',hour:99})).status,400);
  assert.equal((await post('/api/alerts',{contact:'nope'})).status,400);
  assert.equal((await post('/api/reports','{bad json')).status,400);
  assert.equal((await fetch(base+'/../src/core.js')).status,404);
  const created=await (await post('/api/rooms',{code:'TEST1'})).json();
  assert.equal(created.room.code,'TEST1');
  const again=await (await post('/api/rooms',{code:'TEST1'})).json();
  assert.equal(again.room.code,'TEST1');
  await post('/api/rooms/TEST1/join',{role:'searcher',name:'Asha'});
  assert.equal((await post('/api/rooms/TEST1/join',{role:'searcher',name:'Other'})).status,409); /* seat taken: Lambda parity */
  await post('/api/rooms/TEST1/join',{role:'warden',name:'Ravi'});
  await post('/api/rooms/TEST1/start'); await post('/api/rooms/TEST1/start');
  assert.equal((await post('/api/rooms/TEST1/complete',{step:0})).status,200);
  assert.equal((await post('/api/rooms/TEST1/complete',{step:0})).status,409); /* double complete: Lambda parity */
  assert.equal((await post('/api/rooms/TEST1/warden',{action:'verify'})).status,409); /* out of order: Lambda parity */
  assert.equal((await post('/api/rooms/TEST1/warden',{action:'observe'})).status,200);
  assert.equal((await post('/api/rooms/TEST1/warden',{action:'observe'})).status,409); /* already done: Lambda parity */
  s2.close();
});

test('warden can verify / reject / undo a driver report over the API',async()=>{
  await new Promise(r=>server.listen(0,r));
  const base='http://localhost:'+server.address().port;
  const post=(p,b)=>fetch(base+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
  const made=await (await post('/api/reports',{km:52,visibility:25,hazard:'pileup',note:'t'})).json();
  const id=made.report.id;assert.ok(id);assert.equal(made.report.status,'unverified');
  let r=await post('/api/reports/'+id+'/verify',{verdict:'verified'});assert.equal(r.status,200);
  let j=await r.json();assert.equal(j.report.status,'verified');assert.equal(j.report.verifiedBy,'warden');
  assert.ok(j.dashboard.reports.some(x=>x.id===id&&x.status==='verified'));
  j=await (await post('/api/reports/'+id+'/verify',{verdict:'rejected'})).json();assert.equal(j.report.status,'rejected');
  j=await (await post('/api/reports/'+id+'/verify',{verdict:'clear'})).json();assert.equal(j.report.status,'unverified');
  assert.equal((await post('/api/reports/'+id+'/verify',{verdict:'nope'})).status,400);
  assert.equal((await post('/api/reports/doesnotexist/verify',{verdict:'verified'})).status,404);
  assert.equal((await post('/api/rooms',{})).status,201);
  server.close();
});
