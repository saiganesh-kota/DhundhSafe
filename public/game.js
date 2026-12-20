'use strict';
/* DhundhSafe 3D: driver inside winter fog, warden traffic control top-down. */
(function(){
var mount=document.getElementById('game3d');
var statusEl=document.getElementById('status'),timerEl=document.getElementById('timer'),hudEl=document.getElementById('hud');
/* CDN or WebGL failure must not leave dead buttons with no explanation:
   say what happened and that the live fog app below still works. */
if(!mount||typeof THREE==='undefined'){
  if(statusEl)statusEl.textContent='⚠ 3D drill could not load (Three.js CDN unreachable). Check connection and refresh — the live fog app below still works.';
  return;}
var scene=new THREE.Scene();scene.background=new THREE.Color(0x102f3d);
scene.fog=new THREE.Fog(0x9fc3cf,14,46);
var camera=new THREE.PerspectiveCamera(46,16/9,0.1,420);
var renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true});}
catch(e){
  if(statusEl)statusEl.textContent='⚠ WebGL is unavailable in this browser, so the 3D drill cannot start. Try Chrome/Edge/Safari with hardware acceleration — the live fog app below still works.';
  return;}
var TOUCH_QUERY=window.matchMedia?
  window.matchMedia('(pointer:coarse)'):null;
var IS_TOUCH=!!(TOUCH_QUERY&&TOUCH_QUERY.matches);
/* The CSS (pointer:coarse) HUD rules live-update when the primary
   pointer changes (mouse/trackpad connected to a tablet, or removed),
   but this JS snapshot did not: auto-fullscreen, the gesture hint,
   the tall portrait stage and the pixel-ratio cap kept the load-time
   answer and disagreed with the touch controls actually on screen
   until reload. Track the query and resize so both halves agree.
   (Shadows/particle counts are load-time GPU choices and stay.) */
if(TOUCH_QUERY){
  var onTouchChange=function(e){IS_TOUCH=!!e.matches;
    if(typeof resize==='function')resize();};
  if(TOUCH_QUERY.addEventListener)
    TOUCH_QUERY.addEventListener('change',onTouchChange);
  else if(TOUCH_QUERY.addListener)
    TOUCH_QUERY.addListener(onTouchChange);}
/* Reduced motion was CSS-only (ticker/prompt): the 3D idle orbit, snow/fog
   drift, flashing patrol lights, pulsing rings and bump camera-shake kept
   moving for users who asked the OS for less movement. Gameplay motion the
   player drives (car, camera follow, signals, hazard blinkers) stays. */
var REDUCED_MOTION_QUERY=window.matchMedia?
  window.matchMedia('(prefers-reduced-motion: reduce)'):null;
var REDUCED_MOTION=!!(REDUCED_MOTION_QUERY&&REDUCED_MOTION_QUERY.matches);
/* The CSS reduced-motion rules live-update when the OS setting changes,
   but this JS snapshot did not: toggling the setting mid-session stopped
   the ticker yet left the 3D orbit/snow/flashing running (or vice versa)
   until reload. Track the query so both halves agree immediately. */
if(REDUCED_MOTION_QUERY){
  var onReducedMotionChange=function(e){REDUCED_MOTION=!!e.matches;};
  if(REDUCED_MOTION_QUERY.addEventListener)
    REDUCED_MOTION_QUERY.addEventListener('change',onReducedMotionChange);
  else if(REDUCED_MOTION_QUERY.addListener)
    REDUCED_MOTION_QUERY.addListener(onReducedMotionChange);}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,IS_TOUCH?1.25:1.5));
renderer.shadowMap.enabled=!IS_TOUCH;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputEncoding=THREE.sRGBEncoding;
mount.appendChild(renderer.domElement);
/* GPU reset / memory pressure (common on phones) loses the WebGL
   context: the canvas freezes but animate/gameTick keep running, so
   the 60s clock burned down on a dead screen with no explanation.
   Pause the drill (broadcast, so the partner pauses too) and say so;
   Three.js restores its buffers on contextrestored, then the player
   resumes from the pause overlay. */
renderer.domElement.addEventListener('webglcontextlost',function(e){
  e.preventDefault();
  if(statusEl)statusEl.textContent='⚠ 3D graphics interrupted (GPU reset) — drill paused. Waiting for the browser to restore it…';
  if(typeof game!=='undefined'&&game&&game.playing&&!game.paused)setPaused(true);
  else if(typeof game!=='undefined'&&game&&game.playing&&game.counting)setPaused(true);
});
renderer.domElement.addEventListener('webglcontextrestored',function(){
  if(statusEl)statusEl.textContent='✅ 3D graphics restored — resume the drill when ready.';
  if(typeof headsUp==='function')headsUp('✅ 3D restored — press Resume to continue.');});
scene.add(new THREE.AmbientLight(0xcfe8ef,0.85));
var sun=new THREE.DirectionalLight(0xffd9a0,1.05);sun.position.set(10,16,8);sun.castShadow=!IS_TOUCH;scene.add(sun);
/* Directional shadow camera defaults to a 10x10 box at the origin, so
   on this 132-wide route shadows only existed mid-map and every
   vehicle/tree/building outside it floated shadowless. Cover the
   whole route (laptop only; touch already disables shadows). */
if(!IS_TOUCH){sun.shadow.mapSize.set(2048,2048);
  sun.shadow.camera.left=-72;sun.shadow.camera.right=72;
  sun.shadow.camera.top=42;sun.shadow.camera.bottom=-42;
  sun.shadow.camera.near=1;sun.shadow.camera.far=80;
  sun.shadow.bias=-0.0005;}
var glow=new THREE.PointLight(0x7dd3fc,0.55,30);glow.position.set(0,6,0);scene.add(glow);
function mat(c){return new THREE.MeshLambertMaterial({color:c});}
function box(w,h,d,c,x,y,z,parent){var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(c));
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;(parent||scene).add(m);return m;}
function cyl(rt,rb,h,c,x,y,z,parent){var m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,18),mat(c));
  m.position.set(x,y,z);m.castShadow=true;(parent||scene).add(m);return m;}
function label(text,color){var c=document.createElement('canvas');c.width=512;c.height=112;
  var x=c.getContext('2d');x.fillStyle='rgba(10,24,38,0.9)';
  if(x.roundRect){x.beginPath();x.roundRect(30,14,452,84,22);x.fill();}else x.fillRect(30,14,452,84);
  x.fillStyle=color;x.font='bold 39px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText(text,256,58,430); /* maxWidth: long labels (DHABA SAFE STAY KM 67) clipped at canvas edge */
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthTest:false}));
  sp.scale.set(2.0,0.44,1);return sp;}
function car(color,truck){
  var g=new THREE.Group();g.userData.wheels=[];g.userData.blinkers=[];
  var paint=new THREE.MeshPhongMaterial({color:color,shininess:70,specular:0x8899aa});
  var glass=new THREE.MeshPhongMaterial({color:0x9fd8ef,shininess:120,specular:0xcfe8ff,transparent:true,opacity:0.26});
  function bx(w,h,d,m,x,y,z){var q=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
    q.position.set(x,y,z);q.castShadow=true;q.receiveShadow=true;g.add(q);return q;}
  if(truck){
    bx(2.05,2.25,4.7,mat(0xe8edf2),0,1.72,-0.7);
    bx(2.1,0.22,4.75,mat(0xf8fafc),0,2.95,-0.7);
    bx(1.92,1.45,1.55,paint,0,1.18,2.35);
    bx(1.7,0.62,0.08,glass,0,1.55,3.14);
    bx(1.95,0.28,0.18,mat(0x1f2937),0,0.42,3.16);
    for(var stripe=0;stripe<4;stripe++)bx(2.08,0.16,0.5,mat(stripe%2?0xf97316:0xf8fafc),0,0.72,-2.6+stripe*1.05);
  }else{
    bx(1.88,0.55,3.95,paint,0,0.62,0);
    bx(1.72,0.34,1.15,paint,0,0.92,1.28);
    bx(1.58,0.62,2.05,glass,0,1.2,-0.22);
    bx(1.66,0.14,2.12,paint,0,1.56,-0.22);
    bx(1.5,0.1,1.7,mat(0xf8fafc),0,1.66,-0.22);
    bx(1.9,0.24,0.16,mat(0x111827),0,0.42,2.0);
    bx(1.9,0.24,0.16,mat(0x111827),0,0.42,-2.0);
    bx(0.34,0.16,0.5,paint,-1.02,1.08,0.72);bx(0.34,0.16,0.5,paint,1.02,1.08,0.72);
    bx(1.7,0.1,0.42,paint,0,1.02,-1.98);
    /* Small mini boy driver (SAI): head+cap+shoulders only, ~0.38 wide
       in a 1.88-wide car, sitting low so cap stays under the roof
       (roof underside y=1.49) and shows through the rear/side glass. */
    var driverHead=new THREE.Mesh(new THREE.SphereGeometry(0.19,16,12),mat(0xc68642));
    driverHead.position.set(-0.38,1.27,0.14);g.add(driverHead);
    bx(0.44,0.34,0.3,mat(0xffb020),-0.38,1.0,0.1); /* mini shoulders/torso */
    bx(0.42,0.1,0.42,mat(0x2563eb),-0.38,1.43,0.14); /* cap top */
    bx(0.4,0.05,0.22,mat(0x2563eb),-0.38,1.4,0.42); /* cap brim forward */
    bx(0.11,0.11,0.42,mat(0xffb020),-0.56,1.08,0.38); /* arms to wheel */
    bx(0.11,0.11,0.42,mat(0xffb020),-0.2,1.08,0.38);
    var wheel2=new THREE.Mesh(new THREE.TorusGeometry(0.27,0.045,8,24),mat(0x111827));
    wheel2.position.set(-0.38,1.08,0.62);wheel2.rotation.x=0.5;g.add(wheel2);
  }
  [[-0.88,1.28],[0.88,1.28],[-0.88,-1.28],[0.88,-1.28]].forEach(function(w){
    var wheel=cyl(0.38,0.38,0.3,0x0b1220,w[0],0.38,w[1],g);wheel.rotation.z=Math.PI/2;
    var hub=cyl(0.19,0.19,0.32,0xcbd5e1,w[0],0.38,w[1],g);hub.rotation.z=Math.PI/2;
    g.userData.wheels.push(wheel,hub);});
  [-0.62,0.62].forEach(function(x){
    var h=new THREE.Mesh(new THREE.SphereGeometry(0.17,14,10),
      new THREE.MeshBasicMaterial({color:0xfff3b0}));
    h.position.set(x,0.74,truck?3.16:2.02);g.add(h);
    var cone=new THREE.Mesh(new THREE.ConeGeometry(0.85,4.6,18,1,true),
      new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:0.13,
        side:THREE.DoubleSide,depthWrite:false}));
    cone.rotation.x=-Math.PI/2;cone.position.set(x,0.62,(truck?3.16:2.02)+2.25);g.add(cone);
    var t=new THREE.Mesh(new THREE.SphereGeometry(0.16,14,10),
      new THREE.MeshBasicMaterial({color:0xff2d20}));
    t.position.set(x,0.8,truck?-3.08:-2.02);g.add(t);
    var bl=new THREE.Mesh(new THREE.SphereGeometry(0.13,12,10),
      new THREE.MeshBasicMaterial({color:0xffb020}));
    bl.position.set(x*1.25,0.92,truck?3.1:1.95);bl.visible=false;g.add(bl);
    g.userData.blinkers.push(bl);});
  return g;
}
/* highway */
box(150,0.3,52,0x5d6b57,0,-0.2,0);
/* ONE proper turning route on real roads: start west, then
   east -> turn -> east -> turn -> east -> turn -> east to safe stay */
var DEFAULT_ROUTE=[[-56,0],[-48,0],[-48,12],[-16,12],[-16,-12],[16,-12],[16,12],[48,12]];
var ROUTE=DEFAULT_ROUTE.slice();
/* Real-route practice swaps the route overlay (road ribbon, arrows,
   signals, zone pads/rings, signs, dhaba) for one built from the
   user's actual From->To geometry. Default bits live in one group so
   the standard drill is untouched when no custom route is active. */
var defaultRouteGroup=new THREE.Group();scene.add(defaultRouteGroup);
var customRouteGroup=new THREE.Group();customRouteGroup.visible=false;scene.add(customRouteGroup);
var customRoute=null,icePos=[16,6],dhabaPos=[48,19.5];
var CROSS=[-48,-32,-16,0,16,32,48];
box(132,0.12,11,0x2e3440,0,0.02,0);          /* main road */
box(132,0.12,9,0x2e3440,0,0.02,12);          /* north side road */
box(132,0.12,9,0x2e3440,0,0.02,-12);         /* south side road */
CROSS.forEach(function(cx){box(9,0.1,33,0x2e3440,cx,0.03,0);});
[-12,0,12].forEach(function(rz){for(var dx=-65;dx<=65;dx+=2.4)
  box(1.3,0.05,0.22,0xf8fafc,dx,0.1,rz);});
CROSS.forEach(function(cx){for(var cz=-15;cz<=15;cz+=3)
  box(0.22,0.05,1.4,0xf8fafc,cx,0.1,cz);});
/* guardrails only between intersections, so every turn is open */
for(var gx=-64;gx<=64;gx+=4){
  var nearCross=CROSS.some(function(cx){return Math.abs(gx-cx)<6;});
  if(!nearCross){box(3.6,0.5,0.35,0xf4b942,gx,0.35,-5.8);box(3.6,0.5,0.35,0xf4b942,gx,0.35,5.8);}}
/* signboards, sensor, dhaba */
var signLabels=[];
function sign(x,z,text,col){
  cyl(0.09,0.09,3.6,0x64748b,x-1.2,1.8,z,defaultRouteGroup);cyl(0.09,0.09,3.6,0x64748b,x+1.2,1.8,z,defaultRouteGroup);
  box(3.4,1.25,0.16,col,x,3.9,z,defaultRouteGroup);
  /* Label on the road-facing side of the board: north-side signs
     (z=17) had it behind the board, away from the driver. */
  var l=label(text,'#ffffff');l.position.set(x,3.9,z+(z>0?-0.35:0.35));l.scale.set(2.2,0.48,1);defaultRouteGroup.add(l);signLabels.push(l);
}
sign(-38,-7,'HAZARDS ON',0xb45309);sign(-52,17,'LOW BEAM',0x1d4ed8);sign(-16,17,'FOG SENSOR',0x0b6e6b);sign(-20,-17,'WARDEN ROUTE',0x7c3aed);sign(16,-17,'CONVOY 25',0x0b6e6b);sign(20,17,'BLACK ICE',0x334155);sign(41,17,'SAFE STAY →',0x15803d); /* clear of dhaba awning (x 44.3-51.7) */
cyl(0.12,0.16,4.6,0x475569,5,2.3,-6.2); /* verge between roads, clear of cross road x=0 */
var sensorEye=new THREE.Mesh(new THREE.SphereGeometry(0.34,16,12),
  new THREE.MeshBasicMaterial({color:0x38bdf8}));sensorEye.position.set(5,4.8,-6.2);scene.add(sensorEye);
box(7,2.8,4,0xfff3d6,48,1.4,19.5,defaultRouteGroup);box(7.6,0.35,4.6,0xff5c39,48,3.05,19.5,defaultRouteGroup);
var dhabaL=label('☕ DHABA SAFE STAY','#ffd9a0');dhabaL.position.set(48,4.4,19.5);dhabaL.scale.set(2.2,0.48,1);defaultRouteGroup.add(dhabaL);
/* trees + lamps in fog */
function tree(x,z,s){cyl(0.14*s,0.2*s,1.7*s,0x4a3826,x,0.85*s,z);
  [[0,2.7,1.2],[-0.7,2,0.9],[0.7,2,0.9]].forEach(function(o){
    var m=new THREE.Mesh(new THREE.IcosahedronGeometry(o[2]*s,0),mat(0x2c5f4a));
    m.position.set(x+o[0]*s,o[1]*s,z);m.castShadow=true;scene.add(m);});}
for(var tx=-60;tx<=60;tx+=8.6){/* keep trees out of landmark buildings */
  if(!((tx>-44&&tx<-36)||(tx>-14&&tx<-2)||(tx>20&&tx<29)))tree(tx,-19,1.1);
  if(!(tx+4>43&&tx+4<53))tree(tx+4,20,1);}
for(var lx=-56;lx<=56;lx+=16){cyl(0.08,0.08,4.4,0x475569,lx,2.2,-6.4);
  var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.24,12,10),
    new THREE.MeshBasicMaterial({color:0xffd97a}));lamp.position.set(lx,4.55,-6.4);scene.add(lamp);
  var pl=new THREE.PointLight(0xffd9a0,0.5,10);pl.position.set(lx,4.4,-6.2);scene.add(pl);}

/* snow mountains + pine forest */
function mountain(x,z,h,r){
  var m=new THREE.Mesh(new THREE.ConeGeometry(r,h,7),mat(0x5b7186));
  m.position.set(x,h/2-0.4,z);m.castShadow=true;scene.add(m);
  var cap=new THREE.Mesh(new THREE.ConeGeometry(r*0.42,h*0.42,7),mat(0xf8fafc));
  cap.position.set(x,h-h*0.21-0.4,z);scene.add(cap);}
/* backdrop only: cones must clear the south road (edge z=-16.5) and north road (edge z=16.5) */
mountain(-17,-23,13,6);mountain(-4,-24,16,7);mountain(10,-23,12,6);mountain(20,-23,10,5);
mountain(-20,23,9,5);mountain(19,23,11,5);
function pine(x,z,sc){
  cyl(0.13*sc,0.19*sc,1.4*sc,0x4a3826,x,0.7*sc,z);
  [[2.0,1.15],[2.9,0.88],[3.7,0.58]].forEach(function(o){
    var cone=new THREE.Mesh(new THREE.ConeGeometry(o[1]*sc,1.7*sc,9),mat(0x1e5c46));
    cone.position.set(x,o[0]*sc,z);cone.castShadow=true;scene.add(cone);
    var snow=new THREE.Mesh(new THREE.ConeGeometry(o[1]*0.55*sc,0.7*sc,9),mat(0xf1f5f9));
    snow.position.set(x,(o[0]+0.45)*sc,z);scene.add(snow);});}
for(var pi=0;pi<18;pi++){var pxS=-62+pi*7,pxN=-58+pi*7;
  if(!((pxS>-44&&pxS<-36)||(pxS>-14&&pxS<-2)||(pxS>20&&pxS<29)))pine(pxS,-20-(pi%3),0.9+(pi%4)*0.14);
  if(!(pxN>43&&pxN<53))pine(pxN,21+(pi%2),0.85+(pi%3)*0.16);}
/* black-ice patch + convoy zone + task rings */
var ice=new THREE.Mesh(new THREE.CylinderGeometry(1.65,1.65,0.07,28),
  new THREE.MeshPhongMaterial({color:0x7dd3fc,shininess:160,specular:0xffffff,transparent:true,opacity:0.72}));
ice.position.set(16,0.14,6);scene.add(ice);
var iceL=label('🧊 BLACK ICE','#bae6fd');iceL.position.set(16,2.5,6);scene.add(iceL);
var taskRings=[];
ROUTE.slice(1).forEach(function(pt,i){
  var ring=new THREE.Mesh(new THREE.TorusGeometry(1.25,0.09,10,36),
    new THREE.MeshBasicMaterial({color:0xf4b942,transparent:true,opacity:0.35}));
  ring.rotation.x=Math.PI/2;ring.position.set(pt[0],0.18,pt[1]);defaultRouteGroup.add(ring);taskRings.push(ring);});
var defaultRings=taskRings;
var defaultArrows=[],customArrows=[];
/* green route arrows follow every turn of the proper route */
for(var seg=0;seg<ROUTE.length-1;seg++){
  var ax=ROUTE[seg][0],az=ROUTE[seg][1],bx2=ROUTE[seg+1][0],bz2=ROUTE[seg+1][1];
  var segLen=Math.hypot(bx2-ax,bz2-az),steps=Math.floor(segLen/4);
  for(var st=1;st<=steps;st++){var tt=st/(steps+1);
    var ra=new THREE.Mesh(new THREE.ConeGeometry(0.55,1.5,4),
      new THREE.MeshBasicMaterial({color:0x4ade80,transparent:true,opacity:0.9}));
    ra.rotation.order='YXZ';ra.rotation.y=Math.atan2(bx2-ax,bz2-az);ra.rotation.x=Math.PI/2;
    ra.position.set(ax+(bx2-ax)*tt,0.24,az+(bz2-az)*tt);defaultRouteGroup.add(ra);defaultArrows.push(ra);}}
/* traffic signal at every turn: one light at a time, cycling */
var signalLamps=[];
var SIGNAL_AT=[[-42.8,-6.2],[-42.8,17.2],[-10.8,17.2],[-22.6,-17.2],[21.2,-17.2],[22.6,17.2],[53.2,17.2]];
ROUTE.slice(1).forEach(function(p,si){
  var sx2=SIGNAL_AT[si][0],sz2=SIGNAL_AT[si][1]; /* verge corner, never in the road */
  cyl(0.09,0.09,3.6,0x334155,sx2,1.8,sz2,defaultRouteGroup);
  box(0.6,1.45,0.6,0x111827,sx2,3.9,sz2,defaultRouteGroup);
  [0xff2d20,0xffb020,0x22c55e].forEach(function(c,i){
    var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.19,12,10),
      new THREE.MeshBasicMaterial({color:0x334155}));
    /* Lamps on the road-facing side of the signal box: the four
       north-side signals (sz2=17.2) had theirs offset away from the
       road, so the driver approaching the turn saw the back of the
       box with the lit lamp hidden behind it. */
    lamp.position.set(sx2,4.38-i*0.46,sz2+(sz2>0?-0.34:0.34));defaultRouteGroup.add(lamp);
    signalLamps.push({lamp:lamp,color:c,idx:i,off:si});});});
var defaultSignalLamps=signalLamps;
var defaultZoneFx=[],customZoneFx=[];
/* organized task zones like CampusEvac rooms */
['ZONE 1 · HAZARDS','ZONE 2 · LOW BEAM','ZONE 3 · SENSOR','ZONE 4 · WARDEN',
 'ZONE 5 · CONVOY','ZONE 6 · BLACK ICE','ZONE 7 · SAFE STAY'].forEach(function(name,zi){
  var pt=ROUTE[zi+1];
  var pad=new THREE.Mesh(new THREE.BoxGeometry(5,0.06,5),
    new THREE.MeshBasicMaterial({color:0x164e63,transparent:true,opacity:0.35}));
  pad.position.set(pt[0],0.11,pt[1]); /* above road top (0.08): coplanar pads z-fought/flickered */defaultRouteGroup.add(pad);
  var zl=label(name,'#a5f3fc');zl.position.set(pt[0],3.2,pt[1]-3.4);zl.scale.set(1.9,0.42,1);defaultRouteGroup.add(zl);defaultZoneFx.push({pad:pad,label:zl});});
