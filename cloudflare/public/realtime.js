/* DhundhSafe realtime: same-origin WebSocket (/ws on src/server.js) when configured, BroadcastChannel local mode otherwise.
   Local mode = two tabs/windows on same device share one live road, no AWS needed. */
(function(){
'use strict';
var channel=null,socket=null,handler=null,roomCode='LOCAL',queue=[],retries=0,roleName='driver',gen=0,retryPending=false;
function emit(msg){if(handler)handler(msg);}
/* Null every handler before closing: a message/open event already queued
   by the old room's socket/channel must not emit into the new room's
   handler (or flush the new queue through the old socket). */
function teardown(){
  if(socket){try{socket.onmessage=null;socket.onopen=null;socket.onclose=null;socket.close();}catch(e){}socket=null;}
  if(channel){try{channel.onmessage=null;channel.close();}catch(e){}channel=null;}
}
/* A queued partner-left message must survive leaving the room: switching
   to a new room, going solo (disconnect), or sitting in reconnect backoff
   used to clear the queue before the old socket ever opened, so the
   partner was never told. Deliver it on the old socket if it is still
   connecting, or on a one-off socket to the old room during backoff.
   Call before roomCode/roleName change; detaches a connecting socket so
   teardown does not close it before it can send. */
function deliverDepartures(){
  var msgs=queue.filter(function(m){return m.type==='left';});
  if(!msgs.length)return;
  var sent=false;
  function sendAll(s){
    if(sent)return;sent=true;
    msgs.forEach(function(m){try{s.send(JSON.stringify(m));}catch(e){}});
    try{s.close();}catch(e){}
  }
  if(socket&&socket.readyState===0){
    var old=socket;socket=null; /* detach: teardown must not close it */
    old.onmessage=null;old.onclose=null;
    old.onopen=function(){sendAll(old);};
    old.onerror=function(){try{old.close();}catch(e){}};
    setTimeout(function(){if(!sent){try{old.close();}catch(e){}}},10000);
    return;
  }
  if(socket&&socket.readyState===1){sendAll(socket);return;}
  var url=window.DHUNDH_WS_URL||'';
  if(url&&/^wss?:\/\//.test(url)){
    try{
      var s=new WebSocket(url+'?room='+encodeURIComponent(roomCode)+
        '&role='+encodeURIComponent(roleName));
      s.onopen=function(){sendAll(s);};
      s.onerror=function(){try{s.close();}catch(e){}};
      setTimeout(function(){if(!sent){try{s.close();}catch(e){}}},10000);
    }catch(e){}
  }
}
window.DhundhRealtime={
  mode:'local',
  connect:function(room,role,onMessage,keepQueue){
    /* Re-connecting to the same room/role (lobby -> briefing -> startGame
       all call connect) must not tear down a live/connecting socket or
       clear its queue: a join/warden message queued while the socket was
       still connecting was silently dropped at drill start. The internal
       backoff reconnect passes keepQueue and must bypass this guard. */
    if(!keepQueue&&handler&&roomCode===(room||'LOCAL')&&
       roleName===(role||'driver')&&
       (channel||(socket&&socket.readyState!==3)||this.mode==='unavailable'||
        (this.mode==='websocket'&&retryPending))){
      handler=onMessage;return this.mode;}
    if(!keepQueue)deliverDepartures(); /* queued left goes to the old room, not the new queue */
    gen++;var myGen=gen;retryPending=false;if(!keepQueue){queue=[];retries=0;} /* fresh room gets fresh reconnect budget */
    teardown();
    roomCode=room||'LOCAL';handler=onMessage;roleName=role||'driver';
    var url=window.DHUNDH_WS_URL||'';
    if(url&&/^wss?:\/\//.test(url)){
      try{
        socket=new WebSocket(url+'?room='+encodeURIComponent(roomCode)+'&role='+encodeURIComponent(role||'driver'));
        this.mode='websocket';
        socket.onmessage=function(e){if(myGen!==gen)return;try{emit(JSON.parse(e.data));}catch(err){}};
        socket.onopen=function(){if(myGen!==gen)return;retries=0;emit({type:'connected',mode:'websocket'});
          queue.splice(0).forEach(function(m){socket.send(JSON.stringify(m));});};
        socket.onclose=function(){
          if(myGen!==gen)return; /* a newer connect superseded this socket */
          /* retryPending distinguishes the final backoff wait (retries
             already 5, reconnect still coming: queue sends, and a
             same-room connect() must not tear down/clear the queue)
             from retries exhausted (disconnected: sends drop). */
          if(retries<5){retries++;retryPending=true;setTimeout(function(){
            if(myGen===gen)window.DhundhRealtime.connect(roomCode,roleName,handler,true);},1000*retries);}
          else emit({type:'disconnected'});};
        return this.mode;
      }catch(e){socket=null;
        /* A configured WebSocket that cannot even be constructed
           (invalid/misrouted URL, mixed-content block) must not fall
           through to BroadcastChannel below: that only syncs tabs on
           this device, so the partner on another phone would never
           join while this screen claimed a local connection. Surface
           it as disconnected, like exhausted reconnect retries. */
        this.mode='unavailable';
        emit({type:'disconnected',reason:'websocket-unavailable'});
        return this.mode;}
    }
    /* BroadcastChannel can exist but throw on construction (sandboxed
       iframe / some file-preview contexts): an uncaught throw here
       broke openLobby/startGame before the drill could start, instead
       of falling into the unavailable path below. */
    var bc=null;
    if('BroadcastChannel' in window){
      try{bc=new BroadcastChannel('dhundhsafe-'+roomCode);}catch(e){bc=null;}
    }
    if(bc){
      this.mode='local';
      channel=bc;
      channel.onmessage=function(e){if(myGen!==gen)return;emit(e.data);};
      emit({type:'connected',mode:'local'});
    }else{
      /* No BroadcastChannel (old browser) and no WebSocket: sends
         would silently drop and the lobby would wait forever for a
         partner who can never sync. Say so instead of claiming a
         local connection that does not exist. */
      this.mode='unavailable';
      emit({type:'disconnected',reason:'no-broadcastchannel'});
    }
    return this.mode;
  },
  disconnect:function(){
    deliverDepartures(); /* solo path: queued left must still reach the partner */
    gen++;queue=[];handler=null;retries=0;retryPending=false;
    teardown();
    this.mode='local';
  },
  send:function(msg){
    var payload=Object.assign({room:roomCode,at:Date.now()},msg||{});
    if(socket&&socket.readyState===1){socket.send(JSON.stringify(payload));return true;}
    /* A partner-left after reconnect retries are exhausted (socket
       closed, retryPending false) used to drop here, so the queue
       deliverDepartures() drains on disconnect/connect was empty and
       the partner was never told — even though its one-off socket
       could still reach the old room if the network came back.
       Queue left in aws mode regardless; every in-page exit calls
       disconnect()/connect() right after, which delivers it. */
    if((socket&&socket.readyState!==3)||(this.mode==='websocket'&&retryPending)||
       (this.mode==='websocket'&&payload.type==='left')){
      queue.push(payload);
      /* cap the backoff queue: drop oldest position state first, keep warden/pause */
      while(queue.length>40){
        var si=queue.findIndex(function(m){return m.type==='state'&&!m.ended;});
        queue.splice(si>=0?si:0,1);}
      return true;}
    if(channel){channel.postMessage(payload);return true;}
    return false;
  }
};
})();
