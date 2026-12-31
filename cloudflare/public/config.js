/* DhundhSafe runtime config — Cloudflare Workers build.
   Frontend, /api and /ws are all served by the Worker on ONE
   origin, so both URLs are derived from the page's own origin:
   https page -> wss://same-host/ws, http (localhost) -> ws://.
   On file:// (offline preview) both stay empty, which keeps the
   demo-data + BroadcastChannel two-tab fallback working. */
(function(){
  if(location.protocol==='http:'||location.protocol==='https:'){
    window.DHUNDH_API_URL=location.origin;
    window.DHUNDH_WS_URL=(location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws';
  }else{
    window.DHUNDH_API_URL='';
    window.DHUNDH_WS_URL='';
  }
})();