/* dhaba detail */
for(var wi=0;wi<4;wi++)box(0.95,1,0.08,0xffd97a,45.8+wi*1.5,1.5,17.46,defaultRouteGroup);
box(7.4,0.18,1.6,0x0b6e6b,48,2.5,17.2,defaultRouteGroup);
for(var ti=0;ti<3;ti++){cyl(0.42,0.42,0.1,0x8a5a33,45.8+ti*2.2,0.75,16.95,defaultRouteGroup);
  cyl(0.08,0.08,0.75,0x5b3a22,45.8+ti*2.2,0.38,16.95,defaultRouteGroup);}
/* landmarks with floating labels */
function landmark(x,z,text,color,build){
  if(build)build(x,z);
  var l=label(text,color);l.position.set(x,5.6,z);l.scale.set(2.0,0.44,1);scene.add(l);return l;}
landmark(-40,-19,'TOLL PLAZA KM 18','#ffd98a',function(x,z){
  box(4.6,0.35,2.6,0x0f766e,x,3.4,z);
  [-1.8,0,1.8].forEach(function(o){cyl(0.14,0.14,3.4,0xe2e8f0,x+o,1.7,z);box(1.1,1.5,1.4,0xf1f5f9,x+o,0.85,z);});});
landmark(-8,-19,'RIVER BRIDGE KM 42','#7dd3fc',function(x,z){
  box(9,0.4,2.2,0x64748b,x,2.2,z);
  [-3.6,-1.2,1.2,3.6].forEach(function(o){cyl(0.16,0.2,2.2,0x94a3b8,x+o,1.1,z);});
  box(9,0.16,0.5,0x38bdf8,x,0.12,z+1.8);});
var dhabaLandmarkL=landmark(48,19.5,'DHABA SAFE STAY KM 67','#4ade80',null);
landmark(24,-19,'PATROL STATION','#fca5a5',function(x,z){
  box(3.6,2.4,3,0xe8edf2,x,1.2,z);box(4,0.35,3.4,0x2563eb,x,2.6,z);
  box(0.9,0.9,0.1,0xffd97a,x-0.8,1.4,z+1.55);box(0.9,0.9,0.1,0xffd97a,x+0.8,1.4,z+1.55);});
landmark(58,-6.5,'CITY ENTRY','#ffd98a',function(x,z){ /* verge: clears main road edge z=-5.5 and south road edge z=-7.5 */
  [[0,4.6,0x5b4a8a],[1.4,3.4,0x6d5aa8],[-1.4,2.8,0x4c3d78]].forEach(function(b){
    box(1.5,b[1],1.5,b[2],x+b[0],b[1]/2,z);
    box(0.5,0.6,0.08,0xffd97a,x+b[0],b[1]*0.62,z+0.8);});});
/* roadside fog sensors: green / amber / red by visibility */
var sensorEyes=[];
/* sensor poles on the verges between roads, clear of every cross road */
[[-9,-6.2,120,0x2ee6a8],[-7,6.2,55,0xffb020],[7,-6.2,20,0xff2d20],[10,6.2,240,0x2ee6a8]].forEach(function(sn){
  cyl(0.1,0.14,3.9,0x475569,sn[0],1.95,sn[1]);
  box(0.85,0.6,0.5,0x1f2937,sn[0],4.05,sn[1]);
  var eye=new THREE.Mesh(new THREE.SphereGeometry(0.3,16,12),
    new THREE.MeshBasicMaterial({color:sn[3]}));
  eye.position.set(sn[0],4.05,sn[1]+(sn[1]<0?0.34:-0.34));scene.add(eye);
  sensorEyes.push({eye:eye,color:sn[3],vis:sn[2]});
  var ring=new THREE.Mesh(new THREE.TorusGeometry(0.85,0.06,8,28),
    new THREE.MeshBasicMaterial({color:sn[3],transparent:true,opacity:0.55}));
  ring.rotation.x=Math.PI/2;ring.position.set(sn[0],0.16,sn[1]);scene.add(ring);});
/* barriers + snow patches */
for(var bx=-60;bx<=60;bx+=5.5){
  if(CROSS.some(function(cx){return Math.abs(bx-cx)<7;}))continue;
  box(2.2,0.65,0.32,0xf1f5f9,bx,0.45,-6.15);box(2.2,0.2,0.36,0xff5c39,bx,0.82,-6.15);
  box(2.2,0.65,0.32,0xf1f5f9,bx,0.45,6.15);box(2.2,0.2,0.36,0xff5c39,bx,0.82,6.15);}
[[-40,6,2.4],[-24,-6,2.1],[8,6,2.6],[24,-6,2.2],[40,6,2.5]].forEach(function(sp){
  var patch=new THREE.Mesh(new THREE.CylinderGeometry(sp[2],sp[2]*1.15,0.09,18),mat(0xf8fafc));
  patch.position.set(sp[0],0.13,sp[1]);patch.receiveShadow=true;scene.add(patch);});
/* vehicles */
var driver=car(0x2563eb);driver.position.set(-56,0.1,0);driver.rotation.y=Math.PI/2;scene.add(driver);
var truck=car(0xf97316,true);truck.position.set(-28,0.1,-8);truck.rotation.y=Math.PI/2;scene.add(truck);
var patrol=car(0xf8fafc);patrol.position.set(21,0.1,-16.8);patrol.rotation.y=-Math.PI/2;scene.add(patrol);
var patrolRed=box(0.55,0.22,0.7,0xff2d20,-0.32,1.86,-0.22,patrol);
var patrolBlue=box(0.55,0.22,0.7,0x2563eb,0.32,1.86,-0.22,patrol);
patrolRed.material=new THREE.MeshBasicMaterial({color:0xff2d20});
patrolBlue.material=new THREE.MeshBasicMaterial({color:0x2563eb});
var dLabel=label('ROLE 01 · DRIVER','#7dd3fc');dLabel.position.set(-56,3.4,0);scene.add(dLabel);
var tLabel=label('⚠ STOPPED TRUCK','#fca5a5');tLabel.position.set(-28,4.3,-8);scene.add(tLabel);
var hazard=label('PILEUP RISK AHEAD','#ff7a59');hazard.position.set(-28,5.8,-8);scene.add(hazard);
var exitL=label('SAFE STAY →','#4ade80');exitL.position.set(48,4.6,12);scene.add(exitL);
/* No NPC traffic: one driver vehicle on the route (plus stopped truck
   and patrol lead), as specified. */
/* fog particles */
var fogGeo=new THREE.BufferGeometry(),fogPos=[];
for(var fi=0;fi<(IS_TOUCH?320:700);fi++)fogPos.push(-62+Math.random()*124,Math.random()*4.5,-18+Math.random()*36);
fogGeo.setAttribute('position',new THREE.Float32BufferAttribute(fogPos,3));
var fogPts=new THREE.Points(fogGeo,new THREE.PointsMaterial({
  color:0xe8f0f6,size:0.16,transparent:true,opacity:0.35}));scene.add(fogPts);

/* snow banks + falling snow */
for(var sb=-62;sb<=62;sb+=5.2){if(CROSS.some(function(cx){return Math.abs(sb-cx)<6;}))continue;box(2.2,0.55,1.1,0xf1f5f9,sb,0.28,-6.9);box(2.2,0.55,1.1,0xf8fafc,sb+1.2,0.28,6.9);}
var snowGeo=new THREE.BufferGeometry(),snowPos=[];
for(var si=0;si<(IS_TOUCH?380:900);si++)snowPos.push(-62+Math.random()*124,Math.random()*9,-18+Math.random()*36);
snowGeo.setAttribute('position',new THREE.Float32BufferAttribute(snowPos,3));
var snowPts=new THREE.Points(snowGeo,new THREE.PointsMaterial({color:0xffffff,size:0.07,transparent:true,opacity:0.85}));
scene.add(snowPts);
/* warden spotlight */
var spot=new THREE.Mesh(new THREE.CylinderGeometry(1.6,2.2,0.14,28),
  new THREE.MeshBasicMaterial({color:0xf4b942,transparent:true,opacity:0.42,depthWrite:false}));
spot.position.set(0,0.18,0);scene.add(spot);
var spotLight=new THREE.PointLight(0xf4b942,0.9,10);spotLight.position.set(0,4.5,0);scene.add(spotLight);
/* camera */
var theta=0.45,phi=1.0,radius=22,dragging=false,dragId=null,px=0,py=0;
var el=renderer.domElement;el.style.touchAction='pan-y';el.style.cursor='grab';
/* Track the orbiting pointer by id: a second finger landing for a
   pre-game pinch overwrote px/py, so moves from either finger computed
   deltas against the other finger's position and the idle camera
   jumped/spun while pinching. A second pointer cancels the orbit
   drag (pinch owns the gesture until every finger lifts). */
el.addEventListener('pointerdown',function(e){if(game.playing)return; /* drag is swipe control in play, orbit only pre-game */
  if(dragId!==null){dragging=false;return;}
  dragging=true;dragId=e.pointerId;px=e.clientX;py=e.clientY;
  try{el.setPointerCapture(e.pointerId);}catch(err){}});
el.addEventListener('pointermove',function(e){if(!dragging||e.pointerId!==dragId||game.playing)return;
  theta-=(e.clientX-px)*0.006;phi=Math.max(0.42,Math.min(1.32,phi-(e.clientY-py)*0.005));px=e.clientX;py=e.clientY;});
el.addEventListener('pointerup',function(e){if(e.pointerId===dragId){dragging=false;dragId=null;}});
el.addEventListener('pointercancel',function(e){if(e.pointerId===dragId){dragging=false;dragId=null;}}); /* cancelled drag (touch scroll/gesture) must not freeze the idle orbit */
/* Wheel over the stage must not trap page scroll (radius only orbits the
   idle camera and does nothing in play): zoom the idle view with Alt+wheel. */
el.addEventListener('wheel',function(e){if(!e.altKey||game.playing)return;
  e.preventDefault();radius=Math.max(12,Math.min(34,radius+e.deltaY*0.02));},{passive:false});
/* Webkit-prefixed fullscreen (iPad Safari) was only half-wired: the
   button could enter via webkitRequestFullscreen but never exit (it
   checked only the standard fullscreenElement and re-requested), the
   stage height stayed capped at 92% of the viewport in webkit
   fullscreen, drill start never auto-fullscreened there, and no
   webkitfullscreenchange listener resized the canvas. One helper set
   for every call site. */
function fsElement(){return document.fullscreenElement||
  document.webkitFullscreenElement||null;}
function requestFs(el,onDenied){
  try{
    var p=el.requestFullscreen?el.requestFullscreen()
      :el.webkitRequestFullscreen?el.webkitRequestFullscreen():null;
    /* Denied fullscreen must not throw — but the fullscreen button
       also needs to know: requestFs returned true whenever the API
       existed, so an async denial (iframe permissions, browser
       policy) left the tap doing nothing with no rotate-phone hint. */
    if(p&&p.catch)p.catch(function(){if(onDenied)onDenied();});
    return !!(el.requestFullscreen||el.webkitRequestFullscreen);
  }catch(e){return false;}}
function exitFs(){
  /* Guard on actually being fullscreen: document.exitFullscreen()
     with no fullscreen element returns a rejected promise in some
     browsers (an uncaught console error the try/catch cannot see),
     and Close buttons below call this unconditionally. */
  if(!fsElement())return;
  try{
    var p=document.exitFullscreen?document.exitFullscreen()
      :document.webkitExitFullscreen?document.webkitExitFullscreen():null;
    if(p&&p.catch)p.catch(function(){}); /* async rejection, same as request */
  }catch(e){}}
function resize(){var w=mount.clientWidth||900;
  /* Phone fullscreen drill: stage-wrap is fixed inset:0 (100dvh) while
     body.playing/debrief on touch, so canvas = whole viewport. */
  if(IS_TOUCH&&document.body.classList&&(document.body.classList.contains('playing')||document.body.classList.contains('debrief'))){
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.25));
    renderer.setSize(window.innerWidth,window.innerHeight);
    camera.aspect=window.innerWidth/window.innerHeight;camera.updateProjectionMatrix();return;}
  /* Tall portrait stage on any touch device, not just phones: an iPad
     portrait (768x1024) otherwise got a 724x405 stage where the warden
     panel (bottom:214px, ~230px tall) clipped above the stage top and
     NEXT ACTION (bottom:238px) covered the HEADS UP toast. */
  var h=((IS_TOUCH||window.innerWidth<760)&&window.innerHeight>window.innerWidth)
    ?Math.round(window.innerHeight*0.72):Math.round(w*0.56);
  /* Phone landscape (844x390): w*0.56=448px canvas is taller than the
     viewport, so the bottom joystick/buttons sat below the fold and the
     top HUD scrolled away. Cap the stage to the visible height (full
     height in fullscreen) so every control is on screen at once. */
  var maxH=fsElement()?window.innerHeight
    :Math.round(window.innerHeight*0.92);
  h=Math.max(240,Math.min(h,maxH));
  /* Pixel ratio was set once at load: browser zoom or dragging the
     window to a different-density monitor left the canvas rendering
     at the old ratio (blurry on hiDPI, wasteful on low-DPI) until
     reload. Refresh it with the size, same caps as at load. */
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,IS_TOUCH?1.25:1.5));
  renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
window.addEventListener('resize',resize);window.addEventListener('orientationchange',function(){setTimeout(resize,60);setTimeout(resize,300);});
document.addEventListener('fullscreenchange',resize);
document.addEventListener('webkitfullscreenchange',resize);resize();
/* game */
var OBJECTIVES=[
 {title:'Hazard lights ON',sub:'Hazards warn drivers behind you in fog. Slow down, press E.',x:ROUTE[1][0],z:ROUTE[1][1]},
 {title:'Low beam + defogger',sub:'Low beam, not high beam, defogger on. Press E.',x:ROUTE[2][0],z:ROUTE[2][1]},
 {title:'Fog sensor report',sub:'Report the visibility you can see (~20m). Press E.',x:ROUTE[3][0],z:ROUTE[3][1]},
 {title:'Warden verifies pileup risk',sub:'Warden confirms pileup risk, sends safe route.',x:ROUTE[4][0],z:ROUTE[4][1]},
 {title:'Join convoy, keep 8s gap',sub:'Follow the patrol lead at 25 km/h, big gap. Press E.',x:ROUTE[5][0],z:ROUTE[5][1]},
 {title:'Black-ice patch: gentle brake',sub:'Black ice: no sudden brake. Slow gently, press E.',x:ROUTE[6][0],z:ROUTE[6][1]},
 {title:'Safe stay: dhaba shelter',sub:'Park off-road at a safe stay, wait till fog clears.',x:ROUTE[7][0],z:ROUTE[7][1]}];
var game={playing:false,paused:false,step:0,solo:false,calm:100,crowd:46,endsAt:0,startedAt:0,
  keys:{},camMode:0,near:false,wardenStage:0,code:'',horn:0,speed:0,steer:0,heading:Math.PI/2,violations:0,warnAt:0,speedKmh:0,shake:0,bumps:0,topSpeed:0,bonus:0,spotBonus:false,audio:null,speedLimit:40,convoy:false,role:'driver',zoom:1};

/* ---- Real-route practice (friend feedback) ----
   Same shape algorithm as src/core.js routeShapeFromGeometry (tests
   pin it there): real OSRM geometry -> 8-point turning route. */
function routeShapeFromGeometry(coords){
  if(!Array.isArray(coords)||coords.length<2)throw new Error('route geometry needed');
  var pts=[];
  coords.forEach(function(c){
    if(Array.isArray(c)&&isFinite(c[0])&&isFinite(c[1]))pts.push([c[0],c[1]]);});
  if(pts.length<2)throw new Error('route geometry needed');
  var lat0=pts.reduce(function(a,p){return a+p[1];},0)/pts.length;
  var kx=111320*Math.cos(lat0*Math.PI/180),ky=110540;
  var xy=pts.map(function(p){return[(p[0]-pts[0][0])*kx,-(p[1]-pts[0][1])*ky];});
  xy=xy.filter(function(p,i){return i===0||Math.hypot(p[0]-xy[i-1][0],p[1]-xy[i-1][1])>1;});
  if(xy.length<2)throw new Error('route too short');
  var cum=[0];
  for(var i=1;i<xy.length;i++)cum.push(cum[i-1]+Math.hypot(xy[i][0]-xy[i-1][0],xy[i][1]-xy[i-1][1]));
  var total=cum[cum.length-1];
  if(total<50)throw new Error('route too short');
  function atArc(d){
    d=Math.max(0,Math.min(total,d));
    var j=1;while(j<cum.length-1&&cum[j]<d)j++;
    var seg=cum[j]-cum[j-1]||1,t=(d-cum[j-1])/seg;
    return[xy[j-1][0]+(xy[j][0]-xy[j-1][0])*t,xy[j-1][1]+(xy[j][1]-xy[j-1][1])*t];}
  var win=total*0.025,cands=[];
  for(var d=total*0.07;d<total*0.93;d+=total/160){
    var a=atArc(d-win),b=atArc(d),c=atArc(d+win);
    var h1=Math.atan2(b[0]-a[0],b[1]-a[1]),h2=Math.atan2(c[0]-b[0],c[1]-b[1]);
    var dh=h2-h1;while(dh>Math.PI)dh-=2*Math.PI;while(dh<-Math.PI)dh+=2*Math.PI;
    cands.push({d:d,turn:Math.abs(dh)});}
  cands.sort(function(a,b){return b.turn-a.turn;});
  var picked=[];
  for(var ci=0;ci<cands.length&&picked.length<6;ci++){
    if(cands[ci].turn<0.18)break;
    if(picked.every(function(p){return Math.abs(p-cands[ci].d)>total*0.09;}))picked.push(cands[ci].d);}
  for(var fi=1;fi<7&&picked.length<6;fi++){
    var fd=total*fi/7;
    if(picked.every(function(p){return Math.abs(p-fd)>total*0.05;}))picked.push(fd);}
  while(picked.length<6){
    var bounds=[0].concat(picked.slice().sort(function(a,b){return a-b;}),[total]);
    var best=0,bestGap=0;
    for(var bi=1;bi<bounds.length;bi++)
      if(bounds[bi]-bounds[bi-1]>bestGap){bestGap=bounds[bi]-bounds[bi-1];best=bi;}
    picked.push((bounds[best-1]+bounds[best])/2);}
  picked.sort(function(a,b){return a-b;});
  var nodes=[0].concat(picked,[total]).map(atArc);
  var lens=[];
  for(var li=1;li<nodes.length;li++)
    lens.push(Math.sqrt(Math.hypot(nodes[li][0]-nodes[li-1][0],nodes[li][1]-nodes[li-1][1])));
  var lsum=lens.reduce(function(a,b){return a+b;},0);
  lens=lens.map(function(l){return Math.max(11,Math.min(36,l/lsum*150));});
  var lsum2=lens.reduce(function(a,b){return a+b;},0);
  lens=lens.map(function(l){return l/lsum2*150;});
  var heads=[],prev=null;
  for(var hi=1;hi<nodes.length;hi++){
    var h=Math.atan2(nodes[hi][0]-nodes[hi-1][0],nodes[hi][1]-nodes[hi-1][1]);
    if(prev!==null){
      var dh2=h-prev;while(dh2>Math.PI)dh2-=2*Math.PI;while(dh2<-Math.PI)dh2+=2*Math.PI;
      dh2=Math.max(-1.4,Math.min(1.4,dh2));h=prev+dh2;}
    heads.push(h);prev=h;}
  var shape=[[0,0]];
  for(var si=0;si<7;si++)
    shape.push([shape[si][0]+Math.sin(heads[si])*lens[si],shape[si][1]+Math.cos(heads[si])*lens[si]]);
  var end=shape[7],axis=Math.atan2(end[1],end[0]);
  var ca=Math.cos(-axis),sa=Math.sin(-axis);
  shape=shape.map(function(p){return[p[0]*ca-p[1]*sa,p[0]*sa+p[1]*ca];});
  var xs=shape.map(function(p){return p[0];}),zs=shape.map(function(p){return p[1];});
  var w=Math.max.apply(null,xs)-Math.min.apply(null,xs)||1;
  var hh=Math.max.apply(null,zs)-Math.min.apply(null,zs)||1;
  var scale=Math.min(100/w,26/hh);
  var cx=(Math.max.apply(null,xs)+Math.min.apply(null,xs))/2;
  var cz=(Math.max.apply(null,zs)+Math.min.apply(null,zs))/2;
  var points=shape.map(function(p){return[
    Math.round((p[0]-cx)*scale*10)/10-4,
    Math.round((p[1]-cz)*scale*10)/10];});
  var turns=[];
  for(var ti=1;ti<7;ti++){
    var th1=Math.atan2(points[ti][0]-points[ti-1][0],points[ti][1]-points[ti-1][1]);
    var th2=Math.atan2(points[ti+1][0]-points[ti][0],points[ti+1][1]-points[ti][1]);
    var tdh=(th2-th1)*180/Math.PI;while(tdh>180)tdh-=360;while(tdh<-180)tdh+=360;
    turns.push(Math.round(tdh));}
  var length=0;
  for(var gi=1;gi<8;gi++)length+=Math.hypot(points[gi][0]-points[gi-1][0],points[gi][1]-points[gi-1][1]);
  return{points:points,turns:turns,length:Math.round(length)};
}
function clearGroup(g){
  while(g.children.length){
    var c=g.children[g.children.length-1];g.remove(c);
    if(c.geometry)c.geometry.dispose();
    if(c.material){if(c.material.map)c.material.map.dispose();c.material.dispose();}}}
function segRibbon(a,b,width,height,color,y){
  var len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  var m=new THREE.Mesh(new THREE.BoxGeometry(width,height,len+width*0.6),mat(color));
  m.position.set((a[0]+b[0])/2,y,(a[1]+b[1])/2);
  m.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);
  m.receiveShadow=true;customRouteGroup.add(m);return m;}
function perpOf(a,b,side){
  var dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
  return[dz/l*side,-dx/l*side];}
function buildCustomRoute(info){
  clearGroup(customRouteGroup);
  taskRings=[];signalLamps=[];customArrows=[];customZoneFx=[];
  var zoneNames=['ZONE 1 · HAZARDS','ZONE 2 · LOW BEAM','ZONE 3 · SENSOR','ZONE 4 · WARDEN',
    'ZONE 5 · CONVOY','ZONE 6 · BLACK ICE','ZONE 7 · SAFE STAY'];
  for(var seg=0;seg<7;seg++){
    var a=ROUTE[seg],b=ROUTE[seg+1];
    segRibbon(a,b,9,0.12,0x2e3440,0.07);
    [-4.2,4.2].forEach(function(off){
      var pp=perpOf(a,b,1);
      segRibbon([a[0]+pp[0]*off,a[1]+pp[1]*off],[b[0]+pp[0]*off,b[1]+pp[1]*off],0.35,0.06,0xf4b942,0.14);});
    var segLen=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.floor(segLen/3));
    for(var st=1;st<steps;st++){
      var tt=st/steps;
      var dash=new THREE.Mesh(new THREE.BoxGeometry(0.24,0.05,1.4),mat(0xf8fafc));
      dash.position.set(a[0]+(b[0]-a[0])*tt,0.15,a[1]+(b[1]-a[1])*tt);
      dash.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);customRouteGroup.add(dash);}
    var arrows=Math.max(1,Math.floor(segLen/5));
    for(var ai=1;ai<=arrows;ai++){
      var at=ai/(arrows+1);
      var ra=new THREE.Mesh(new THREE.ConeGeometry(0.55,1.5,4),
        new THREE.MeshBasicMaterial({color:0x4ade80,transparent:true,opacity:0.9}));
      ra.rotation.order='YXZ';ra.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);ra.rotation.x=Math.PI/2;
      ra.position.set(a[0]+(b[0]-a[0])*at,0.26,a[1]+(b[1]-a[1])*at);customRouteGroup.add(ra);customArrows.push(ra);}
  }
  ROUTE.slice(1).forEach(function(pt,i){
    var ring=new THREE.Mesh(new THREE.TorusGeometry(1.25,0.09,10,36),
      new THREE.MeshBasicMaterial({color:0xf4b942,transparent:true,opacity:0.35}));
    ring.rotation.x=Math.PI/2;ring.position.set(pt[0],0.2,pt[1]);
    customRouteGroup.add(ring);taskRings.push(ring);
    var pad=new THREE.Mesh(new THREE.BoxGeometry(5,0.06,5),
      new THREE.MeshBasicMaterial({color:0x164e63,transparent:true,opacity:0.35}));
    pad.position.set(pt[0],0.13,pt[1]);customRouteGroup.add(pad);
    var zl=label(zoneNames[i],'#a5f3fc');zl.position.set(pt[0],3.2,pt[1]-3.4);
    zl.scale.set(1.9,0.42,1);customRouteGroup.add(zl);customZoneFx.push({pad:pad,label:zl});
    /* traffic signal at every task/turn point, on the verge */
    var nxt=ROUTE[Math.min(i+2,7)],pp=perpOf(ROUTE[i],nxt,i%2?1:-1);
    var sx2=pt[0]+pp[0]*5.8,sz2=pt[1]+pp[1]*5.8;
    cyl(0.09,0.09,3.6,0x334155,sx2,1.8,sz2,customRouteGroup);
    box(0.6,1.45,0.6,0x111827,sx2,3.9,sz2,customRouteGroup);
    [0xff2d20,0xffb020,0x22c55e].forEach(function(c,li){
      var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.19,12,10),
        new THREE.MeshBasicMaterial({color:0x334155}));
      lamp.position.set(sx2-pp[0]*0.34,4.38-li*0.46,sz2-pp[1]*0.34);
      customRouteGroup.add(lamp);
      signalLamps.push({lamp:lamp,color:c,idx:li,off:i});});
  });
  /* start + safe-stay labels with the user's real place names */
  var startL=label('START','#7dd3fc');
  startL.position.set(ROUTE[0][0],3.0,ROUTE[0][1]-3.4);startL.scale.set(1.5,0.33,1);
  customRouteGroup.add(startL);
  var fin=ROUTE[7],fp=perpOf(ROUTE[6],fin,fin[1]>0?-1:1);
  dhabaPos=[fin[0]+fp[0]*8,fin[1]+fp[1]*8];
  var dh=box(7,2.8,4,0xfff3d6,dhabaPos[0],1.4,dhabaPos[1],customRouteGroup);
  dh.rotation.y=Math.atan2(fin[0]-ROUTE[6][0],fin[1]-ROUTE[6][1]);
  var dr=box(7.6,0.35,4.6,0xff5c39,dhabaPos[0],3.05,dhabaPos[1],customRouteGroup);
  dr.rotation.y=dh.rotation.y;
  var dl=label('☕ SAFE STAY','#ffd9a0');
  dl.position.set(dhabaPos[0],4.5,dhabaPos[1]);dl.scale.set(2.0,0.44,1);
  customRouteGroup.add(dl);
  /* black ice on the approach to task 6, stopped truck near task 4 */
  icePos=[(ROUTE[5][0]+ROUTE[6][0])/2,(ROUTE[5][1]+ROUTE[6][1])/2];
  ice.position.set(icePos[0],0.16,icePos[1]);iceL.position.set(icePos[0],2.5,icePos[1]);
  var tp=perpOf(ROUTE[3],ROUTE[4],1);
  truck.position.set(ROUTE[4][0]+tp[0]*3.4,0.1,ROUTE[4][1]+tp[1]*3.4);
  truck.rotation.y=Math.atan2(ROUTE[4][0]-ROUTE[3][0],ROUTE[4][1]-ROUTE[3][1]);
  tLabel.position.set(truck.position.x,4.3,truck.position.z);
  hazard.position.set(truck.position.x,5.8,truck.position.z);
  exitL.position.set(fin[0],4.6,fin[1]);
}
function applyRoute(points,info){
  ROUTE=points;customRoute=info||null;
  OBJECTIVES.forEach(function(o,i){o.x=ROUTE[i+1][0];o.z=ROUTE[i+1][1];});
  defaultRouteGroup.visible=!info;
  customRouteGroup.visible=!!info;
  if(dhabaLandmarkL)dhabaLandmarkL.visible=!info;
  if(info)buildCustomRoute(info);
  else{
    taskRings=defaultRings;signalLamps=defaultSignalLamps;
    icePos=[16,6];ice.position.set(16,0.14,6);iceL.position.set(16,2.5,6);
    dhabaPos=[48,19.5];
    truck.position.set(-28,0.1,-8);truck.rotation.y=Math.PI/2;
    tLabel.position.set(-28,4.3,-8);hazard.position.set(-28,5.8,-8);
    exitL.position.set(48,4.6,12);}
  driver.position.set(ROUTE[0][0],0.1,ROUTE[0][1]);
  game.heading=Math.atan2(ROUTE[1][0]-ROUTE[0][0],ROUTE[1][1]-ROUTE[0][1]);
  driver.rotation.y=game.heading;
  placePatrolIdle();
  placeTruckAtIssue();
}
function placePatrolIdle(){
  if(customRoute){
    var pp=perpOf(ROUTE[4],ROUTE[5],-1);
    patrol.position.set(ROUTE[5][0]+pp[0]*3.4,0.1,ROUTE[5][1]+pp[1]*3.4);
    patrol.rotation.y=Math.atan2(ROUTE[5][0]-ROUTE[4][0],ROUTE[5][1]-ROUTE[4][1])+Math.PI;
  }else{patrol.position.set(21,0.1,-16.8);patrol.rotation.y=-Math.PI/2;}}
function resetRoute(){if(customRoute)applyRoute(DEFAULT_ROUTE.slice(),null);}
/* Entry from the live fog app route planner (app.js): practice on the
   shape of the user's real From->To route — solo, or with a Warden
   (2-player room; the generated route shape is sent to the warden
   device so their top-down view shows the SAME road). */
window.DhundhPracticeRoute=function(info,withWarden){
  try{
    var shape=routeShapeFromGeometry(info&&info.geometry);
    leaveRoomNotify();stopDrill();
    applyRoute(shape.points,{from:cleanPlace(info.from,'Start'),
      to:cleanPlace(info.to,'Destination'),
      distanceKm:info.distanceKm,durationMin:info.durationMin,turns:shape.turns});
    game._keepCustomRoute=true;
    var s=document.getElementById('scene');
    if(s)s.scrollIntoView({behavior:REDUCED_MOTION?'auto':'smooth'});
    if(withWarden){
      game.solo=false;game.role='driver';
      setTimeout(function(){openLobby(false,true);},450);
    }else{
      game.solo=true;game.role='driver';game.code='';
      setTimeout(function(){showBriefing();},450);
    }
    syncModeButtons();
    return true;
  }catch(e){return false;}
};
/* Share the generated route shape with the warden device. Points are
   the 8 drill points (not the raw OSRM geometry), so the message is
   small and the warden rebuilds the identical road. */
function sendRouteToWarden(){
  if(!customRoute||game.solo||!game.code||!window.DhundhRealtime)return;
  DhundhRealtime.send({type:'route',points:ROUTE.map(function(p){
      return[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10];}),
    from:customRoute.from,to:customRoute.to,
    distanceKm:customRoute.distanceKm||null});
}
function applySharedRoute(msg){
  if(!msg||!Array.isArray(msg.points)||msg.points.length!==8)return false;
  var pts=[];
  for(var i=0;i<8;i++){
    var p=msg.points[i];
    if(!Array.isArray(p)||!isFinite(p[0])||!isFinite(p[1])||
       Math.abs(p[0])>70||Math.abs(p[1])>25)return false;
    pts.push([Number(p[0]),Number(p[1])]);}
  var same=customRoute&&ROUTE.every(function(p,i){
    return Math.abs(p[0]-pts[i][0])<0.05&&Math.abs(p[1]-pts[i][1])<0.05;});
  if(same)return true;
  applyRoute(pts,{from:cleanPlace(msg.from,'Start'),
    to:cleanPlace(msg.to,'Destination'),
    distanceKm:isFinite(msg.distanceKm)?msg.distanceKm:null});
  game._keepCustomRoute=true;
  if(game.role==='warden')game.camMode=1;
  statusEl.textContent='🗺️ Warden view: same real route as driver ('+
    customRoute.from+' → '+customRoute.to+').';
  syncModeButtons();
  return true;
}
var marker=new THREE.Mesh(new THREE.SphereGeometry(0.32,20,16),new THREE.MeshBasicMaterial({color:0xf4b942}));
marker.visible=false;scene.add(marker);
var pillar=new THREE.Mesh(new THREE.CylinderGeometry(0.26,0.42,3.2,20,1,true),
  new THREE.MeshBasicMaterial({color:0xf4b942,transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false}));
pillar.visible=false;scene.add(pillar);
var guideArrow=new THREE.Mesh(new THREE.ConeGeometry(0.42,1.25,4),
  new THREE.MeshBasicMaterial({color:0xffb020}));
guideArrow.visible=false;scene.add(guideArrow);

/* Warden purpose (SAI): in 2-player the DRIVER must not see the safe
   route until Warden Observe->Verify->Send route. Solo (incl.
   practice-route solo) route/guidance/minimap visible from start;
   Warden device always sees full route. */
function routeRevealed(){
  return game.solo||game.role==='warden'||game.wardenStage>=3||!game.playing;}
function applyRouteVisibility(){
  var rev=routeRevealed();
  (customRoute?customArrows:defaultArrows).forEach(function(a){a.visible=rev;});
  var fx=customRoute?customZoneFx:defaultZoneFx;
  fx.forEach(function(z,i){
    var show=rev||i<=game.step; /* current + done zones only, pre-route */
    if(z.pad)z.pad.visible=show;if(z.label)z.label.visible=show;});
  taskRings.forEach(function(r,i){r.visible=rev||i<=game.step;});
  if(!customRoute)signLabels.forEach(function(l){l.visible=rev;});
  if(exitL)exitL.visible=rev&&game.step>=3;
}
function $(id){return document.getElementById(id);}
function onHold(){return !game.solo&&game.role!=='warden'&&game.wardenStage<3;}
function cleanPlace(s,d){s=String(s||'').trim();return(/^[A-Za-z0-9+\/]{14,}={0,2}$/.test(s)||!/^[\p{L}\p{N} ,.'()\-]{1,40}$/u.test(s))?d:s;}
function dispTitle(o){return game.solo?o.title.replace('Warden verifies','Sensor confirms'):o.title.replace('Warden verifies pileup risk','Pass the warden checkpoint');}
function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
  return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function on(id,fn){var e=$(id);if(e)e.addEventListener('click',fn);}
function headsUp(msg){var e=$('heads-up');if(!e)return;$('hu-text').textContent=msg;e.hidden=false;
  clearTimeout(headsUp._t);headsUp._t=setTimeout(function(){e.hidden=true;},3400);}
function beep(freq,dur,type){
  try{
    if(!game.audio)game.audio=new (window.AudioContext||window.webkitAudioContext)();
    /* A partner-synced start creates the context without a user gesture,
       so it starts suspended; resume on later beeps (button taps are
       gestures) or that device stays silent for the whole drill.
       iOS Safari also parks the context in 'interrupted' after a phone
       call / Siri / app switch — checking only 'suspended' left that
       device silent for the rest of the drill. Resume from any
       non-running state, and catch the promise: a resume the browser
       refuses (no gesture yet) otherwise surfaces as an unhandled
       rejection on every beep. */
    if(game.audio.state!=='running'&&game.audio.resume){
      var rp=game.audio.resume();if(rp&&rp.catch)rp.catch(function(){});}
    var o=game.audio.createOscillator(),g=game.audio.createGain();
    o.type=type||'sine';o.frequency.value=freq;g.gain.value=0.07;
    o.connect(g);g.connect(game.audio.destination);o.start();
    g.gain.exponentialRampToValueAtTime(0.001,game.audio.currentTime+(dur||0.16));
    o.stop(game.audio.currentTime+(dur||0.16));
  }catch(e){}
}
/* Wake Lock is auto-released by the browser when the tab hides (phone
   call / app switch), so a lock taken at drill start does not survive
   returning to the drill — the screen could then sleep mid-game. Track
   the sentinel, re-acquire on visibility return while playing, and
   release at drill end/stop so the landing page does not stay awake. */
var wakeSentinel=null,wakeWanted=false,wakePending=false;
function requestWakeLock(){wakeWanted=true;
  /* Guard the pending request too: startGame, a fullscreen tap and a
     visibility return can all call this before the first request
     resolves, and each extra sentinel overwrote wakeSentinel — the
     overwritten lock was never released, so the landing page stayed
     awake after the drill ended. */
  if(!navigator.wakeLock||wakeSentinel||wakePending)return;
  wakePending=true;
  navigator.wakeLock.request('screen').then(function(s){
    wakePending=false;
    if(!wakeWanted){if(s.release)s.release().catch(function(){});return;}
    wakeSentinel=s;
    s.addEventListener('release',function(){
      if(wakeSentinel===s)wakeSentinel=null;});
  }).catch(function(){wakePending=false;});}
function releaseWakeLock(){wakeWanted=false;
  if(wakeSentinel){var s=wakeSentinel;wakeSentinel=null;
    if(s.release)s.release().catch(function(){});}}
function showOverlay(eyebrow,title,body,mainText,mainFn,altText,altFn){
  var ov=$('overlay');$('ov-eyebrow').textContent=eyebrow;$('ov-title').textContent=title;
  $('ov-body').innerHTML=body;$('ov-main').textContent=mainText;
  /* Blur after click: a focused-but-hidden overlay button would otherwise
     re-fire on Enter/Space mid-drill (e.g. Start restarting the drill). */
  $('ov-main').onclick=function(){this.blur();ov.hidden=true;if(mainFn)mainFn();};
  if(altText){$('ov-alt').hidden=false;$('ov-alt').textContent=altText;
    $('ov-alt').onclick=function(){this.blur();ov.hidden=true;if(altFn)altFn();};}
  else $('ov-alt').hidden=true;
  ov.hidden=false;
  /* Move focus into the dialog: keyboard/screen-reader users otherwise
     stay on the button behind the overlay (lobby room code, briefing,
     debrief score never announced, Tab wandering the page behind).
     Focus the container, not the main button, so a stray Space/Enter
     cannot activate it (e.g. advancing the lobby before the partner
     joins); Tab then reaches the buttons. */
  try{ov.focus({preventScroll:true});}catch(e){ov.focus();}
}
/* The overlay is modal (lobby, briefing, pause, debrief), but focus
   alone did not keep keyboard users inside it: Tab from Resume /
   Partner joined / Play again wandered to the drive-pad, fullscreen
   and Start buttons behind the overlay, which could be activated
   mid-pause or mid-lobby. Trap Tab within the visible overlay
   controls (share-link field and Copy button included). */
(function(){var ov=$('overlay');if(!ov)return;
  ov.addEventListener('keydown',function(e){
    if(e.key!=='Tab'||ov.hidden)return;
    var focusables=Array.prototype.filter.call(
      ov.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])'),
      function(el){return !el.hidden&&el.offsetParent!==null;});
    if(!focusables.length){e.preventDefault();return;}
    var first=focusables[0],last=focusables[focusables.length-1];
    if(e.shiftKey&&(document.activeElement===first||document.activeElement===ov)){
      e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){
      e.preventDefault();first.focus();}
  });})();
function stopDrill(){if(!game.playing){restoreBaseRoute();return;}releaseWakeLock();game.playing=false;game._viewPicked=false;game.paused=false;game.counting=false;
  clearInterval(game._cdTimer);game.keys={};game.padKeys={};game.joyKeys={};game.swipeKeys={};game._joySpot=null;game._pauseStartedAt=0;document.body.classList.remove('playing');document.body.classList.remove('warden');document.body.classList.remove('debrief');requestAnimationFrame(resize);
  /* a restart/stop during the 3-2-1 countdown must not leave the frozen
     giant countdown number (or gesture hint) over the scene/briefing */
  var cdEl=$('countdown');if(cdEl)cdEl.hidden=true;
  var ghEl=$('gesture-hint');if(ghEl)ghEl.hidden=true;
  var spEl=$('start-prompt');if(spEl)spEl.hidden=false; /* guide back to Start (overlay covers it meanwhile) */
  /* Warden top-down clears fog (far 420) and the idle-orbit branch never
     restores it: stopping/restarting from the warden view left the
     briefing/idle scene with no fog at all. Reset like endGame does. */
  scene.fog.near=9;scene.fog.far=34;
  el.style.touchAction='pan-y';marker.visible=false;pillar.visible=false;guideArrow.visible=false;
  restoreBaseRoute();clearGroup(condGroup);}
/* Leaving a two-player room (solo, new lobby, joining another room)
   never told the partner: they waited in the lobby/joined screen or
   played the drill alone with no driver state ever arriving. Notify
   the room first; the partner gets a clear overlay instead of silence.
   Debrief exits notify too: the partner may already have tapped Play
   again into the briefing, and starting from there with nobody on the
   other device strands them (the receiver defers the overlay until
   Play again if their debrief is still on screen). Not when nobody
   has joined yet (driver waiting alone in their own lobby).
   wasPlaying covers goGame, which stops the drill before openLobby. */
function leaveRoomNotify(wasPlaying){
  if(!game.code||game.solo)return;
  if(!game.playing&&!wasPlaying&&!game._inDebrief&&game.role!=='warden'&&
     game._wardenJoinedFor!==game.code)return;
  if(window.DhundhRealtime)DhundhRealtime.send({type:'left',role:game.role});
}
function navToken(){game._navId=(game._navId||0)+1;return game._navId;}
function openLobby(keepCode,keepRoute){navToken();var wasPlaying=game.playing||game._wasPlaying;stopDrill();
  /* Practice-this-route with Warden (and Back-to-lobby on that route)
     must not reset to the standard road: the warden is sent this
     generated shape and watches the same route top-down. A generic
     Start-2-player tap still resets to the standard route. */
  if(!(keepRoute===true||(keepCode===true&&customRoute)))resetRoute();
  /* Back-to-lobby from briefing must keep the same room code, or the
     partner is left waiting in the old room. Only an explicit true
     reuses it (click handlers pass an event object, not true). */
  if(!(keepCode===true&&game.code)){
    leaveRoomNotify(wasPlaying);game._wasPlaying=false;game._inDebrief=false;
    var A='ABCDEFGHJKMNPQRSTUVWXYZ23456789';game.code='';
    var _r=new Uint32Array(5);(window.crypto||{}).getRandomValues?crypto.getRandomValues(_r):_r.forEach(function(_,j){_r[j]=Math.random()*4294967296;});for(var i=0;i<5;i++)game.code+=A[_r[i]%A.length];
    /* new room: pending warden/control queued in the old room must not
       apply to this drill (same leak class as the solo-briefing fix) */
    game._pendingWarden=0;game._pendingControl=null;game._pendingPause=false;game._partnerLeft='';
    game._wardenJoinedFor='';}
  showOverlay('Drill lobby · 2 seats','Room '+game.code,
   (customRoute?'<p><b>Your real route:</b> '+escHtml(customRoute.from)+' → '+
     escHtml(customRoute.to)+' — Warden sees this same route top-down.</p>':'')+
   '<p><span class="room-code">'+game.code+'</span></p>'+
   '<p><b>Other person joins like this:</b> open this same link on phone/laptop, tap '+
   '<b>Join with a code</b>, type <b>'+game.code+'</b> — they become Warden, you stay Driver.</p>'+
   (/^https?:$/.test(location.protocol)
     /* Copyable field + Copy/Share buttons, not plain text: long-press
        selecting a long URL on a phone is fiddly (CampusEvac lobby has
        COPY LINK and SHARE), and a tappable link here would join this
        same tab as Warden. Share sends the link straight to WhatsApp
        etc. instead of copy-switch-app-paste. */
     ?'<p>Send partner this link — opens directly as Warden:<br>'+
       '<input id="share-link" readonly aria-label="Partner join link" value="'+
       location.origin+location.pathname+'?room='+game.code+'"> '+
       '<button type="button" class="btn" id="copy-link">Copy link</button> '+
       '<button type="button" class="btn" id="share-btn">Share</button> '+
       '<span id="copy-msg" role="status"></span></p>'
     :'<p>On live site, partner opens the app link and types this code.</p>')+
   /* Back-to-lobby for the same room must keep the 2/2 confirmation:
      in local BroadcastChannel mode there is no API poll and the warden
      does not re-announce, so re-rendering 1/2 stuck there forever. */
   (game._wardenJoinedFor===game.code
     ?'<p id="lobby-seats"><b>✅ 2/2 SEATS — Warden joined, READY</b></p>'+
      '<p>Driver: YOU · Warden: <span id="lobby-warden">joined ✓</span></p>'
     :'<p id="lobby-seats"><b>1/2 SEATS — waiting for Warden…</b></p>'+
      '<p>Driver: YOU · Warden: <span id="lobby-warden">waiting</span></p>'),
   'Partner joined — briefing',function(){game.solo=false;showBriefing();},
   'Practice solo',function(){leaveRoomNotify();game.solo=true;game.role='driver';game.code='';showBriefing();});
  game.role='driver';game.solo=false;syncModeButtons();
  function copyJoinLink(){
    var inp=$('share-link'),msg=$('copy-msg');if(!inp)return;
    function done(ok){if(msg)msg.textContent=ok?'Copied \u2713 send it to your partner':'Select the link and copy it';}
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(inp.value).then(function(){done(true);},
        function(){inp.focus();inp.select();done(false);});
    }else{inp.focus();inp.select();
      var ok=false;try{ok=document.execCommand('copy');}catch(e){}
      done(ok);}}
  on('copy-link',copyJoinLink);
  on('share-btn',function(){
    var inp=$('share-link'),msg=$('copy-msg');if(!inp)return;
    if(navigator.share){
      navigator.share({title:'DhundhSafe drill',
        text:'Join my DhundhSafe fog drill as Warden — room '+game.code,
        url:inp.value}).then(function(){
          if(msg)msg.textContent='Shared \u2713 partner taps the link to join';
        },function(e){
          /* User closing the share sheet is not an error to report;
             a real share failure falls back to copying the link. */
          if(e&&e.name==='AbortError')return;
          copyJoinLink();});
    }else copyJoinLink();});
  var lobbyCode=game.code,pollBase,wardenShown=false;
  /* Poll the room: shows 'Warden joined' AND is the safety net that pulls the
     driver into the drill if the warden's realtime 'start' message is missed.
     pollBase = the room's startedAt when this lobby opened; a different
     startedAt with status 'playing' means the warden started a new drill. */
  function lobbyPoll(){
    if(game.playing||game.solo||game.code!==lobbyCode||game.role!=='driver'){clearInterval(game._lobbyPoll);return;}
    if(!window.DHUNDH_API_URL||game._pollBusy)return; /* no overlapping polls */
    game._pollBusy=true;
    var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
    var abortTimer=ctl?setTimeout(function(){ctl.abort();},4000):null;
    fetch(window.DHUNDH_API_URL+'/api/rooms/'+game.code,ctl?{signal:ctl.signal}:undefined)
     .then(function(r){return r.json();})
     .then(function(data){
       if(game.code!==lobbyCode)return; /* left this lobby while poll was in flight */
       var room=data&&data.room?data.room:data;
       if(!room)return;
       if(pollBase===undefined)pollBase=room.startedAt||0;
       if(room.seats&&room.seats.warden&&!wardenShown){wardenShown=true;
         game._wardenJoinedFor=lobbyCode;sendRouteToWarden();
         var a=$('lobby-seats'),b=$('lobby-warden');
         if(a)a.innerHTML='<b>✅ 2/2 SEATS — Warden joined, READY</b>';
         if(b)b.textContent='joined ✓';}
       if(room.status==='playing'&&room.startedAt&&room.startedAt!==pollBase&&
          !game.playing&&!game.solo&&game.role==='driver'){
         clearInterval(game._lobbyPoll);game._remoteStart=true;$('overlay').hidden=true;startGame();}})
     .then(function(){if(abortTimer)clearTimeout(abortTimer);game._pollBusy=false;},
       function(){if(abortTimer)clearTimeout(abortTimer);game._pollBusy=false;});}
  roomCall('/api/rooms',{code:lobbyCode}).then(function(){
    return roomCall('/api/rooms/'+lobbyCode+'/join',{role:'searcher',name:seatName('driver')});})
   .then(lobbyPoll); /* first reading = baseline */
  connectRealtime();
  clearInterval(game._lobbyPoll);
  game._lobbyPoll=setInterval(lobbyPoll,2000);
}
function showBriefing(){navToken();game._inDebrief=false;if(game.solo||game.role==='warden')clearInterval(game._lobbyPoll);syncModeButtons();
  /* Generic solo / two-player always uses the standard route; only
     'Practice this route' (and Play again on it) keeps a real-route
     shape. */
  if(customRoute&&!game._keepCustomRoute&&!(!game.solo&&game.code))resetRoute();
  game._keepCustomRoute=false;
  if(game.solo){/* leave the old room now, not at drill start: partner
     ended/restart messages must not hijack the solo briefing, and
     pending warden/control from that room must not apply solo */
    game._pendingWarden=0;game._pendingControl=null;
    if(window.DhundhRealtime&&DhundhRealtime.disconnect)DhundhRealtime.disconnect();}
  showOverlay('Briefing · listen first','Beat the fog.',
   (customRoute?'<p><b>Your real route:</b> '+escHtml(customRoute.from)+' → '+escHtml(customRoute.to)+
     (customRoute.distanceKm?' · '+customRoute.distanceKm+' km':'')+
     '. The road shape and turns come from your actual route.</p>':'')+
   '<ol><li>Hazard lights ON</li><li>Low beam + defogger (snow)</li><li>Fog sensor report</li><li>Warden verifies pileup</li><li>Join convoy, 8s gap</li><li>Black-ice gentle brake</li><li>Safe stay: dhaba shelter</li></ol>'+
   '<p><b>Why these 7 tasks on every route?</b> They are driver safety <b>actions</b> you do on ANY foggy road — hazard lights, low beam, report, warden verify, convoy gap, gentle brake, safe stay. They are not places that must exist on your route; the zones are practice points along it.</p>'+
   '<p>🌫️ <b>Simulated fog practice</b> — fog is simulated for training even if your route is clear/hot today, so you are ready when fog comes.</p>'+
   '<p>🛡️ <b>Why a Warden?</b> '+(game.solo?'Solo: you see the route; AI warden verifies the pileup at Task 4 and sends the safe route (+10s).':'Driver in fog cannot see the safe route. Warden sees the whole route top-down, observes live sensors + driver reports (hazards light up on the map), verifies them, reroutes if the route crosses a hazard, then approves — only then the route appears for the driver (+10s). Limit / warning / convoy alerts reach the driver instantly.')+'</p>'+
   '<p>👁 <b>Driver / Warden view:</b> tap the <b>Warden view</b> button in the drill (or press V) '+
   'for the top-down traffic-control view of this same route; tap again for Driver view.</p>'+
   '<p>'+(IS_TOUCH
     ?(game.solo?'SOLO: joystick drive, AI warden verifies. Big E button = task, turn sideways for full screen.'
       :'TWO PARTICIPANTS: driver joystick + big E · warden tap panel. Turn sideways for full screen.')
     :(game.solo?'SOLO: you drive (WASD), AI warden verifies.'
       :'TWO PARTICIPANTS: WASD driver · Warden panel + arrows')+
      ' · E use · Shift speed · Space horn · V camera · P pause.')+'</p>',
   'Start drill',startGame,
   game.solo?'Close':'Back to lobby',
   /* Solo Close must leave fullscreen too: the stage is the fullscreen
      element, so closing into it strands the user on the idle scene
      with the Start buttons (outside the stage) unreachable. */
   game.solo?exitFs:function(){
     if(game.role==='warden'){
       showOverlay('Joined room '+game.code,'You are the Warden.',
        '<p>Same live road as your partner. Top-down: Observe → Verify → Send route, speed limit, warning, convoy.</p>',
        'Start drill',startGame,'Briefing',showBriefing);
     }else openLobby(true);});
}
/* ================= WARDEN: live conditions -> scan -> verify -> reroute -> approve =================
   The live fog app's sensors + driver reports (and the warden's own Verify /
   Reject decisions on them) are mapped onto the 7 legs of the drill route by
   DhundhConditions (conditions.js). Blocking hazards show on the warden's
   top-down map, and the warden cannot approve a route that still crosses one:
   they must Reroute (or, where no bypass road exists, set a Convoy). */
var COND=window.DhundhConditions;
var wBtns=['w-observe','w-verify','w-route'].map($);
var DEMO_REPORTS=[
  {id:'seed-km42',km:42,visibility:20,hazard:'dense-fog',note:'River bridge, near zero visibility',at:Date.now()-600000,status:'verified',verifiedBy:'sensor network'},
  {id:'seed-km67',km:67,visibility:55,hazard:'stopped-vehicle',note:'Truck on shoulder, hazards on',at:Date.now()-300000,status:'verified',verifiedBy:'sensor network'}];
game._demoVerdict={};game.issues=[];game.pending=[];game.cond=null;game._condReports=[];game._wTab='route';
function fetchJson(path,opts){
  var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
  var t=ctl?setTimeout(function(){ctl.abort();},5000):null;
  var o=opts||{};if(ctl)o.signal=ctl.signal;
  return fetch((window.DHUNDH_API_URL||'')+path,o).then(function(r){
    return r.json().then(function(j){
      if(t)clearTimeout(t);
      if(!r.ok){var e=new Error(j&&j.error||'request failed');e.status=r.status;throw e;}
      return j;});
  },function(e){if(t)clearTimeout(t);throw e;});
}
function demoData(){
  var reps=DEMO_REPORTS.map(function(r){
    var c=Object.assign({},r),v=game._demoVerdict[r.id];
    if(v==='verified'){c.status='verified';c.verifiedBy='warden';}
    else if(v==='rejected'){c.status='rejected';c.verifiedBy='warden';}
    return c;});
  return{reports:reps,sensors:COND.DEFAULT_SENSORS,source:'demo'};
}
/* Live API first; if unreachable the drill still runs on the built-in demo
   scenario (clearly labelled) instead of stalling. */
function loadConditions(){
  return Promise.all([fetchJson('/api/reports'),fetchJson('/api/dashboard')]).then(function(r){
    if(!r[0]||!Array.isArray(r[0].reports)||!r[1]||!Array.isArray(r[1].sensors)||!r[1].sensors.length)
      throw new Error('bad shape');
    return{reports:r[0].reports,sensors:r[1].sensors,source:'live'};
  }).catch(function(){return demoData();});
}
function hazShort(h){return({'dense-fog':'FOG','stopped-vehicle':'STOPPED VEHICLE','pileup':'PILEUP','black-ice':'BLACK ICE','low-visibility':'LOW VIS','other':'HAZARD'})[h]||'HAZARD';}
function legName(i){return i===0?'Start → Z1':'Z'+i+' → '+(i===6?'Safe stay':'Z'+(i+1));}
function stdRoute(){return !customRoute||!!customRoute.baseStd;}
function unresolved(){return(game.issues||[]).filter(function(i){return !COND.issueAvoided(ROUTE,i);});}
function routeSafe(){return unresolved().length===0||!!game.mitigated;}
function condApply(d){
  game._condLoaded=true;game._condSource=d.source;game._condReports=d.reports||[];
  var c=COND.drillConditions(game._condReports,d.sensors,game.basePts||ROUTE.map(function(p){return p.slice();}));
  game.cond=c;game.issues=c.issues;game.pending=c.pending;
  var m=Infinity;c.legs.forEach(function(l){if(l.visibility!==null&&l.visibility<m)m=l.visibility;});
  game.baseVis=c.issues.length?c.issues[0].visibility:(isFinite(m)?m:60);
  placeTruckAtIssue();refreshCondOverlay();renderWardenUI(true);
}
function condRefresh(){var run=game._runId;
  return loadConditions().then(function(d){if(game._runId!==run||!game.playing)return;condApply(d);});}
/* the stopped vehicle stands where the worst verified hazard is */
function placeTruckAtIssue(){
  if(!game._condLoaded)return;
  var iss=game.issues&&game.issues[0],has=!!iss;
  truck.visible=has;tLabel.visible=has;
  if(!has)return;
  var bp=game.basePts||ROUTE,a=bp[iss.leg],b=bp[iss.leg+1];
  var dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
  truck.position.set(iss.pos[0]+dz/l*1.9,0.1,iss.pos[1]-dx/l*1.9);
  truck.rotation.y=Math.atan2(dx,dz);
  tLabel.position.set(truck.position.x,4.3,truck.position.z);
  hazard.position.set(truck.position.x,5.8,truck.position.z);
}
/* ---- top-down hazard overlay: what the warden "observes" ---- */
var condGroup=new THREE.Group();scene.add(condGroup);
function overlayOn(){return !!game.playing&&(game.solo||game.wardenStage>=1);}
function refreshCondOverlay(){
  clearGroup(condGroup);condGroup.visible=overlayOn();
  if(!overlayOn()||!game.cond)return;
  var bp=game.basePts||ROUTE,COL={blocked:0xef4444,caution:0xf59e0b};
  game.cond.legs.forEach(function(g,i){
    if(!COL[g.status])return;
    var a=bp[i],b=bp[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    var m=new THREE.Mesh(new THREE.BoxGeometry(6.6,0.05,len+1),
      new THREE.MeshBasicMaterial({color:COL[g.status],transparent:true,opacity:g.status==='blocked'?0.42:0.24,depthWrite:false}));
    m.position.set((a[0]+b[0])/2,0.32,(a[1]+b[1])/2);m.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);condGroup.add(m);});
  function ring(pos,r,color,op){
    var q=new THREE.Mesh(new THREE.TorusGeometry(r,0.22,10,40),new THREE.MeshBasicMaterial({color:color,transparent:true,opacity:op}));
    q.rotation.x=Math.PI/2;q.position.set(pos[0],0.45,pos[1]);condGroup.add(q);}
  game.issues.forEach(function(iss){
    var ok=COND.issueAvoided(ROUTE,iss);
    ring(iss.pos,3.4,ok?0x22c55e:0xef4444,0.9);
    var fog=new THREE.Mesh(new THREE.CircleGeometry(8,32),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:ok?0.1:0.26,depthWrite:false}));
    fog.rotation.x=-Math.PI/2;fog.position.set(iss.pos[0],0.4,iss.pos[1]);condGroup.add(fog);
    var l=label((ok?'✓ AVOIDED · ':'⚠ ')+'KM '+iss.km+' · '+iss.visibility+'m '+hazShort(iss.hazard),ok?'#86efac':'#fca5a5');
    l.position.set(iss.pos[0],5.2,iss.pos[1]);l.scale.set(8.4,1.84,1);condGroup.add(l);});
  game.pending.forEach(function(p){
    if(!p.pos)return;ring(p.pos,2.6,0xfbbf24,0.8);
    var l=label('? KM '+p.km+' · '+p.visibility+'m unverified','#fde68a');
    l.position.set(p.pos[0],4.2,p.pos[1]);l.scale.set(7.6,1.66,1);condGroup.add(l);});
}
/* ---- panel rendering (signature-gated: safe to call every frame) ---- */
function wardenAlertText(st,loaded,un){
  if(!loaded)return'● LOADING LIVE SENSORS + DRIVER REPORTS…';
  var n=(game.issues||[]).length,w=game.issues[0];
  if(st===0)return n?'● '+n+' HAZARD'+(n>1?'S':'')+' ON THE ROUTE — OBSERVE':'● NO BLOCKING HAZARD REPORTED — OBSERVE';
  if(st===1)return n?'● SCANNED: KM '+w.km+' · '+w.visibility+' m '+hazShort(w.hazard)+(n>1?' +'+(n-1)+' MORE':'')+' — VERIFY':'● SCANNED: ROUTE LOOKS CLEAR — VERIFY';
  if(st===2)return(un.length&&!game.mitigated)?'● ROUTE CROSSES '+un.length+' HAZARD'+(un.length>1?'S':'')+' — REROUTE FIRST':'● ROUTE IS SAFE — APPROVE AND SEND';
  return'● SAFE ROUTE SENT — DRIVER GUIDED';
}
function wardenReadText(st,loaded,un){
  if(game._wTab==='control'&&st<3)return'Limit, Warning and Convoy unlock once you approve the route.';
  if(!loaded)return'Loading live fog sensors and driver reports for the whole route…';
  if(st===0)return'STEP 1 OBSERVE: pull the live sensors + driver reports. The driver is ON HOLD until you approve.';
  if(st===1)return'STEP 2 VERIFY: check each flagged hazard on the map. Unverified driver reports can be verified or rejected in the Reports tab.';
  if(st===2){
    if(un.length&&!game.mitigated)return game._noBypass
      ?'No bypass road for '+un.length+' hazard'+(un.length>1?'s':'')+'. Use Convoy (25 km/h, 8 s gap), then approve.'
      :'The planned route still crosses '+un.length+' hazard'+(un.length>1?'s':'')+'. Reroute so the driver gets a safe road, then approve.';
    return'Route is clear of hazards. Approve to release the driver with the route and map.';}
  return'Approved. The driver is released. Guide them with Limit, Warning and Convoy.';
}
function scanHtml(st,loaded){
  if(!loaded)return'<li class="muted">Loading live conditions…</li>';
  if(st<1)return'<li class="muted">Press <b>Observe</b> to read the live fog sensors and driver reports for every stretch of the route. Hazards then light up on the map.</li>';
  var rows=game.cond.legs.filter(function(g){return g.status!=='nodata'||g.pending;}).map(function(g){
    var iss=(game.issues||[]).filter(function(i){return i.leg===g.leg;})[0];
    var chip=g.status==='blocked'?(iss&&COND.issueAvoided(ROUTE,iss)?'BYPASSED':'BLOCKED'):g.status==='caution'?'CAUTION':g.status==='clear'?'CLEAR':'NO DATA';
    var cls=chip==='BYPASSED'?'ok':g.status;
    var sub=iss?'Verified by '+escHtml(iss.verifiedBy)+(g.pending?' · '+g.pending+' unverified':''):(g.pending?g.pending+' unverified report'+(g.pending>1?'s':''):'');
    return'<li class="s-'+cls+'"><span class="s-leg">'+legName(g.leg)+' <small>'+g.label+'</small></span>'+
      '<span class="s-val">'+(g.visibility!==null?g.visibility+' m':'—')+(g.hazard&&g.status!=='clear'?' · '+hazShort(g.hazard):'')+'</span>'+
      '<span class="s-chip">'+chip+'</span>'+(sub?'<small class="s-sub">'+sub+'</small>':'')+'</li>';});
  if(!rows.length)rows=['<li class="muted">No sensor or report data on this route.</li>'];
  rows.push('<li class="muted">Data: '+(game._condSource==='demo'?'offline demo scenario':'live fog app')+'</li>');
  return rows.join('');
}
/* A rejected report stays visible ONLY during its 10 s undo window, then it is
   dropped from the list. Everything else on the list is verified/unverified. */
game._undo={};
function undoLeft(id){var u=game._undo[id];return u?Math.ceil((u.until-Date.now())/1000):0;}
function undoTick(){
  var now=Date.now(),any=false;
  Object.keys(game._undo).forEach(function(k){if(game._undo[k].until<=now)delete game._undo[k];else any=true;});
  renderWardenUI(true);
  if(!any){clearInterval(game._undoTimer);game._undoTimer=0;}}
function undoStart(id){game._undo[id]={until:Date.now()+10000};
  if(!game._undoTimer)game._undoTimer=setInterval(undoTick,1000);}
function undoClear(id){delete game._undo[id];}
function visibleReports(){
  return(game._condReports||[]).filter(function(r){return r.status!=='rejected'||undoLeft(r.id)>0;});}
function reportsHtml(){
  var reps=visibleReports().slice(0,8);
  if(!reps.length)return'<li class="muted">No driver reports on this route.</li>';
  return reps.map(function(r){
    var cls=r.status==='verified'?'ver':r.status==='rejected'?'rej':'unv';
    var by=r.status==='verified'?(r.verifiedBy==='warden'?'✔ Accepted by warden':'✔ Verified · '+escHtml(r.verifiedBy||'')):r.status==='rejected'?'✖ Rejected · removing in '+undoLeft(r.id)+'s':'Unverified — needs a warden';
    var acts='';
    if(r.id){var id=escHtml(r.id);
      var accept='<button type="button" data-id="'+id+'" data-v="verified">✔ Accept</button>',
          reject='<button type="button" class="no" data-id="'+id+'" data-v="rejected">✖ Reject</button>';
      if(r.status==='unverified')acts=accept+reject;
      else if(r.status==='verified')acts=(r.verifiedBy==='warden'?'':accept)+reject;
      else acts='<button type="button" data-id="'+id+'" data-v="clear">↺ Undo ('+undoLeft(r.id)+'s)</button>';}
    return'<li class="rep '+cls+'"><div class="rep-main"><b>KM '+escHtml(r.km)+' · '+escHtml(r.visibility)+' m · '+escHtml(r.hazard)+'</b>'+
      '<small>'+by+' · '+legName(COND.kmToLeg(r.km).leg)+(r.note?' · '+escHtml(r.note):'')+'</small></div>'+
      '<div class="rep-act">'+acts+'</div></li>';}).join('');
}
function renderWardenUI(force){
  if(!$('w-scan'))return;
  var st=game.wardenStage,loaded=!!game._condLoaded,un=unresolved();
  var sig=[st,loaded?1:0,(game.issues||[]).map(function(i){return i.id+(COND.issueAvoided(ROUTE,i)?'a':'b');}).join(','),
    (game.pending||[]).length,game.mitigated?1:0,game._noBypass?1:0,game._wTab,
    visibleReports().map(function(r){return r.id+r.status+r.verifiedBy+(r.status==='rejected'?undoLeft(r.id):'');}).join(',')].join('|');
  if(!force&&sig===renderWardenUI._sig)return;renderWardenUI._sig=sig;
  [1,2,3].forEach(function(n){var e=$('ws'+n);if(e)e.className=st>=n?'done':st===n-1?'active':'';});
  var al=$('w-alert');if(al)al.textContent=wardenAlertText(st,loaded,un);
  var rd=$('w-read');if(rd)rd.textContent=wardenReadText(st,loaded,un);
  $('w-scan').innerHTML=scanHtml(st,loaded);
  $('w-reports').innerHTML=reportsHtml();
  var unv=visibleReports().filter(function(r){return r.status==='unverified';}).length;
  var rc=$('w-rep-count');if(rc){rc.textContent=unv?String(unv):'';rc.hidden=!unv;}
  var bo=$('w-observe'),bv=$('w-verify'),br=$('w-reroute'),bg=$('w-route');
  bo.disabled=!(loaded&&st===0);bo.classList.toggle('done',st>=1);
  bv.disabled=st!==1;bv.classList.toggle('done',st>=2);
  bg.disabled=!(st===2&&routeSafe());bg.classList.toggle('done',st>=3);
  /* Reroute button: the warden's answer to "the route has an issue" */
  var needs=un.length>0&&!game.mitigated;
  if(st<1){br.textContent='↻ Reroute';br.disabled=true;}
  else if(st>=3){br.textContent=game._rerouted?'✓ Rerouted':'↻ Reroute';br.disabled=true;}
  else if(game.mitigated){br.textContent='✓ Convoy set';br.disabled=true;}
  else if(needs&&game._noBypass){br.textContent='🚗 Convoy instead';br.disabled=false;}
  else if(needs){br.textContent='↻ Reroute';br.disabled=false;}
  else{br.textContent=(game.issues||[]).length?'✓ Rerouted':'✓ Route clear';br.disabled=true;}
  br.classList.toggle('done',!needs&&st>=1&&st<3||st>=3&&!!game._rerouted);
  br.classList.toggle('pulse',needs&&st>=1&&st<3);
}
function setWTab(n){
  game._wTab=n;
  ['route','reports','control'].forEach(function(t){
    var pane=$('wp-'+t),tab=$('wt-'+t);if(pane)pane.hidden=t!==n;
    if(tab)tab.setAttribute('aria-selected',t===n?'true':'false');});
  renderWardenUI(true);
}
function wardenReset(){
  game.wardenStage=0;game.mitigated=false;game._noBypass=false;game._condLoaded=false;
  game.issues=[];game.pending=[];game.cond=null;game._condReports=[];
  game._undo={};clearInterval(game._undoTimer);game._undoTimer=0;
  truck.visible=true;tLabel.visible=true;clearGroup(condGroup);
  var pn=$('warden-panel');if(pn)pn.classList.remove('collapsed');
  var cb=$('w-collapse');if(cb)cb.setAttribute('aria-expanded','true');
  setWTab('route');
}
/* a drill must start from the original route: a previous warden reroute is undone */
function restoreBaseRoute(){
  if(!game._rerouted||!game._baseRoute)return;
  var b=game._baseRoute;game._rerouted=false;game._baseRoute=null;
  applyRoute(b.points,b.info);
}
function compactIssues(){
  return(game.issues||[]).map(function(i){
    return{id:i.id,leg:i.leg,t:i.t,km:i.km,visibility:i.visibility,hazard:i.hazard,label:i.label,
      verifiedBy:i.verifiedBy,pos:i.pos};});
}
/* Apply a new 8-point route (own press or the warden's message). The driver is
   still on hold at the start, so resetting its position is safe. */
function applyRerouteLocal(points,broadcast,noBonus){
  if(!game._rerouted)game._baseRoute={points:ROUTE.map(function(p){return[p[0],p[1]];}),info:customRoute};
  var info=customRoute?Object.assign({},customRoute):{from:'Start',to:'Safe stay',distanceKm:null,turns:[],baseStd:true};
  info.rerouted=true;
  applyRoute(points.map(function(p){return[p[0],p[1]];}),info);
  game._rerouted=true;
  if(!noBonus){game.endsAt+=8000;game._bonusMs=(game._bonusMs||0)+8000;game._routeAt=Date.now();
    if(game.paused&&!game.counting&&game.pauseLeft)game.pauseLeft+=8000;}
  refreshCondOverlay();renderWardenUI(true);
  if(broadcast&&!game.solo){
    if(window.DhundhRealtime)DhundhRealtime.send({type:'warden',action:'reroute',
      points:points.map(function(p){return[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10];}),issues:compactIssues()});
    if(game.code)roomCall('/api/rooms/'+game.code+'/warden',{action:'reroute'});}
}
function applyRemoteReroute(msg){
  if(game.role==='warden'&&!game.solo)return;
  if(!game.playing||game.wardenStage>=3||!Array.isArray(msg.points)||msg.points.length!==8)return;
  var pts=[];
  for(var i=0;i<8;i++){var p=msg.points[i];
    if(!Array.isArray(p)||!isFinite(p[0])||!isFinite(p[1])||Math.abs(p[0])>70||Math.abs(p[1])>25)return;
    pts.push([Number(p[0]),Number(p[1])]);}
  if(Array.isArray(msg.issues)){
    game.issues=msg.issues.slice(0,4).filter(function(q){return q&&Array.isArray(q.pos)&&isFinite(q.pos[0])&&isFinite(q.pos[1])&&isFinite(q.leg);})
      .map(function(q){return{id:String(q.id),leg:Math.max(0,Math.min(6,q.leg|0)),t:+q.t||0.5,km:+q.km,visibility:+q.visibility,
        hazard:String(q.hazard),label:String(q.label||''),verifiedBy:String(q.verifiedBy||''),pos:[+q.pos[0],+q.pos[1]],reportId:null,sources:[]};});
    game._condLoaded=true;placeTruckAtIssue();}
  applyRerouteLocal(pts,false);
  headsUp('↻ Warden rerouted you around a reported hazard. +8s');
}
function wardenReroute(){
  if(game.wardenStage<1||game.wardenStage>=3||!game._condLoaded)return;
  var un=unresolved();if(!un.length||game.mitigated)return;
  if(game._noBypass){                       /* no road to bypass on: slow the convoy instead */
    game.mitigated=true;applyWardenControl('convoy',null,false,true);
    headsUp('🚗 Convoy set: 25 km/h, 8 s gap, through the hazard');renderWardenUI(true);return;}
  var res=COND.rerouteAround(ROUTE,game.issues,{grid:stdRoute()?COND.GRID:null});
  if(!res.changed){game._noBypass=true;headsUp('⚠ No safe bypass road here. Use Convoy instead.');renderWardenUI(true);return;}
  applyRerouteLocal(res.points,true);
  if(unresolved().length){game._noBypass=true;
    headsUp('↻ Rerouted, but '+unresolved().length+' hazard(s) have no bypass. Use Convoy for those.');}
  else headsUp('↻ Rerouted around the hazard. Detour time +8s');
  renderWardenUI(true);
}
function wardenDo(i,remote){
  if(!game.playing){game._pendingWarden=Math.max(game._pendingWarden||0,i+1);
    if(!remote&&!game.solo&&game.code){
      var pact=['observe','verify','route'][i];
      if(window.DhundhRealtime)DhundhRealtime.send({type:'warden',action:pact});
      roomCall('/api/rooms/'+game.code+'/warden',{action:pact});}
    return;}
  if(game.wardenStage!==i)return;
  /* the safety gate: no approving a route that still crosses a hazard */
  if(i===2&&!game.solo&&!remote&&!routeSafe()){headsUp('Reroute around the hazard first (or set a Convoy)');return;}
  game.wardenStage++;
  if(i===0)refreshCondOverlay();
  if(i===2){
    game.endsAt+=10000;game._bonusMs=(game._bonusMs||0)+10000;game._routeAt=Date.now();if(game.paused&&!game.counting&&game.pauseLeft)game.pauseLeft+=10000;
    headsUp('✅ Warden approved the drill. Route and map are now visible. Follow the green arrows. +10s');applyRouteVisibility();
    scene.fog.near=14;scene.fog.far=46;
    /* not while paused: solo AI warden timers fire during a pause, and
       the task must not complete under the pause overlay; gameTick
       completes it on resume when the driver is still in the zone */
    if(game.step===3&&game.near&&!game.paused)completeStep();}
  if(!remote&&!game.solo&&game.code){
    var act=['observe','verify','route'][i];
    if(window.DhundhRealtime)DhundhRealtime.send({type:'warden',action:act});
    roomCall('/api/rooms/'+game.code+'/warden',{action:act});}
  renderWardenUI(true);
}
wBtns.forEach(function(b,i){if(b)b.addEventListener('click',function(){wardenDo(i);});});
on('w-reroute',wardenReroute);
on('w-refresh',function(){condRefresh();headsUp('↻ Reports refreshed');});
on('w-collapse',function(){
  var pn=$('warden-panel'),c=pn.classList.toggle('collapsed');
  $('w-collapse').setAttribute('aria-expanded',c?'false':'true');
  $('w-collapse').setAttribute('aria-label',c?'Expand warden panel':'Collapse warden panel');
  requestAnimationFrame(resize);});
['route','reports','control'].forEach(function(t){on('wt-'+t,function(){setWTab(t);});});
/* warden decision on a driver report: this is what makes it count (or not) */
function wardenDecide(id,verdict){
  var msg={verified:'✔ Report accepted',rejected:'✖ Report rejected — 10 s to undo',clear:'↺ Decision undone'}[verdict]+' — hazards updated';
  if(verdict==='rejected')undoStart(id);else undoClear(id);
  if(game._condSource==='demo'){
    if(verdict==='clear')delete game._demoVerdict[id];else game._demoVerdict[id]=verdict;
    condApply(demoData());headsUp(msg);return;}
  fetchJson('/api/reports/'+encodeURIComponent(id)+'/verify',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({verdict:verdict})})
    .then(function(){headsUp(msg);return condRefresh();})
    .catch(function(e){undoClear(id);headsUp('⚠ '+(e&&e.message||'could not save the decision'));});
}
var wRep=$('w-reports');
if(wRep)wRep.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('button[data-id]'):null;if(!b)return;
  wardenDecide(b.getAttribute('data-id'),b.getAttribute('data-v'));});
/* other devices (live app Warden mode) may change reports while the warden is deciding */
setInterval(function(){
  if(game.playing&&game.role==='warden'&&!game.solo&&game._condLoaded&&game.wardenStage<3&&!document.hidden)condRefresh();},12000);
/* the live app's Warden mode reads this to decide whether to show Verify/Reject */
window.DhundhWarden={active:function(){return game.role==='warden'&&!game.solo;}};
function applyWardenControl(action,value,remote,force){
  if(!remote&&!game.solo&&game.wardenStage<3&&!force){headsUp('Approve the route first: Observe, Verify, Approve');return;}

  if(action==='speed'&&[15,25,40,60].indexOf(Number(value))<0)return; /* malformed remote value must not poison speedLimit */
  if(!game.playing&&(action==='speed'||action==='convoy'||action==='warning')){
    game._pendingControl=game._pendingControl||{};game._pendingControl[action]=value||null;
    if(!remote&&!game.solo){if(window.DhundhRealtime)DhundhRealtime.send({type:'warden',action:action,value:value||null});
      if(!game.solo&&game.code)roomCall('/api/rooms/'+game.code+'/warden',{action:action,value:value||null});}
    return;}
  if(action==='speed'){game.speedLimit=Number(value)||25;game._limitSetAt=Date.now();
    headsUp('🚦 Warden speed limit: '+game.speedLimit+' km/h');beep(520,0.15);}
  if(action==='warning'){headsUp('⚠ Warden warning: stopped truck ahead, brake gently');beep(340,0.22,'square');}
  if(action==='convoy'){game.convoy=true;game.speedLimit=25;game._limitSetAt=Date.now();
    headsUp('🚗 Convoy formed: follow patrol, 25 km/h, 8s gap');beep(620,0.18);
}
  if(!remote){
    if(window.DhundhRealtime)DhundhRealtime.send({type:'warden',action:action,value:value||null});
    if(!game.solo&&game.code)roomCall('/api/rooms/'+game.code+'/warden',{action:action,value:value||null});
  }
}
on('w-speed',function(){applyWardenControl('speed',25);});
on('w-warn',function(){applyWardenControl('warning');});
on('w-convoy',function(){applyWardenControl('convoy');});
function connectRealtime(){
  if(!window.DhundhRealtime)return;
  DhundhRealtime.connect(game.code||'LOCAL',game.role||'driver',function(msg){
    if(!msg||msg.type==='connected')return;
    if(msg.type==='disconnected'){ /* WebSocket retries exhausted (or no
       BroadcastChannel for local mode): say so, or driver/warden
       silently desync / wait in the lobby forever */
      if(msg.reason==='no-broadcastchannel'){
        headsUp('⚠ This browser cannot sync two tabs — use the deployed link or a newer browser.');
        statusEl.textContent='⚠ Partner sync unavailable in this browser. Solo practice still works.';
      }else{
        headsUp('⚠ Connection to partner lost — check internet, then rejoin the room.');
        statusEl.textContent='⚠ Partner connection lost. Rejoin the room to sync again.';
      }
      return;}
    if(msg.type==='warden'){
      /* Warden actions are for the driver to apply; the warden already
         applied them locally when pressing, so a warden receiving one
         (spoofed/echoed) must not double-advance its stage. */
      if(game.role==='warden'&&!game.solo)return;
      /* Spotlight sync: the warden's spotlight only moved on the
         warden's screen; on the driver's device it sat frozen at the
         origin, so the driver never saw the pileup being marked.
         Apply the warden's position (clamped like driver state). */
      if(msg.action==='spot'){
        if(typeof msg.x==='number'&&isFinite(msg.x))
          spot.position.x=Math.max(-60,Math.min(60,msg.x));
        if(typeof msg.z==='number'&&isFinite(msg.z))
          spot.position.z=Math.max(-16,Math.min(16,msg.z));
        return;}
      if(msg.action==='reroute'){applyRemoteReroute(msg);return;}
      var wi=['observe','verify','route'].indexOf(msg.action);
      if(wi>=0)wardenDo(wi,true);else applyWardenControl(msg.action,msg.value,true);}
    if(msg.type==='route'){if(game.role==='warden'&&!game.solo)applySharedRoute(msg);return;}
    if(msg.type==='join'){game._wardenJoinedFor=game.code;sendRouteToWarden();
      var a=$('lobby-seats'),b=$('lobby-warden');
      if(a)a.innerHTML='<b>✅ 2/2 SEATS — Warden joined, READY</b>';
      if(b)b.textContent='joined ✓';headsUp('Warden joined ✓ 2/2 ready');}
    if(msg.type==='left'){ /* partner left for solo/a new room: say so
         instead of leaving this device waiting or playing alone.
         A debrief already on screen stands (result already shared),
         but remember the departure: Play again from that debrief must
         show the partner-left overlay, not a briefing for a room
         with nobody in it. */
      if(game.solo)return;
      if(game._inDebrief&&!game.playing){game._partnerLeft=game.code;return;}
      var leftCode=game.code;stopDrill();clearInterval(game._lobbyPoll);
      game._wardenJoinedFor='';game.code='';game._inDebrief=false;
      if(window.DhundhRealtime&&DhundhRealtime.disconnect)DhundhRealtime.disconnect();
      showOverlay('Partner left','Your partner left room '+leftCode+'.',
       '<p>The shared road is closed. Practice solo, or open a new room and share a fresh code.</p>',
       'Practice solo',function(){game.solo=true;game.role='driver';showBriefing();},
       'Open a new room',function(){openLobby();});
      headsUp('Partner left the room.');
      return;}
    if(msg.type==='start'){ /* synced start: partner tapped Start, same countdown/clock here.
         Works from the lobby AND the briefing: the driver is pulled into the
         drill (on hold) the moment the warden starts it. */
      if(msg.stamp&&msg.stamp===game._lastStartStamp)return; /* repeat of a start already handled */
      if(!game.playing&&!game.solo&&game.code){
        game._lastStartStamp=msg.stamp||0;game._remoteStart=true;
        clearInterval(game._lobbyPoll);$('overlay').hidden=true;startGame();}
      return;}
    if(msg.type==='pause'){setPaused(!!msg.paused,true);return;}
    if(msg.type==='restart'){
      /* Play-again race: both players tap Play again, one reaches the
         briefing and taps Start, then the partner's debrief restart
         lands and kills the fresh drill back to briefing. A restart
         sent from the debrief only syncs a partner who has not started
         yet; a restart from the pause overlay (sender was playing)
         still stops a drill in progress on both devices. */
      if(msg.fromDebrief&&game.playing)return;
      stopDrill();showBriefing();return;}
    if(msg.type==='state'){
      var fin=function(v){return typeof v==='number'&&isFinite(v);};
      if(game.role==='warden'&&fin(msg.x))game._driverSeen=true;
      if(fin(msg.x)&&fin(msg.z)&&game.role==='warden'&&!game.solo){
        /* clamp remote state to the map/HUD ranges: a malformed packet
           (x=1e9, calm=-50) must not fling the warden's car off-world
           or poison the safety score/debrief */
        driver.position.x=Math.max(-65,Math.min(65,msg.x));
        driver.position.z=Math.max(-20,Math.min(20,msg.z));
        if(fin(msg.heading)){game.heading=msg.heading;driver.rotation.y=msg.heading;}
        if(fin(msg.kmh))game.speedKmh=Math.max(0,Math.min(99,Math.round(msg.kmh)));
      if(fin(msg.calm))game.calm=Math.max(0,Math.min(100,msg.calm));
        /* A warden who joined/reconnected mid-drill started a fresh 60s
           clock in startGame, so their timer could hit TIME UP locally
           while the driver still had time. Adopt the driver's remaining
           time (and patrol position, which only the driver simulates). */
        if(fin(msg.endsInMs)){var remainMs=Math.max(0,Math.min(120000,msg.endsInMs));
          /* A state packet sent before the driver applied the warden's
             route carries no +10s bonus: adopting it right after the
             warden pressed Send route flickered the warden clock back
             10s (same echo race as the speed-limit guard below). */
          var curRemain=(game.paused&&!game.counting)?(game.pauseLeft||0)
            :Math.max(0,game.endsAt-Date.now());
          if(!(Date.now()-(game._routeAt||0)<2000&&remainMs<curRemain-2000)){
            game.endsAt=Date.now()+remainMs;
            if(game.paused&&!game.counting)game.pauseLeft=remainMs;}}
        if(fin(msg.patrolX)){patrol.position.x=Math.max(-65,Math.min(65,msg.patrolX));
          if(fin(msg.patrolHeading))patrol.rotation.y=msg.patrolHeading;}}
      /* A warden who rejoined mid-drill starts at stage 0 while the
         driver may already be at stage 2: their Observe/Verify/Route
         presses would be ignored as out-of-order and Task 4 would
         deadlock. Adopt the driver's stage (only ever increasing). */
      if(game.role==='warden'&&fin(msg.step))game.driverStep=Math.max(game.driverStep||0,Math.floor(msg.step));
      if(game.role==='warden'&&fin(msg.wardenStage)){
        var ws=Math.max(0,Math.min(3,Math.floor(msg.wardenStage)));
        if(ws>game.wardenStage){game.wardenStage=ws;refreshCondOverlay();renderWardenUI(true);}
        /* limit/convoy echo: ignore for 1.5s after a local press so a
           state packet sent before the driver applied it cannot flicker
           the warden HUD back to the old limit */
        if(Date.now()-(game._limitSetAt||0)>1500){
          if([15,25,40,60].indexOf(msg.speedLimit)>=0)game.speedLimit=msg.speedLimit;
          if(msg.convoy)game.convoy=true;}}
      /* Step/ended sync is driver -> warden only: the driver is the
         authority on its own drill, so a state packet must never
         advance or end the driver's game. */
      if(game.role==='warden'&&msg.route)applySharedRoute(msg.route);
      if(game.role==='warden'&&fin(msg.step)&&msg.step>game.step){var prevStep=game.step;
        game.step=Math.min(Math.floor(msg.step),OBJECTIVES.length);
        if(prevStep<4&&game.step>=4){
          if(customRoute){patrol.position.set(ROUTE[4][0],0.1,ROUTE[4][1]);
            patrol.rotation.y=Math.atan2(ROUTE[5][0]-ROUTE[4][0],ROUTE[5][1]-ROUTE[4][1]);}
          else{patrol.position.set(-10,0.1,-16.8);patrol.rotation.y=Math.PI/2;}}}
      /* Correct a local debrief with the driver's stats even when both
         devices timed out: the old guard only re-ended when the win
         flag differed, so a warden whose own clock hit TIME UP first
         kept a debrief with top speed 0 / bumps 0 (those only arrive
         in this packet) when the driver's timeout packet landed.
         Still ignore a late packet after Play again (briefing open,
         _inDebrief false, _debriefWon already set), and still show
         the debrief to a late joiner who never started locally. */
      if(game.role==='warden'&&msg.ended&&(game.playing||game._inDebrief||
         game._debriefWon===undefined)){
        if(fin(msg.calm))game.calm=Math.max(0,Math.min(100,msg.calm));
        if(fin(msg.bumps))game.bumps=Math.max(0,Math.min(99,Math.floor(msg.bumps)));
        if(fin(msg.violations))game.violations=Math.max(0,Math.min(99,Math.floor(msg.violations)));
        if(fin(msg.topSpeed))game.topSpeed=Math.max(0,Math.min(99,Math.round(msg.topSpeed)));
        if(fin(msg.secs))game._endedSecs=Math.max(0,Math.min(600,Math.round(msg.secs)));
        if(fin(msg.endsInMs))game.endsAt=Date.now()+Math.max(0,Math.min(120000,msg.endsInMs));
        endGame(!!msg.won,msg.won?'Driver reached the dhaba safe stay. Warden route worked.'
          :'Driver still in the fog zone when time ran out.');}}
  });
}
function hideStartPrompt(){var e=$('start-prompt');if(e)e.hidden=true;}
/* The prompt guides to the real Start buttons: it stays until a drill
   actually starts (startGame hides it). Hiding it on any click/keypress
   left users tapping the stage expecting the game to begin. */
function roomCall(path,body){
  if(!window.DHUNDH_API_URL)return Promise.resolve();
  /* Timeout: completions chain behind create/join/start, so one stalled
     fetch would block every later room call for the rest of the drill
     (server step never recorded). Abort and let the chain proceed. */
  var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
  var abortTimer=ctl?setTimeout(function(){ctl.abort();},6000):null;
  return fetch(window.DHUNDH_API_URL+path,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body||{}),signal:ctl?ctl.signal:undefined})
    .then(function(r){if(abortTimer)clearTimeout(abortTimer);return r;})
    .catch(function(){if(abortTimer)clearTimeout(abortTimer);});
}
function startGame(){navToken();hideStartPrompt();
  /* Started because the PARTNER pressed Start (not by this device's own tap):
     do not echo a second start or re-post /start to the server. */
  var remoteStart=!!game._remoteStart;game._remoteStart=false;game._driverSeen=false;
  /* runId first: the gesture-hint timer below compares against it, and
     capturing the hoisted-but-unassigned var meant the hint never hid */
  game._runId=(game._runId||0)+1;var runId=game._runId;
  restoreBaseRoute();game.basePts=ROUTE.map(function(p){return[p[0],p[1]];});
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
  /* Fullscreen the stage (canvas + HUD + touch controls), not the whole
     page: documentElement fullscreen left the hero/page around the drill. */
  var stageEl=document.querySelector('.stage');
  if(IS_TOUCH&&stageEl&&!fsElement())requestFs(stageEl);
  requestWakeLock();
  var gh=$('gesture-hint');if(gh&&IS_TOUCH){gh.hidden=false;setTimeout(function(){if(game._runId===runId)gh.hidden=true;},6000);}
  clearInterval(game._lobbyPoll);game.playing=true;game.near=false;game.paused=true;game.counting=true;game.speedKmh=0;game.keys={};game.padKeys={};game.joyKeys={};game.swipeKeys={};game._joySpot=null;game._pauseStartedAt=0;game.step=0;game.calm=100;game.crowd=46;
  game._bonusMs=0;game._routeAt=0;game._endedSecs=undefined;game.bumps=0;game._wasContact=false;game._pendingPause=false;game.pauseLeft=0;game.shake=0;game.warnAt=0;game._debriefWon=undefined;game._inDebrief=false;game._partnerLeft='';
  if(document.hidden){game._pendingPause=true; /* partner started while this tab was hidden: pause at GO, don't burn the clock unseen */
    /* Broadcast now, not at GO: a hidden tab's countdown interval is
       throttled, so GO (and its pause broadcast) can arrive long after
       the partner's clock started burning. */
    if(!game.solo&&window.DhundhRealtime)DhundhRealtime.send({type:'pause',paused:true});}
  spot.position.set(0,0.18,0);game._spotDirty=false;game._spotAt=0;
  if(game.solo){game.code='';
    if(window.DhundhRealtime&&DhundhRealtime.disconnect)DhundhRealtime.disconnect();}
  if(game._pendingControl){var pc=game._pendingControl;game._pendingControl=null;
    setTimeout(function(){if(game.playing&&game._runId===runId)Object.keys(pc).forEach(function(a){applyWardenControl(a,pc[a],true);});},50);}game.topSpeed=0;game.bonus=0;game.spotBonus=false;game.speedLimit=40;game.convoy=false;game.zoom=1;if(!game.solo)connectRealtime();
  if(!game.solo&&game.code&&window.DhundhRealtime){
    if(!remoteStart){
      var stamp=Date.now();
      DhundhRealtime.send({type:'start',stamp:stamp});
      /* One WebSocket message can be lost (driver socket reconnecting, lobby
         tab throttled). The warden repeats the same start (same stamp, so
         the driver ignores duplicates) until the driver's live state arrives. */
      if(game.role==='warden')[1200,3500,7000].forEach(function(ms){
        setTimeout(function(){
          if(game.playing&&game._runId===runId&&!game._driverSeen&&window.DhundhRealtime)
            DhundhRealtime.send({type:'start',stamp:stamp});},ms);});}
    sendRouteToWarden();}
  if(!game.solo&&game.code){var rp='/api/rooms/'+game.code,startRole=game.role;
    /* chain completions after create/join/start so a slow API cannot
       reject the first task as 'not playing'. Run-guard every link: on a
       slow API this chain can still be queued when the player restarts
       and starts a fresh drill, and a stale /start landing after the new
       drill's first completion would reset the server run mid-game. */
    game._apiChain=roomCall('/api/rooms',{code:game.code}).then(function(){
      if(game._runId!==runId)return;
      return roomCall(rp+'/join',{role:startRole==='warden'?'warden':'searcher',name:seatName(startRole)});
    }).then(function(){if(game._runId===runId&&!remoteStart)return roomCall(rp+'/start',{});});}
  game.startedAt=Date.now();game.endsAt=Date.now()+60000;game.camMode=(game.role==='warden'&&!game.solo)?1:2;
  /* _viewPicked was never cleared: one pre-game view-button tap meant
     the scene never returned to the idle orbit after a drill — closing
     the debrief left a frozen first-person/behind-car shot at the dhaba
     (or fogless warden view) under the start prompt. The drill sets its
     own camMode above, so the pre-game pick has done its job. */
  game._viewPicked=false;syncModeButtons();
  document.body.classList.remove('debrief');document.body.classList.add('playing');document.body.classList.toggle('warden',!game.solo&&game.role==='warden');el.style.touchAction='none';requestAnimationFrame(resize);
  driver.position.set(ROUTE[0][0],0.1,ROUTE[0][1]);
  game.heading=Math.atan2(ROUTE[1][0]-ROUTE[0][0],ROUTE[1][1]-ROUTE[0][1]);
  driver.rotation.y=game.heading;game.speed=0;game.steer=0;game.violations=0;
  placePatrolIdle();
  scene.fog.near=9;scene.fog.far=34;
  marker.visible=true;pillar.visible=true;guideArrow.visible=true;wardenReset();
  /* live fog app -> drill: verified sensors + driver reports become hazards on the route */
  loadConditions().then(function(d){
    if(game._runId!==runId||!game.playing)return;
    condApply(d);
    if(game.solo&&unresolved().length){
      /* solo: the AI warden plans the safe route before the car moves */
      var atStart=Math.hypot(driver.position.x-ROUTE[0][0],driver.position.z-ROUTE[0][1])<2.5;
      if(game.counting||atStart){
        var res=COND.rerouteAround(ROUTE,game.issues,{grid:stdRoute()?COND.GRID:null});
        if(res.changed){applyRerouteLocal(res.points,false,true);
          headsUp('🛡️ AI warden rerouted around KM '+game.issues[0].km+' ('+hazShort(game.issues[0].hazard)+')');}}}
  });
  if(game._pendingWarden){var pw=game._pendingWarden;game._pendingWarden=0;
    for(var pk=0;pk<pw;pk++)wardenDo(pk,true);}
  var cd=$('countdown');cd.hidden=false;var n=3;cd.textContent=n;beep(440,0.14);
  clearInterval(game._cdTimer);var cdTimer=game._cdTimer=setInterval(function(){n--;
    if(n>0){cd.textContent=n;beep(440,0.14);}
    else if(n===0){cd.textContent='GO!';beep(880,0.28);}
    else{clearInterval(cdTimer);cd.hidden=true;game.counting=false;game.paused=false;window.focus();
      game.startedAt=Date.now();game.endsAt=Date.now()+60000+(game._bonusMs||0);
      /* broadcast: a hidden-tab pause must reach the partner too (a remote
         pending pause re-broadcast is a no-op there, already paused) */
      if(game._pendingPause){game._pendingPause=false;setPaused(true);}}},650);
  /* gameTick is paused during the countdown, so nothing else updates the
     timer/HUD bar until GO: without this they still showed the previous
     drill's SAFE STAY!/TIME UP and final objective through 3-2-1. */
  timerEl.textContent='⏱ 60s';hudEl.textContent='🎮 '+OBJECTIVES[0].title+' · 0 km/h · Safety 100';
  statusEl.textContent='🎮 Drill live! '+(game.solo?'Solo: WASD drive.':'Driver WASD · Warden panel + arrows.');
  headsUp('📡 Live sensors loading… hazards on first.');
  [9000,30000].forEach(function(ms,i){
    var sensorMsg=i?'📡 Sensor KM 67: black ice reported. Brake gently.'
      :'📡 Sensor alert: dense fog ahead. Safe speed 25 km/h.';
    (function fire(){setTimeout(function(){
      if(!game.playing||game._runId!==runId)return;
      if(game.paused||game.counting){fire();return;} /* retry after resume, don't burn it under pause */
      headsUp(sensorMsg);},fire._first?1000:ms);fire._first=true;})();});
  game._aiWardenDone=false;game._rotateDismissed=false;updateRotateBanner();
}
function endGame(won,msg){releaseWakeLock();
  if(game.paused&&game._pauseStartedAt){game.startedAt+=Date.now()-game._pauseStartedAt;game._pauseStartedAt=0;}
  if(game.playing&&!game.solo&&game.role!=='warden'&&window.DhundhRealtime)
    DhundhRealtime.send({type:'state',step:game.step,ended:true,won:!!won,
      calm:Math.round(game.calm),bumps:game.bumps,violations:game.violations,topSpeed:game.topSpeed,
      secs:Math.max(0,Math.round((Date.now()-game.startedAt)/1000)),
      endsInMs:Math.max(0,game.endsAt-Date.now())});
  game.playing=false;game._viewPicked=false;syncModeButtons();game._debriefWon=!!won;game._inDebrief=true;game.counting=false;game.paused=false;
  clearInterval(game._cdTimer); /* ended during countdown: no GO/unpause after debrief */
  var cdEnd=$('countdown');if(cdEnd)cdEnd.hidden=true;
  var ghEnd=$('gesture-hint');if(ghEnd)ghEnd.hidden=true;var rbEnd=$('rotate-banner');if(rbEnd)rbEnd.hidden=true;
  var spEnd=$('start-prompt');if(spEnd)spEnd.hidden=false; /* visible again after debrief Close */
  document.body.classList.remove('playing');document.body.classList.add('debrief');document.body.classList.remove('warden');el.style.touchAction='pan-y';requestAnimationFrame(resize);marker.visible=false;pillar.visible=false;guideArrow.visible=false;
  restoreBaseRoute();clearGroup(condGroup);
  /* a warden who joined late never started locally: their startedAt is
     stale/zero, so use the driver's secs carried in the ended message */
  var secs=(typeof game._endedSecs==='number')?game._endedSecs
    :Math.max(0,Math.min(600,Math.round((Date.now()-game.startedAt)/1000)));
  game._endedSecs=undefined;
  var taskPts=Math.round(game.step/7*55);
  var safetyPts=Math.round(Math.max(0,game.calm)*0.35);
  var timePts=won?Math.max(0,Math.min(10,Math.round((game.endsAt-Date.now())/6000))):0;
  var score=Math.min(100,taskPts+safetyPts+timePts);
  var grade=!won?'—':score>=92?'S':score>=82?'A':score>=68?'B':'C';
  scene.fog.near=9;scene.fog.far=34;timerEl.textContent=won?'🏆 SAFE STAY!':'⏱ TIME UP';
  showOverlay('Debrief together',won?'Safe. Parked. Chai time.':'Drill failed. Learn and retry.',
   '<p>'+msg+'</p><p><b>Grade '+grade+'</b> &nbsp; <b>Time:</b> '+secs+'s &nbsp; <b>Safety:</b> '+Math.round(game.calm)+
   ' &nbsp; <b>Score:</b> '+score+'/100</p><p>Score = tasks '+taskPts+'/55 + safety '+safetyPts+'/35 + time '+timePts+'/10'+
   ' — 100 only with all 7 tasks, zero safety loss and time to spare.</p><p>Tasks '+game.step+'/7 · bumps '+game.bumps+
   ' · top speed '+game.topSpeed+' km/h · safety violations '+game.violations+'</p>'+
   (customRoute?'<p>Route practised: <b>'+escHtml(customRoute.from)+' → '+escHtml(customRoute.to)+
     '</b> (real road shape, simulated fog).</p>':'')+
   '<p>Real fog: slow down, hazards on, park off-road, 112.</p>'+
   '<p><button type="button" class="btn" id="debrief-download">⬇ Download drill summary</button></p>',
   /* Close exits fullscreen: drill start fullscreened the stage, and
      the Start buttons live outside that element, so closing the
      debrief into the fullscreen idle scene trapped the user there
      with only the small fullscreen toggle as an escape. */
   'Play again',function(){document.body.classList.remove('debrief');restartDrill();},'Close',function(){document.body.classList.remove('debrief');exitFs();requestAnimationFrame(resize);});
  /* Actionable output: a saved summary the driver can keep/share,
     generated from this drill's real stats. */
  var dl=$('debrief-download');
  if(dl)dl.onclick=function(){
    var text='DhundhSafe drill summary\nResult: '+(won?'Safe stay reached':'Time up in fog zone')+
      '\nGrade: '+grade+'  Score: '+score+'/100 (tasks '+taskPts+'/55 + safety '+safetyPts+'/35 + time '+timePts+'/10)'+
      '\nTime: '+secs+'s  Safety: '+Math.round(game.calm)+'  Tasks: '+game.step+'/7'+
      '\nBumps: '+game.bumps+'  Top speed: '+game.topSpeed+' km/h  Safety violations: '+game.violations+
      (customRoute?'\nRoute practised: '+customRoute.from+' -> '+customRoute.to+' (real road shape, simulated fog)':'')+
      '\nNext step in real fog: slow down, hazard lights on, keep a big gap, park off-road at a safe stay, call 112 in an emergency.\n';
    var a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));
    a.download='dhundhsafe-drill-summary.txt';document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);};
}
var TASK_MAX_KMH=[30,30,15,999,30,20,8];
function tryComplete(){
  if(!game.playing||game.paused||!game.near||game.step===3||game.step>6)return;
  if(!game.solo&&game.role==='warden')return; /* warden guides, driver completes */
  if(onHold())return; /* driver waits for the warden's approval */
  var maxK=TASK_MAX_KMH[game.step];
  if(game.speedKmh>maxK){
    headsUp('🛑 Too fast for this safety task: brake to '+maxK+' km/h or below (now '+game.speedKmh+').');
    beep(180,0.2,'square');return;}
  completeStep();
}
function completeStep(){
  if(!game.solo&&game.role==='warden')return; /* warden syncs via driver state */
  beep(660,0.14);setTimeout(function(){beep(990,0.18);},120);
  if(!game.solo&&game.code&&game.role!=='warden'){
    var doneStep=game.step,rp2='/api/rooms/'+game.code,doneRun=game._runId;
    game._apiChain=(game._apiChain||Promise.resolve()).then(function(){
      /* A completion queued behind a slow API must not be sent once a
         new drill has started: it would advance the fresh server run
         past a task the driver has not done yet. */
      if(game._runId!==doneRun)return;
      var pre=Promise.resolve();
      if(doneStep===3){['observe','verify','route'].forEach(function(a){
        pre=pre.then(function(){return roomCall(rp2+'/warden',{action:a});});});}
      return pre.then(function(){return roomCall(rp2+'/complete',{step:doneStep});});
    });}
  game.step++;game.near=false;
  var fogByStep=[[9,34],[8,30],[7,27],[10,38],[11,42],[9,34],[15,52]][Math.min(game.step,6)];
  scene.fog.near=fogByStep[0];scene.fog.far=fogByStep[1];
  if(game.solo&&game.step===3&&!game._aiWardenDone){game._aiWardenDone=true;
    var aiRun=game._runId;
    [700,1600,2500].forEach(function(ms,i){setTimeout(function(){
      if(game.playing&&game._runId===aiRun)wardenDo(i);},ms);});}
  if(game.step>=OBJECTIVES.length){endGame(true,'☕ Off the highway, hazards on, everyone safe at the dhaba.');return;}
  if(game.step===4){
    if(customRoute){
      patrol.position.set(ROUTE[4][0],0.1,ROUTE[4][1]);
      patrol.rotation.y=Math.atan2(ROUTE[5][0]-ROUTE[4][0],ROUTE[5][1]-ROUTE[4][1]);
    }else{patrol.position.set(-10,0.1,-16.8);patrol.rotation.y=Math.PI/2;}
    headsUp('🚓 Patrol lead car ahead: follow it, keep a big gap, max 30 km/h.');}
  statusEl.textContent='✅ Objective done! Next: '+OBJECTIVES[game.step].title;
  if(!game.solo&&window.DhundhRealtime)DhundhRealtime.send({type:'state',step:game.step});
  headsUp(OBJECTIVES[game.step].sub);
}
document.addEventListener('keydown',function(e){
  var tag=e.target&&e.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
  if(game.playing&&e.key.indexOf('Arrow')===0)e.preventDefault(); /* arrows scroll the page when not playing */
  /* Enter on a focused in-stage button must activate it: the blanket
     Enter preventDefault below left keyboard-only wardens unable to
     press Observe/Verify/Send route (no key alternative) and keyboard
     users unable to Resume from the pause overlay. Scoped to .stage
     buttons, so a stray Enter still cannot re-fire Start/hero buttons;
     Space stays the horn and never re-clicks a focused button — except
     inside the modal overlay, where Space must activate the focused
     Resume/Restart button instead of honking under the pause screen. */
  if(game.playing&&e.key==='Enter'&&tag==='BUTTON'&&
     e.target.closest&&e.target.closest('.stage'))return;
  if(game.playing&&e.key===' '&&tag==='BUTTON'&&
     e.target.closest&&e.target.closest('#overlay'))return;
  game.keys[e.key.toLowerCase()]=true;
  if(!game.playing)return;
  if(e.key==='Enter'||e.key===' ')e.preventDefault(); /* never re-click a focused button / scroll mid-drill, even on key repeat */
  if(e.repeat)return; /* holding P/V/Space must not flicker pause/camera/horn */
  if(e.key==='e'||e.key==='E')tryComplete();
  if(e.key==='v'||e.key==='V'){game.camMode=(game.camMode+1)%3;syncModeButtons();
    statusEl.textContent='📷 Camera: '+['Driver first-person','Warden top-down','Behind-car route view'][game.camMode]+' · V to switch';}
  if(e.key==='p'||e.key==='P'||e.key==='Escape')togglePause();
  if(e.key===' '){e.preventDefault();game.horn=18;beep(220,0.3,'square');headsUp('📯 Horn! Slow vehicle ahead.');}
});
document.addEventListener('keyup',function(e){game.keys[e.key.toLowerCase()]=false;});
function clearInputs(){game.keys={};game.padKeys={};game.joyKeys={};
  game.swipeKeys={};game._joySpot=null;dragging=false;dragId=null; /* missed pointerup on blur must not wedge the orbit drag */
  /* knob visual must reset too: blur/hide cleared the input, but the
     offset knob still looked held on return while the car sat still */
  var knob=$('joy-knob');if(knob)knob.style.transform='translate(-50%,-50%)';}
window.addEventListener('blur',clearInputs); /* keyup missed while unfocused must not leave the car accelerating */
function goGame(solo){game._wasPlaying=game.playing;
  if(solo)leaveRoomNotify(); /* openLobby notifies on the new-room path */
  stopDrill();var nav=navToken();var s=document.getElementById('scene');
  if(s)s.scrollIntoView({behavior:REDUCED_MOTION?'auto':'smooth'}) /* JS smooth-scroll ignores the CSS reduced-motion rule */;
  setTimeout(function(){if(nav!==game._navId)return; /* a later tap superseded this one */
    game.solo=!!solo;syncModeButtons();
    if(solo){game.role='driver';game.code='';showBriefing();}else openLobby();},450);}
on('game-start',openLobby);on('hero-start',function(){goGame(false);});
on('header-start',function(){goGame(false);});on('hero-solo',function(){goGame(true);});
/* Per-browser seat name: every client used to join as the identical
   name 'warden'/'driver', so the server's seat-taken check could never
   tell the real warden from a third person opening the share link —
   the third device got the Warden overlay, announced a join (flipping
   the driver lobby to 2/2) and could send warden actions. A stored
   random name keeps rejoin-after-close working on the same browser
   while a different device is recognised as a different person. */
function seatName(role){
  var key='dhundhsafe-'+role+'-seat';
  try{var v=window.localStorage.getItem(key);
    if(v)return v;
    v=role+'-'+Math.random().toString(36).slice(2,8);
    window.localStorage.setItem(key,v);return v;
  }catch(e){var prop='_'+role+'SeatName';
    if(!game[prop])game[prop]=role+'-'+Math.random().toString(36).slice(2,8);
    return game[prop];}}
function joinAsWarden(code){resetRoute(); /* two-player = standard route */
  /* Typing your OWN room code into the join box (it sits in the hero,
     reachable by scrolling up from the lobby) flipped this device to
     Warden: the Driver seat stayed yours on the server, the lobby poll
     was cleared, and the room was stuck with no driver. The code is
     for the partner's device; a warden rejoining their own room
     (role already warden) still works. */
  if(game.code&&game.code===code&&game.role!=='warden'){
    window.alert('That is your own room code — send it to your partner, they join as Warden. You stay Driver.');
    return;}
  var nav=navToken();
  function proceed(){if(nav!==game._navId)return;
    if(game.code&&game.code!==code)leaveRoomNotify(); /* leaving the old room for this one */
    game._inDebrief=false;stopDrill();
    clearInterval(game._lobbyPoll); /* joining from your own lobby: its 2s poll
       otherwise kept fetching forever (guard discarded every result) */
    /* joining a room: drop any pending warden/control from a previous room */
    game._pendingWarden=0;game._pendingControl=null;game._pendingPause=false;game._partnerLeft='';
    var sec=document.getElementById('scene');if(sec)sec.scrollIntoView({behavior:REDUCED_MOTION?'auto':'smooth'}) /* JS smooth-scroll ignores the CSS reduced-motion rule */;
    setTimeout(function(){if(nav!==game._navId)return;game.code=code;game.solo=false;game.role='warden';game.camMode=1;syncModeButtons();
      showOverlay('Joined room '+code,'You are the Warden.',
       '<p>Same live road as your partner. Top-down: Observe \u2192 Verify \u2192 Send route, speed limit, warning, convoy.</p>',
       'Start drill',startGame,'Leave room',function(){openLobby();});
      connectRealtime();
      /* Announce only after the seat join succeeds: a 409 (another
         device already holds the warden seat — simultaneous joins can
         both pass the room check below) used to be ignored, so this
         device announced a join, flipped the driver lobby to 2/2 and
         acted as a second warden. */
      roomCall('/api/rooms/'+code+'/join',{role:'warden',name:seatName('warden')})
      .then(function(r){
        if(r&&r.status===409){
          if(game.code!==code||game.role!=='warden')return; /* already left */
          game.code='';
          if(window.DhundhRealtime&&DhundhRealtime.disconnect)DhundhRealtime.disconnect();
          showOverlay('Room '+code,'Warden seat already taken.',
           '<p>Another device is already the Warden in this room. Ask your partner for a fresh room code, or practice solo.</p>',
           'Practice solo',function(){game.solo=true;game.role='driver';showBriefing();},
           'Open a new room',function(){openLobby();});
          return;}
        setTimeout(function(){/* left/changed room within 500ms: do not announce
             a false warden join into the new room */
          if(game.code===code&&game.role==='warden'&&window.DhundhRealtime)
            DhundhRealtime.send({type:'join',role:'warden'});},500);});},450);
  }
  if(window.DHUNDH_API_URL){
    /* Timeout the room check: a stalled fetch left the join tap doing
       nothing forever, with no overlay and no error. On timeout the
       catch proceeds, same as any network hiccup.
       Retry a 404 twice before alerting: the driver lobby shows the
       share link immediately, but its room-create API call is still
       in flight, so a partner tapping the link at once got a false
       "room not found" for a correct code and had to rejoin manually. */
    (function checkRoom(attempt){
      var ctl=(typeof AbortController!=='undefined')?new AbortController():null;
      var abortTimer=ctl?setTimeout(function(){ctl.abort();},4000):null;
      fetch(window.DHUNDH_API_URL+'/api/rooms/'+code,ctl?{signal:ctl.signal}:undefined)
        .then(function(r){
          if(!r.ok){if(abortTimer)clearTimeout(abortTimer);
            if(r.status===404&&attempt<2&&nav===game._navId){
              setTimeout(function(){if(nav===game._navId)checkRoom(attempt+1);},1000);return;}
            /* Only a 404 means the code is wrong: a 500/502 (API or
               Lambda down) used to alert "room not found", sending
               the partner to re-check a correct code instead of
               retrying when the server recovers. */
            if(nav===game._navId)
              window.alert(r.status===404
                ?'Room '+code+' not found. Check the code with your partner.'
                :'Could not check room '+code+' (server error '+r.status+'). Wait a moment and try joining again.');
            return;}
          return r.json().then(function(data){
            if(abortTimer)clearTimeout(abortTimer);
            var room=data&&data.room;
            if(room&&room.seats&&room.seats.warden&&
               room.seats.warden!==seatName('warden')){
              if(nav===game._navId)
                window.alert('Room '+code+' already has a Warden. Ask your partner for a fresh room code.');
              return;}
            proceed();},function(){if(abortTimer)clearTimeout(abortTimer);proceed();});})
        .catch(function(){if(abortTimer)clearTimeout(abortTimer);proceed();}); /* network hiccup: realtime join still announces */
    })(0);
  }else proceed();
}
function joinWithCode(){
  var entered=window.prompt('Enter your partner\'s 5-character room code:','');
  if(entered===null)return;
  var code=String(entered).trim().toUpperCase();
  if(!/^[A-Z0-9]{5}$/.test(code)){window.alert('Room code must be 5 letters/numbers.');return;}
  joinAsWarden(code);
}
on('hero-join',joinWithCode);
on('join-go',function(){var v=($('join-code').value||'').trim().toUpperCase();
 if(!/^[A-Z0-9]{5}$/.test(v)){window.alert('Type the 5-character room code from your partner.');return;}
 joinAsWarden(v);});
(function(){var jc=$('join-code');if(jc)jc.addEventListener('keydown',function(e){
  if(e.key==='Enter'){e.preventDefault();$('join-go').click();}});})();
(function(){var m=/[?&]room=([A-Za-z0-9]{5})(?![A-Za-z0-9])/.exec(location.search); /* 6+ chars is not a code: don't join its first 5 */
 /* The 600ms auto-join must not hijack a choice the user already made:
    opening a share link and immediately tapping Practice solo (or
    joining manually / opening a lobby) bumped the nav token, but the
    timer still fired and flipped this device to Warden over the solo
    briefing. Only auto-join if nothing navigated since page load. */
 var navAtLoad=game._navId||0;
 if(m)setTimeout(function(){
   if((game._navId||0)===navAtLoad)joinAsWarden(m[1].toUpperCase());},600);})();on('final-start',function(){goGame(false);});
on('final-solo',function(){goGame(true);});
/* View buttons must move the idle camera too, not only relabel it:
   _viewPicked makes the pre-game camera honour camMode instead of orbiting. */
/* Only pin the pre-game camera when not playing: these buttons sit
   below the stage and stay reachable mid-drill (scroll down on a
   laptop), and a mid-drill tap set _viewPicked again after startGame
   cleared it, so the scene froze on that view after the debrief
   instead of returning to the idle orbit. Mid-drill taps still
   switch the live camera, like V / the phone Camera button. */
function pickView(mode,msg){game.camMode=mode;if(!game.playing)game._viewPicked=true;statusEl.textContent=msg;syncModeButtons();}
on('view-searcher',function(){pickView(0,'👁 Driver first-person — inside the fog.');});
on('view-warden',function(){pickView(1,'👁 Warden view — whole highway. Observe → Verify → Send route.');});
on('view-home',function(){pickView(2,'🛣️ Behind-car route view — follow the green arrows.');});
/* phone controls: joystick, swipe, buttons, pinch, fullscreen, wake lock */
function doInteract(){tryComplete();}
function doHorn(){game.horn=18;beep(220,0.3,'square');headsUp('📯 Horn! Slow vehicle ahead.');}
function doCamera(){game.camMode=(game.camMode+1)%3;syncModeButtons();
  statusEl.textContent='📷 Camera: '+['Driver first-person','Warden top-down','Behind-car route view'][game.camMode];}
/* Clear Driver/Warden toggle in the drill: behind-car Driver view
   <-> top-down Warden view of the same route (standard or real). */
function toggleDriverWardenView(){
  game.camMode=(game.camMode===1)?2:1;
  if(!game.playing)game._viewPicked=true;
  statusEl.textContent=game.camMode===1
    ?'👁 Warden view — whole route top-down. '+(game.solo?'AI warden verifies at Task 4.':'Observe → Verify → Send route.')
    :'🚗 Driver view — behind the car, follow the green arrows.';
  syncModeButtons();}
on('btn-view-toggle',toggleDriverWardenView);
on('view-toggle',toggleDriverWardenView);
/* Below-stage + hero buttons must highlight the mode actually active:
   they stayed gold on 'Start 2-player game' while solo / practice
   route / behind-car was running. One sync for every mode change:
   two-player, solo, practice route, warden, and camera view. */
function syncModeButtons(){
  var two=!game.solo&&(!!game.code||game.playing);
  var solo=!!game.solo;
  function mark(id,on){
    var b=$(id);if(!b)return;
    b.classList.toggle('active-mode',!!on);
    b.classList.remove('gold');
    b.setAttribute('aria-pressed',on?'true':'false');}
  mark('game-start',two);
  mark('hero-start',two);mark('header-start',two);mark('final-start',two);
  mark('hero-solo',solo);mark('final-solo',solo);
  mark('view-searcher',game.camMode===0&&(game.playing||game._viewPicked));
  mark('view-warden',game.camMode===1&&(game.playing||game._viewPicked||game.role==='warden'));
  mark('view-home',game.camMode===2&&(game.playing||game._viewPicked));
  var label=game.camMode===1?'🚗 Driver view':'👁 Warden view';
  ['btn-view-toggle','view-toggle'].forEach(function(id){
    var b=$(id);if(b){b.textContent=label;
      b.setAttribute('aria-label','Switch to '+(game.camMode===1?'Driver':'Warden')+' view');}});
  var cam=$('btn-camera');
  if(cam)cam.setAttribute('aria-label','Driver / Warden view (camera)');
}
syncModeButtons(); /* initial: no mode active, Start not pre-highlighted */
function restartDrill(remote){var wasPlaying=game.playing;stopDrill();game._keepCustomRoute=!!customRoute;
  /* Partner left while this debrief was on screen (deferred in the
     left handler so the result stayed readable): Play again must not
     brief/start a drill in the now-empty room. */
  if(!remote&&!game.solo&&game._partnerLeft){
    var leftCode2=game._partnerLeft;game._partnerLeft='';game._inDebrief=false;
    game._wardenJoinedFor='';game.code='';
    if(window.DhundhRealtime&&DhundhRealtime.disconnect)DhundhRealtime.disconnect();
    showOverlay('Partner left','Your partner left room '+leftCode2+'.',
     '<p>The shared road is closed. Practice solo, or open a new room and share a fresh code.</p>',
     'Practice solo',function(){game.solo=true;game.role='driver';showBriefing();},
     'Open a new room',function(){openLobby();});
    return;}
  showBriefing();
  if(!remote&&!game.solo&&window.DhundhRealtime)
    DhundhRealtime.send({type:'restart',fromDebrief:!wasPlaying});}
function setPaused(p,remote){
  if(!game.playing)return;
  /* Pause during 3-2-1 must queue for GO (local P/button too, not only
     remote/hidden-tab): counting sets paused=true, so a local press was
     silently dropped and the clock burned from GO. Broadcast the queued
     pause so the partner queues it too. */
  if(game.counting){game._pendingPause=p;
    if(!remote&&!game.solo&&window.DhundhRealtime)
      DhundhRealtime.send({type:'pause',paused:p});
    return;}
  if(p===game.paused)return;
  game.paused=p;
  if(p){game.pauseLeft=Math.max(0,game.endsAt-Date.now());game._pauseStartedAt=Date.now();
    showOverlay('Paused','Drill clock stopped.','<p>Resume when both players are ready.</p>',
     'Resume',function(){setPaused(false);},'Restart drill',function(){restartDrill();});}
  else{$('overlay').hidden=true;game.endsAt=Date.now()+(game.pauseLeft||0);
    if(game._pauseStartedAt){game.startedAt+=Date.now()-game._pauseStartedAt;game._pauseStartedAt=0;}}
  if(!remote&&!game.solo&&window.DhundhRealtime)
    DhundhRealtime.send({type:'pause',paused:p});}
/* Toggle against the queued state during the countdown (paused is
   already true there, so !game.paused would always send false). */
function togglePause(){setPaused(!(game.counting?!!game._pendingPause:game.paused));}
function doPause(){togglePause();}
/* Phone call / app switch mid-drill: rAF stops but the wall-clock timer
   kept running, so returning meant TIME UP through no fault. Auto-pause
   (broadcast to the partner too); during the countdown, pause at GO. */
document.addEventListener('visibilitychange',function(){
  if(document.hidden)clearInputs();
  else if(game.playing)requestWakeLock(); /* lock was auto-released while hidden */
  if(!document.hidden||!game.playing)return;
  /* counting implies paused, so the paused check must come after:
     hiding the tab during 3-2-1 must still queue the pause for GO */
  if(game.counting){game._pendingPause=true;
    /* same as setPaused during countdown: tell the partner now, or their
       clock burns while this hidden tab's throttled countdown crawls to GO */
    if(!game.solo&&window.DhundhRealtime)DhundhRealtime.send({type:'pause',paused:true});}
  else if(!game.paused)setPaused(true);});
/* Closing the tab / reloading never told the partner: leaveRoomNotify
   only ran on in-page exits (solo, new lobby, join another room), so a
   warden who closed their tab left the driver staring at "2/2 READY"
   and then deadlocking at Task 4 with no warden. pagehide is the last
   reliable hook on phone + laptop. Skip persisted pages: those enter
   the back/forward cache and may be restored intact, so the partner
   must not be told they left. */
window.addEventListener('pagehide',function(e){
  if(e.persisted)return;
  leaveRoomNotify(game.playing||game._wasPlaying);
  /* leaveRoomNotify only queues 'left' when the WebSocket is still
     connecting or reconnect retries are exhausted; every in-page exit
     then calls disconnect()/connect(), whose deliverDepartures()
     flushes it (detached socket / one-off socket to the old room).
     pagehide called neither, so closing the tab in those states lost
     the message and the partner was never told. Flush it here too.
     Local BroadcastChannel send is immediate, so no flush is needed
     (and closing the channel could only race its delivery). */
  if(window.DhundhRealtime&&DhundhRealtime.mode==='aws-websocket'&&
     DhundhRealtime.disconnect)DhundhRealtime.disconnect();});
document.querySelectorAll('[data-drive]').forEach(function(b){
  var k=b.getAttribute('data-drive');
  /* Track pointers per button: a second finger landing on the same
     pad button (thumb + palm edge in phone landscape) used to share
     the one boolean, so the first finger lifting cleared the key
     while the second was still held and the car stopped mid-drive.
     The key now stays set until every pointer on that button lifts. */
  var held={};
  b.addEventListener('pointerdown',function(e){e.preventDefault();
    /* Capture the pointer like the joystick/canvas do: the pad buttons
       are only 46px on a phone, so a thumb drifting off the edge while
       still held fired pointerleave and cleared the key — the car
       stopped mid-drive, and sliding back onto the button did not
       re-press it. With capture, boundary events wait until release,
       so pointerleave below only fires early if capture itself failed
       (then it is still the leak guard for a release outside). */
    try{b.setPointerCapture(e.pointerId);}catch(err){}
    held[e.pointerId]=true;(game.padKeys=game.padKeys||{})[k]=true;});
  ['pointerup','pointerleave','pointercancel'].forEach(function(ev){
    b.addEventListener(ev,function(e){delete held[e.pointerId];
      if(game.padKeys&&!Object.keys(held).length)game.padKeys[k]=false;});});
  /* Blur / app-switch: clearInputs clears padKeys, but this held map
     lived only here. A pointerup missed while hidden (phone call
     mid-hold) left a stale pointer id in held, so the NEXT press of
     this button could never clear its key on release — the car kept
     accelerating/braking/steering until the next blur. Reset held
     with the other inputs (same wedge class as the joystick/touch
     reset). */
  function resetPad(){held={};if(game.padKeys)game.padKeys[k]=false;}
  window.addEventListener('blur',resetPad);
  document.addEventListener('visibilitychange',function(){
    if(document.hidden)resetPad();});});
on('btn-horn',doHorn);on('btn-interact',doInteract);on('btn-camera',doCamera);on('btn-pause',doPause);
on('btn-fullscreen',function(){
  var stage=document.querySelector('.stage');
  function fsFallback(){
    var sec=document.getElementById('scene');if(sec)sec.scrollIntoView();statusEl.textContent='📱 Rotate phone sideways for full-screen drill.';}
  if(fsElement())exitFs();
  else if(!stage||!requestFs(stage,fsFallback))fsFallback();
  if(game.playing)requestWakeLock();});
on('w-pause',doPause);
/* Rotate banner: portrait phone while playing only, dismissible,
   never blocks play (small pill, buttons only). Fullscreen button
   tries element fullscreen + landscape orientation lock; iPhone
   Safari allows neither, so the sideways turn itself is the fix
   and the stage already fills the viewport via CSS. */
function updateRotateBanner(){
  var rb=$('rotate-banner');if(!rb)return;
  rb.hidden=!(IS_TOUCH&&game.playing&&!game._rotateDismissed&&
    window.innerHeight>window.innerWidth);}
window.addEventListener('resize',updateRotateBanner);
window.addEventListener('orientationchange',function(){
  setTimeout(updateRotateBanner,80);setTimeout(updateRotateBanner,350);});
on('rotate-dismiss',function(){game._rotateDismissed=true;updateRotateBanner();});
on('rotate-fs',function(){
  var stage=document.querySelector('.stage');
  function lockLand(){try{
    if(screen.orientation&&screen.orientation.lock)
      screen.orientation.lock('landscape').catch(function(){});}catch(e){}}
  if(stage&&!fsElement())requestFs(stage,lockLand);lockLand();
  statusEl.textContent='📱 Turn phone sideways — game fills the full screen.';
  if(game.playing)requestWakeLock();});
(function(){
  var joy=$('joystick'),knob=$('joy-knob');if(!joy)return;
  var joyId=null;
  function setJoy(dx,dy){
    var mag=Math.min(1,Math.hypot(dx,dy)/44);
    var ang=Math.atan2(dy,dx);
    knob.style.transform='translate(calc(-50% + '+(Math.cos(ang)*mag*36)+'px),calc(-50% + '+(Math.sin(ang)*mag*36)+'px))';
    if(!game.solo&&game.role==='warden'){game.joyKeys={};
      /* Held joystick must keep moving the spotlight: store the vector
         and apply it per-frame in gameTick (pointermove alone stops
         the moment the thumb holds still at the edge). */
      game._joySpot={x:dx,y:dy};}
    else{game._joySpot=null;game.joyKeys={w:dy<-8,s:dy>8,a:dx<-8,d:dx>8};}
  }
  joy.addEventListener('pointerdown',function(e){e.preventDefault();
    /* A second finger landing on the joystick (palm edge / other thumb
       reaching for a button) overwrote joyId: the first thumb's moves
       and release were then ignored, and releasing the second finger
       reset the knob/keys while the first thumb was still held — the
       car/spotlight stopped mid-drive. The first pointer owns the
       joystick until it lifts (same guard as the orbit drag). */
    if(joyId!==null)return;
    joyId=e.pointerId;
    try{joy.setPointerCapture(e.pointerId);}catch(err){}
    var r=joy.getBoundingClientRect();
    setJoy(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2));});
  joy.addEventListener('pointermove',function(e){if(e.pointerId!==joyId)return;e.preventDefault();
    var r=joy.getBoundingClientRect();setJoy(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2));});
  function endJoy(e){if(e.pointerId!==joyId)return;joyId=null;
    knob.style.transform='translate(-50%,-50%)';
    game.joyKeys={};game._joySpot=null;}
  joy.addEventListener('pointerup',endJoy);joy.addEventListener('pointercancel',endJoy);
  /* swipe + tap + pinch on canvas (multi-touch safe). Once a second
     finger lands, the gesture is a pinch until every finger lifts:
     releasing a pinch finger must not fire tap-interact or swipe-drive. */
  var touches={},pinchDist=0,pinchActive=false;
  el.addEventListener('pointerdown',function(e){
    /* Capture the pointer: the pre-game orbit handler only captures
       when NOT playing, so in play a swipe ending outside the canvas
       (over the HUD/buttons or off the stage) never delivered
       pointerup here — the touch entry leaked, the next single touch
       read as a second finger, and pinchActive wedged on, killing
       tap-interact and swipe-drive for the rest of the drill. */
    try{el.setPointerCapture(e.pointerId);}catch(err){}
    touches[e.pointerId]={x:e.clientX,y:e.clientY,t:Date.now()};
    if(Object.keys(touches).length>=2){pinchActive=true;var pts=Object.values(touches);
      pinchDist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);}});
  el.addEventListener('pointermove',function(e){
    if(touches[e.pointerId]){touches[e.pointerId].cx=e.clientX;touches[e.pointerId].cy=e.clientY;}
    if(Object.keys(touches).length===2){var pts=Object.values(touches);
      var d=Math.hypot((pts[0].cx||pts[0].x)-(pts[1].cx||pts[1].x),(pts[0].cy||pts[0].y)-(pts[1].cy||pts[1].y));
      if(pinchDist){
        /* Pinch only zooms the view it is visible in: the warden
           top-down (in drill or pre-game picked view) or the idle
           orbit. Pinching in a driver view used to silently change
           the warden zoom / idle radius for later. */
        if(game.camMode===1&&(game.playing||game._viewPicked))
          game.zoom=Math.max(0.5,Math.min(1.7,(game.zoom||1)-(d-pinchDist)*0.004));
        else if(!game.playing&&!game._viewPicked)
          radius=Math.max(12,Math.min(34,radius-(d-pinchDist)*0.05));}
      pinchDist=d;}});
  el.addEventListener('pointerup',function(e){
    var st=touches[e.pointerId];delete touches[e.pointerId];if(!st)return;
    if(pinchActive){if(!Object.keys(touches).length){pinchActive=false;pinchDist=0;}return;}
    var dx=e.clientX-st.x,dy=e.clientY-st.y,dt=Date.now()-st.t;
    if(Math.hypot(dx,dy)<14&&dt<350){doInteract();return;}
    if(!game.solo&&game.role==='warden')return;
    var swipeKey=null,swipeMs=650;
    if(Math.abs(dy)>Math.abs(dx)&&dy<-48)swipeKey='w';
    else if(Math.abs(dy)>Math.abs(dx)&&dy>48)swipeKey='s';
    else if(dx<-48){swipeKey='a';swipeMs=450;}
    else if(dx>48){swipeKey='d';swipeMs=450;}
    if(swipeKey){game.swipeKeys=game.swipeKeys||{};game.swipeKeys[swipeKey]=true;
      var swipeTok=(game._swipeTok=game._swipeTok||{});
      var myTok=swipeTok[swipeKey]=(swipeTok[swipeKey]||0)+1;
      setTimeout(function(){ /* only the latest swipe in this direction clears it */
        if(game.swipeKeys&&swipeTok[swipeKey]===myTok)game.swipeKeys[swipeKey]=false;},swipeMs);}
  });
  el.addEventListener('pointercancel',function(e){delete touches[e.pointerId];
    if(!Object.keys(touches).length){pinchActive=false;pinchDist=0;}});
  /* iOS Safari pinch-zoom gesture: block it only for the drill (in play,
     or starting on the canvas where pinch zooms the warden/idle view).
     The unconditional preventDefault also blocked pinch-zoom on the
     live fog dashboard and forms below, where zooming is how a driver
     reads small sensor text on a phone. */
  document.addEventListener('gesturestart',function(e){
    if(game.playing||e.target===el)e.preventDefault();});
  /* Blur / app-switch clears keys and joystick input (clearInputs), but
     this touch map lived only here: a pointerup missed while the tab
     was hidden (phone call mid-swipe) leaked the touch entry, so the
     next single touch read as a second finger, pinchActive wedged on,
     and tap-interact + swipe-drive stayed dead for the rest of the
     drill. Reset the gesture state with the other inputs. */
  function resetTouch(){touches={};pinchActive=false;pinchDist=0;joyId=null;
    knob.style.transform='translate(-50%,-50%)';
    game.joyKeys={};game._joySpot=null;}
  window.addEventListener('blur',resetTouch);
  document.addEventListener('visibilitychange',function(){
    if(document.hidden)resetTouch();});
})();
function gameTick(dt){
  if(!game.playing||game.paused)return;
  dt=Math.min(0.05,Math.max(0.001,dt||0.016));
  var now0=Date.now();
  if(game.playing&&onHold()){if(game._holdT)game.endsAt+=now0-game._holdT;game._holdT=now0;}else game._holdT=0;
  var canDrive=game.solo||(game.role!=='warden'&&game.wardenStage>=3);
  var onIce=Math.hypot(driver.position.x-icePos[0],driver.position.z-icePos[1])<2.2;
  var onRoad;
  if(customRoute){
    onRoad=false;
    for(var rs=0;rs<7&&!onRoad;rs++){
      var ra2=ROUTE[rs],rb2=ROUTE[rs+1];
      var rdx=rb2[0]-ra2[0],rdz=rb2[1]-ra2[1],rl2=rdx*rdx+rdz*rdz||1;
      var rt=Math.max(0,Math.min(1,((driver.position.x-ra2[0])*rdx+(driver.position.z-ra2[1])*rdz)/rl2));
      if(Math.hypot(driver.position.x-(ra2[0]+rdx*rt),driver.position.z-(ra2[1]+rdz*rt))<4.6)onRoad=true;}
  }else{
    onRoad=Math.abs(driver.position.z)<5.5||Math.abs(Math.abs(driver.position.z)-12)<4.5||
      (Math.abs(driver.position.z)<16.5&&CROSS.some(function(cx){
        return Math.abs(driver.position.x-cx)<4.5;}));}
  var offRoad=!onRoad;
  /* Real car feel: one forward speed along the heading (no sideways slide),
     steering only works while moving and eases back to centre. */
  /* Keyboard / drive-pad / joystick / swipe are separate key sources:
     releasing one must not cancel a direction another still holds
     (e.g. pad tap while the joystick is held on phone landscape). */
  var pk=game.padKeys||{},jk=game.joyKeys||{},sk=game.swipeKeys||{};
  var up=canDrive&&(game.keys['w']||game.keys['arrowup']||pk.w||jk.w||sk.w);
  var down=canDrive&&(game.keys['s']||game.keys['arrowdown']||pk.s||jk.s||sk.s);
  var left=canDrive&&(game.keys['a']||game.keys['arrowleft']||pk.a||jk.a||sk.a);
  var right=canDrive&&(game.keys['d']||game.keys['arrowright']||pk.d||jk.d||sk.d);
  var grip=onIce?0.45:1;
  var maxSpeed=game.keys['shift']?16:12.5; /* units/sec, ~61 / 47 km/h shown */
  if(up)game.speed+=8.5*grip*dt*(1-Math.max(0,game.speed)/maxSpeed);
  if(down){
    if(game.speed>0.4)game.speed-=9.5*dt;        /* firm brake first */
    else game.speed=Math.max(-3,game.speed-3.2*dt); /* then slow reverse */
  }
  if(!up&&!down)game.speed-=game.speed*(offRoad?1.6:onIce?0.12:0.55)*dt;
  if(offRoad&&game.speed>3)game.speed-=4*dt;
  game.speed=Math.max(-3,Math.min(maxSpeed,game.speed));
  if(Math.abs(game.speed)<0.04&&!up&&!down)game.speed=0;
  var steerTarget=(left?1:0)-(right?1:0);
  game.steer+=(steerTarget-game.steer)*Math.min(1,dt*9);
  if(Math.abs(game.speed)>0.15){
    var turnRate=2.0*grip*Math.min(1,Math.abs(game.speed)/4)*(game.speed<0?-1:1);
    game.heading+=game.steer*turnRate*dt;
  }
  var fx=Math.sin(game.heading),fz=Math.cos(game.heading);
  driver.position.x=Math.max(-65,Math.min(65,driver.position.x+fx*game.speed*dt));
  driver.position.z=Math.max(-20,Math.min(20,driver.position.z+fz*game.speed*dt));
  driver.rotation.y=game.heading;
  driver.rotation.z=game.steer*0.045*Math.min(1,Math.abs(game.speed)/6);
  /* Warden does not drive: speedKmh/calm arrive via driver state sync.
     Recomputing from local speed (always 0) showed the warden 0 km/h
     all drill, and local penalties flickered safety between syncs. */
  if(canDrive)game.speedKmh=Math.round(Math.abs(game.speed)*3.8);
  game.topSpeed=Math.max(game.topSpeed,game.speedKmh);
  if(driver.userData.wheels)driver.userData.wheels.forEach(function(w){w.rotation.x+=game.speed*dt*2.6;});
  var blink=game.step>=1&&Math.sin(Date.now()/180)>0;
  if(driver.userData.blinkers)driver.userData.blinkers.forEach(function(b){b.visible=blink;});
  /* convoy lead: patrol drives the south road at a safe pace during task 5 */
  if(game.step===4&&(customRoute
      ?Math.hypot(patrol.position.x-ROUTE[5][0],patrol.position.z-ROUTE[5][1])>2.5
      :patrol.position.x<13)){
    if(customRoute){
      var pdx=ROUTE[5][0]-patrol.position.x,pdz=ROUTE[5][1]-patrol.position.z;
      var pl=Math.hypot(pdx,pdz)||1;
      patrol.position.x+=pdx/pl*5.5*dt;patrol.position.z+=pdz/pl*5.5*dt;
      patrol.rotation.y=Math.atan2(pdx,pdz);
    }else{patrol.position.x+=5.5*dt;patrol.rotation.y=Math.PI/2;}
    if(patrol.userData.wheels)patrol.userData.wheels.forEach(function(w){w.rotation.x+=dt*14;});
    var gap=Math.hypot(driver.position.x-patrol.position.x,driver.position.z-patrol.position.z);
    if(canDrive&&gap<4.2&&game.speedKmh>12){
      game.calm=Math.max(0,game.calm-3.2*dt);
      if(Date.now()-game.warnAt>3500){game.warnAt=Date.now();game.violations++;
        headsUp('⚠ Too close to convoy lead car — keep an 8-second gap in fog.');}}
  }
  /* Real collisions: stopped truck, patrol, dhaba building. Cut speed
     only on impact (|speed|>1.6): cutting every frame while pinned
     head-on equilibrates speed near 0.04, below the 0.15 steering
     threshold, so the heading could never change and the car stayed
     trapped against the wall/vehicle while the throttle was held.
     Between impacts speed rebuilds through the steering range and the
     car turns/slides away. One bump penalty per continuous contact. */
  var contact=false;
  var obstacles=[{o:truck,r:2.6},{o:patrol,r:1.8}];
  if(canDrive)obstacles.forEach(function(ob){
    var dx=driver.position.x-ob.o.position.x,dz=driver.position.z-ob.o.position.z;
    var d=Math.hypot(dx,dz);
    if(d<ob.r&&d>0.001){contact=true;
      driver.position.x=ob.o.position.x+dx/d*ob.r;
      driver.position.z=ob.o.position.z+dz/d*ob.r;
      if(Math.abs(game.speed)>1.6){
        if(!game._wasContact){game.calm=Math.max(0,game.calm-8);game.shake=10;
          game.bumps++;game.violations++;beep(120,0.25,'sawtooth');
          headsUp('💥 Hit a vehicle! In 20m fog that is the pileup. Safety -8');}
        game.speed*=0.3;}
    }});
  if(canDrive&&customRoute&&Math.hypot(driver.position.x-dhabaPos[0],driver.position.z-dhabaPos[1])<3.4){
    contact=true;
    var ddx=driver.position.x-dhabaPos[0],ddz=driver.position.z-dhabaPos[1];
    var dd=Math.hypot(ddx,ddz)||1;
    driver.position.x=dhabaPos[0]+ddx/dd*3.4;driver.position.z=dhabaPos[1]+ddz/dd*3.4;
    if(Math.abs(game.speed)>1.6){
      if(!game._wasContact){game.calm=Math.max(0,game.calm-8);game.bumps++;game.violations++;
        headsUp('💥 Hit the safe-stay building — park gently. Safety -8');}
      game.speed*=0.3;}
  }
  if(canDrive&&!customRoute&&Math.abs(driver.position.x-48)<4.2&&driver.position.z>16.8&&driver.position.z<22.4){
    contact=true;driver.position.z=16.8;
    if(Math.abs(game.speed)>1.6){
      if(!game._wasContact){game.calm=Math.max(0,game.calm-8);game.bumps++;game.violations++;
        headsUp('💥 Hit the dhaba wall — park gently. Safety -8');}
      game.speed*=0.3;}
  }
  game._wasContact=contact;
  /* safety is earned: speeding in fog and leaving the road both cost */
  if(canDrive&&game.speedKmh>game.speedLimit+5&&game.step<6){
    game.calm=Math.max(0,game.calm-(game.speedKmh-game.speedLimit)*0.055*dt);
    if(Date.now()-game.warnAt>4000){game.warnAt=Date.now();game.violations++;
      headsUp('⚠ '+game.speedKmh+' km/h in 20m fog — safe speed is '+game.speedLimit+'. Safety falling.');}
  }
  if(canDrive&&offRoad&&Math.abs(game.speed)>1){
    game.calm=Math.max(0,game.calm-1.6*dt);
    if(Date.now()-game.warnAt>4000){game.warnAt=Date.now();game.violations++;
      headsUp('⚠ Off the road in fog — get back on the marked route.');}
  }
  if(canDrive&&onIce&&Math.abs(game.speed)>5.5)game.calm=Math.max(0,game.calm-2.2*dt);
  /* warden spotlight: arrows only for the warden, never fight the driver */
  if(!game.solo&&game.role==='warden'){
    var sx=0,sz=0;
    if(game.keys['arrowup'])sz-=9*dt;if(game.keys['arrowdown'])sz+=9*dt;
    if(game.keys['arrowleft'])sx-=9*dt;if(game.keys['arrowright'])sx+=9*dt;
    if(game._joySpot){sx+=Math.max(-1,Math.min(1,game._joySpot.x/44))*9*dt;
      sz+=Math.max(-1,Math.min(1,game._joySpot.y/44))*9*dt;}
    spot.position.x=Math.max(-60,Math.min(60,spot.position.x+sx));
    spot.position.z=Math.max(-16,Math.min(16,spot.position.z+sz));
    /* Share the spotlight with the driver (throttled like driver
       state): without this the driver's spotlight never moved.
       Trailing send: movement stopping inside the 200ms throttle
       window used to drop the final position entirely (the send
       only fired on a tick that was still moving), leaving the
       driver's spotlight up to ~1.8 units from where the warden
       actually parked it. Mark dirty on move, flush when due. */
    if(sx||sz)game._spotDirty=true;
    if(game._spotDirty&&window.DhundhRealtime&&Date.now()-(game._spotAt||0)>200){
      game._spotAt=Date.now();game._spotDirty=false;
      DhundhRealtime.send({type:'warden',action:'spot',
        x:+spot.position.x.toFixed(2),z:+spot.position.z.toFixed(2)});}
  }
  spotLight.position.x=spot.position.x;spotLight.position.z=spot.position.z;
  game.crowd=Math.min(100,game.crowd+dt*0.35);
  if(!game.spotBonus&&Math.hypot(spot.position.x-truck.position.x,spot.position.z-truck.position.z)<2.2){
    game.spotBonus=true;headsUp('🎯 Warden spotlight on the stopped truck — pileup risk marked.');beep(780,0.18);}
  var obj=OBJECTIVES[Math.min(game.step,OBJECTIVES.length-1)];
  guideArrow.position.set(driver.position.x,3.1+(REDUCED_MOTION?0:Math.sin(Date.now()/300)*0.16),driver.position.z);
  guideArrow.rotation.order='YXZ';
  guideArrow.rotation.y=Math.atan2(obj.x-driver.position.x,obj.z-driver.position.z);
  guideArrow.rotation.x=Math.PI/2;
  marker.position.set(obj.x,1.7+(REDUCED_MOTION?0:Math.sin(Date.now()/280)*0.22),obj.z);
  pillar.position.set(obj.x,1.6,obj.z);
  game.near=Math.hypot(driver.position.x-obj.x,driver.position.z-obj.z)<3.0;
  if(!game.solo&&game.role!=='warden'&&window.DhundhRealtime&&
     Date.now()-(game._posAt||0)>200){game._posAt=Date.now();
    DhundhRealtime.send({type:'state',step:game.step,x:+driver.position.x.toFixed(2),
      z:+driver.position.z.toFixed(2),heading:+game.heading.toFixed(3),kmh:game.speedKmh,
      calm:Math.round(game.calm),wardenStage:game.wardenStage,
      speedLimit:game.speedLimit,convoy:!!game.convoy,
      endsInMs:Math.max(0,game.endsAt-Date.now()),
      patrolX:+patrol.position.x.toFixed(2),patrolHeading:+patrol.rotation.y.toFixed(3),
      route:customRoute?{points:ROUTE.map(function(p){
          return[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10];}),
        from:customRoute.from,to:customRoute.to,
        distanceKm:customRoute.distanceKm||null}:undefined});}
  if(game.near&&game.step===3&&game.wardenStage>=3)completeStep();
  if(game.playing&&game.near&&game.step===6&&game.speedKmh<=8)completeStep();
  if(!game.playing)return;
  if(Date.now()>game.endsAt){endGame(false,'⏱ Still in fog zone — patrol alerted, entry ramp closed.');return;}
  var left2=Math.max(0,Math.ceil((game.endsAt-Date.now())/1000));
  timerEl.textContent='⏱ '+left2+'s';
  hudEl.textContent=(canDrive&&game.near&&game.step!==3?'⌨️ PRESS E — ':'🎮 ')+obj.title+
    ' · '+game.speedKmh+' km/h · Safety '+Math.round(game.calm)+' · Fog '+Math.round(game.crowd)+'%';
}
function updateHud(){
  var wp=$('warden-panel');
  if(wp)wp.hidden=!game.playing||game.role!=='warden';
  var heldNow=!!game.playing&&onHold();
  if(heldNow){var nt0=$('na-title');if(nt0)nt0.textContent='WAIT: the Warden is checking the sensor and route. You start when they approve.';updateHud._wasHeld=true;}
  else if(updateHud._wasHeld){updateHud._wasHeld=false;updateHud._step=-1;}
  document.body.classList.toggle('role-warden',!!game.playing&&game.role==='warden');
  var vt=$('btn-view-toggle');if(vt)vt.style.display=(game.solo&&game.playing)?'none':'';
  if(game.playing&&game.role==='warden'&&!game.solo)renderWardenUI();
  condGroup.visible=overlayOn();
  ['w-speed','w-warn','w-convoy'].forEach(function(id){var b=$(id);if(!b)return;
    var lock=!game.solo&&game.wardenStage<3;b.disabled=lock;
    b.title=lock?'Approve the route first (Observe, Verify, Approve)':'';});
  var tl0=$('task-list');if(tl0&&!game.playing)tl0.hidden=true;
  var sp0=$('speedo');if(sp0&&!game.playing)sp0.hidden=true;
  var sc0=$('stats-card');if(sc0&&!game.playing)sc0.hidden=true;
  var na0=$('next-action');if(na0&&!game.playing)na0.hidden=true;
  if(!game.playing){applyRouteVisibility();return;}
  applyRouteVisibility();
  hazard.visible=game.step<3&&(!game._condLoaded||game.issues.length>0);
  var sp=$('speedo');if(sp){sp.hidden=(!game.solo&&game.role==='warden');$('speedo-kmh').textContent=game.speedKmh;
    $('speedo-limit').textContent=(game.convoy?'CONVOY ':'LIMIT ')+game.speedLimit;
    sp.classList.toggle('over',game.speedKmh>game.speedLimit+8);}
  var sc=$('stats-card');if(sc){sc.hidden=false;
    $('stat-safety').textContent=Math.round(game.calm);
    $('stat-vis').textContent=Math.max(8,Math.round((game.baseVis||20)-(game.crowd-46)*0.25))+' m'; /* starts at the worst live reading (KM 42 sensor: 20m) */
    $('stat-speed').textContent=game.speedKmh+' km/h';}
  var na=$('next-action');if(na){na.hidden=false;
    $('na-count').textContent=Math.min(game.step+1,7)+'/7';
    $('na-title').textContent=heldNow?'WAIT: the Warden is checking the sensor and route. You start when they approve.'
      :dispTitle(OBJECTIVES[Math.min(game.step,OBJECTIVES.length-1)]);
    var nw=document.querySelector('.na-warden');if(nw)nw.hidden=!!game.solo||game.wardenStage>=3; /* gone in solo, and once all 3 steps are green */
    [1,2,3].forEach(function(n){var el=$('na-w'+n);
      el.className=game.wardenStage>=n?'done':game.wardenStage===n-1?'active':'';});}
  var tl=$('task-list');if(tl){tl.hidden=false;
    if(updateHud._step!==game.step||updateHud._solo!==game.solo){updateHud._step=game.step;updateHud._solo=game.solo;
    $('task-items').innerHTML=OBJECTIVES.map(function(o,i){
      return '<li class="'+(i<game.step?'done':i===game.step?'active':'')+'"><i>'+
        (i<game.step?'✓':i+1)+'</i>'+dispTitle(o)+'</li>';}).join('');}}
}
var minimap=$('minimap');
function drawMinimap(){
  if(!minimap)return;var x=minimap.getContext('2d');
  /* Backing store was fixed at 168x118 while the CSS size is 168px
     (112/92px on phones): on a retina iPhone/laptop the route, task
     numbers and driver dot rendered blurry. Scale the backing store
     by devicePixelRatio (capped at 2) and draw in CSS-pixel space;
     the #minimap CSS width/height pin the display size. Re-checked
     every draw so browser zoom / monitor change stays sharp. */
  var dpr=Math.min(2,window.devicePixelRatio||1);
  if(minimap.width!==Math.round(168*dpr)){minimap.width=Math.round(168*dpr);minimap.height=Math.round(118*dpr);}
  x.setTransform(dpr,0,0,dpr,0,0);
  x.fillStyle='#eef3f7';x.fillRect(0,0,168,118);
  if(!routeRevealed()){
    /* 2-player driver, pre-route: fog only, no route line/dots */
    x.fillStyle='#dbe7ef';x.fillRect(0,0,168,118);
    x.fillStyle='rgba(255,255,255,.75)';
    for(var fi2=0;fi2<26;fi2++){x.beginPath();
      x.arc((fi2*53)%168,18+(fi2*37)%92,13+(fi2%4)*5,0,7);x.fill();}
    x.fillStyle='#10222e';x.font='bold 9px system-ui';x.textAlign='center';
    x.fillText('ROUTE HIDDEN',84,16);
    x.font='bold 8px system-ui';x.fillText('Warden verifying…',84,108);
    x.textAlign='left';
    function hx(px){return 84+px*1.22;} function hy(pz){return 59+pz*2.6;}
    x.fillStyle='#2563eb';x.beginPath();x.arc(hx(driver.position.x),hy(driver.position.z),6,0,7);x.fill();
    x.strokeStyle='#fff';x.lineWidth=2;x.stroke();
    x.fillStyle='#fff';x.font='bold 8px system-ui';x.textAlign='center';
    x.fillText('D',hx(driver.position.x),hy(driver.position.z)+3);x.textAlign='left';
    return;
  }

  function mx(px){return 84+px*1.22;} function my(pz){return 59+pz*2.6;}
  x.strokeStyle='#2e3440';x.lineCap='round';
  if(!customRoute){x.lineWidth=7;
    [-12,0,12].forEach(function(rz){x.beginPath();x.moveTo(mx(-64),my(rz));x.lineTo(mx(64),my(rz));x.stroke();});
    CROSS.forEach(function(cx){x.beginPath();x.moveTo(mx(cx),my(-16));x.lineTo(mx(cx),my(16));x.stroke();});}
  else{x.lineWidth=9;x.beginPath();
    ROUTE.forEach(function(pt,i){if(i===0)x.moveTo(mx(pt[0]),my(pt[1]));else x.lineTo(mx(pt[0]),my(pt[1]));});
    x.stroke();}
  x.strokeStyle='#4ade80';x.lineWidth=3;x.beginPath();
  ROUTE.forEach(function(pt,i){if(i===0)x.moveTo(mx(pt[0]),my(pt[1]));else x.lineTo(mx(pt[0]),my(pt[1]));});
  x.stroke();
  x.fillStyle='#10222e';x.font='bold 9px system-ui';x.fillText(customRoute?'YOUR ROUTE · 7 TASKS':'ROUTE · 7 TASKS',8,14);
  ROUTE.slice(1).forEach(function(pt,i){
    x.fillStyle=game.playing&&i<game.step?'#14c38e':game.playing&&i===game.step?'#ffb020':'#fff';
    x.beginPath();x.arc(mx(pt[0]),my(pt[1]),6,0,7);x.fill();
    x.strokeStyle='#10222e';x.lineWidth=1.5;x.stroke();
    x.fillStyle='#10222e';x.font='bold 8px system-ui';x.textAlign='center';
    x.fillText(String(i+1),mx(pt[0]),my(pt[1])+3);x.textAlign='left';});
  x.fillStyle='#2563eb';x.beginPath();x.arc(mx(driver.position.x),my(driver.position.z),6,0,7);x.fill();
  x.strokeStyle='#fff';x.lineWidth=2;x.stroke();
  x.fillStyle='#fff';x.font='bold 8px system-ui';x.textAlign='center';
  x.fillText('D',mx(driver.position.x),my(driver.position.z)+3);x.textAlign='left';
}

/* Warden camera fit (SAI photo 19 Dec): portrait phone rotated so the
   long route runs VERTICALLY and fills the screen (was a tiny strip);
   landscape/laptop shifted left so the right-side warden panel never
   covers the route. Returns {want,camPos}. */
function wardenCam(){
  var a=camera.aspect||1.78,zoom=game.zoom||1;
  if(a<0.9){var fit=Math.max(1.7,Math.min(3.4,1.38/a))*zoom;
    return{want:new THREE.Vector3(16,0,0),
      camPos:new THREE.Vector3(16+22*fit,58*fit,0)};}
  var fit2=Math.max(1,Math.min(4.6,2.35/a))*1.42*zoom;
  var visW=53.9*fit2*a; /* approx visible world width at route */
  var off=Math.min(26,visW*0.17);
  return{want:new THREE.Vector3(off,0,0),
    camPos:new THREE.Vector3(off,58*fit2,26*fit2)};}
var camTarget=new THREE.Vector3(0,1.1,0),clock=new THREE.Clock();
/* The render loop ran at full rate even with the stage scrolled far
   off-screen (reading the live fog app / AWS sections below), burning
   phone GPU/battery on a scene nobody could see. Pause rendering
   while the stage is out of view — but never mid-drill: gameTick and
   the wall-clock timer must keep running if a player scrolls away. */
var stageVisible=true;
if(window.IntersectionObserver&&mount){
  new IntersectionObserver(function(entries){
    stageVisible=!!(entries[0]&&entries[0].isIntersecting);
  },{threshold:0.01}).observe(mount);}
function animate(){
  requestAnimationFrame(animate);
  if(!stageVisible&&!game.playing){animate._last=performance.now();return;}
  var t=clock.getElapsedTime();
  var nowMs=performance.now();var dt=Math.min(0.05,Math.max(0.001,(nowMs-(animate._last||nowMs))/1000));animate._last=nowMs;
  /* Particle drift scaled by dt: fixed per-frame steps made snow/fog
     move twice as fast on 120Hz screens as on 60Hz ones. */
  if(!REDUCED_MOTION){
  var pos=fogGeo.attributes.position;
  for(var i=0;i<pos.count;i+=7){var fx=pos.getX(i)+0.72*dt;if(fx>62)fx=-62;pos.setX(i,fx);}
  pos.needsUpdate=true;
  var sp2=snowGeo.attributes.position;
  for(var sj=0;sj<sp2.count;sj+=3){var sy=sp2.getY(sj)-2.7*dt;if(sy<0)sy=9;
    sp2.setY(sj,sy);sp2.setX(sj,sp2.getX(sj)+Math.sin(t*2+sj)*0.48*dt);}
  sp2.needsUpdate=true;}
  sensorEye.material.color.setHex(REDUCED_MOTION||Math.sin(t*4)>0?0x38bdf8:0xff5c39);
  signalLamps.forEach(function(sl){
    /* warden holds the signal green on the safe route; others cycle */
    var phase=(game.playing&&sl.off===game.step)?2:Math.floor(t/2.2+sl.off)%3;
    sl.lamp.material.color.setHex(phase===sl.idx?sl.color:0x334155);});
  sensorEyes.forEach(function(sn,i){var pulse=REDUCED_MOTION?1:1+Math.sin(t*3.2+i*1.4)*0.22;sn.eye.scale.set(pulse,pulse,pulse);});
  if(REDUCED_MOTION){patrolRed.visible=true;patrolBlue.visible=true;}
  else{patrolRed.visible=Math.sin(t*9)>0;patrolBlue.visible=!patrolRed.visible;}
  taskRings.forEach(function(ring,i){
    var active=game.playing&&i===game.step,done=game.playing&&i<game.step;
    ring.material.color.setHex(done?0x14c38e:active?0xf4b942:0x94a3b8);
    ring.material.opacity=active?(REDUCED_MOTION?0.85:0.65+Math.sin(t*5)*0.3):done?0.75:0.28;
    var sc=active&&!REDUCED_MOTION?1+Math.sin(t*5)*0.1:1;ring.scale.set(sc,sc,1);});
  gameTick(dt);
  dLabel.position.set(driver.position.x,3.4,driver.position.z);
  dLabel.visible=!(game.playing&&game.camMode===0);
  if((animate._f=(animate._f||0)+1)%2===0){drawMinimap();updateHud();}
  if(game.playing){
    var want,camPos;
    if(game.camMode===1){var wc=wardenCam();want=wc.want;camPos=wc.camPos;
      scene.fog.near=14;scene.fog.far=420;}
    else if(game.camMode===2){if(scene.fog.far>60){var fb=[[9,34],[8,30],[7,27],[10,38],[11,42],[9,34],[15,52]][Math.min(game.step,6)];scene.fog.near=fb[0];scene.fog.far=fb[1];}
      want=new THREE.Vector3(driver.position.x+Math.sin(game.heading)*3,1,driver.position.z+Math.cos(game.heading)*3);
      camPos=new THREE.Vector3(driver.position.x-Math.sin(game.heading)*10.5,5.4,driver.position.z-Math.cos(game.heading)*10.5);}
    else{if(scene.fog.far>60){var fb2=[[9,34],[8,30],[7,27],[10,38],[11,42],[9,34],[15,52]][Math.min(game.step,6)];scene.fog.near=fb2[0];scene.fog.far=fb2[1];}
      /* Player 1 first-person: inside car, thick fog ahead */
      var fx2=Math.sin(game.heading),fz2=Math.cos(game.heading);
      camera.position.set(driver.position.x+fx2*1.15,1.38,driver.position.z+fz2*1.15);
      camera.lookAt(driver.position.x+fx2*10,1.1,driver.position.z+fz2*10);
      camTarget.set(driver.position.x,1.1,driver.position.z);camPos=null;}
    /* Camera smoothing/shake scaled by dt (same frame-rate class as the
       snow/fog particles): fixed per-frame lerp converged twice as fast
       on 120Hz screens and lagged/swam on 30Hz ones. */
    if(camPos){camTarget.lerp(want,1-Math.pow(1-0.14,dt*60));
      camera.position.lerp(camPos,1-Math.pow(1-0.12,dt*60));
      camera.lookAt(camTarget.x,1.1,camTarget.z);}
    if(game.shake>0){game.shake=Math.max(0,game.shake-dt*60);
      if(!REDUCED_MOTION){camera.position.x+=(Math.random()-0.5)*0.14;
        camera.position.y+=(Math.random()-0.5)*0.1;}}
    pillar.material.opacity=REDUCED_MOTION?0.14:0.1+Math.abs(Math.sin(t*3))*0.07;
  }else if(game._viewPicked){
    /* pre-game view buttons: show the actual driver/warden/behind-car view */
    if(game.camMode===1){
      var wc2=wardenCam();camera.position.copy(wc2.camPos);
      scene.fog.near=14;scene.fog.far=420;
      camera.lookAt(wc2.want.x,1.1,wc2.want.z);}
    else if(game.camMode===2){scene.fog.near=9;scene.fog.far=34;
      camera.position.set(driver.position.x-Math.sin(game.heading)*10.5,5.4,
        driver.position.z-Math.cos(game.heading)*10.5);
      camera.lookAt(driver.position.x+Math.sin(game.heading)*3,1,
        driver.position.z+Math.cos(game.heading)*3);}
    else{scene.fog.near=9;scene.fog.far=34;
      var fx3=Math.sin(game.heading),fz3=Math.cos(game.heading);
      camera.position.set(driver.position.x+fx3*1.15,1.38,driver.position.z+fz3*1.15);
      camera.lookAt(driver.position.x+fx3*10,1.1,driver.position.z+fz3*10);}
  }else{
    theta+=(dragging||REDUCED_MOTION)?0:0.0016*dt*60; /* idle orbit: same speed at any refresh rate; still under reduced motion (drag still orbits) */
    camera.position.set(radius*Math.sin(phi)*Math.sin(theta),radius*Math.cos(phi)+2.4,
      radius*Math.sin(phi)*Math.cos(theta));
    camera.lookAt(0,1.2,0);
  }
  renderer.render(scene,camera);
}
animate();
})();
