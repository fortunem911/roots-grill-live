/* Roots Grill Cloud: public read-only display player. No admin credentials. */
(function () {
  'use strict';
  var portrait = !!document.getElementById('portraitScreen');
  var display = portrait ? 'portrait' : 'landscape';
  var endpoint = 'https://zvezbdoghzbrsvxazfwo.supabase.co/functions/v1/display-state?display=' + display;
  var publishable = 'sb_publishable_IpUt3RpCm0f9Hlyiy_lRkA_GOuhS1pO';
  var stage = document.getElementById('slideshow');
  var screen = document.getElementById('portraitScreen');
  var fallback = document.getElementById('portraitFallback');

  var host=portrait?screen.parentNode:stage;
  if(!host)return;
  if(screen)screen.style.display='none';
  var items=[],active=null,media=null,timer=null,watch=null,serial=0,refreshing=false,stopped=false,paused=false,objectUrl=null;
  var cacheName='roots-grill-media-v1', storageKey='rg-playlist-v1-'+display;
  var cacheBusy=false, cacheController=null, videoLocked=false, pendingList=null;
  function valid(i){try{return i && i.id && (i.display||display)===display && new URL(i.url).protocol==='https:';}catch(e){return false;}}
  function video(i){return String(i.mimeType||'').indexOf('video/')===0;}
  function clear(){if(cacheController)cacheController.abort();videoLocked=false;serial++;clearTimeout(timer);clearInterval(watch);if(media){if(media.tagName==='VIDEO'){media.pause();media.removeAttribute('src');media.load();}media.remove();media=null;}if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}}
  function report(i,d){window.dispatchEvent(new CustomEvent('roots-grill-media-started',{detail:{mediaId:String(i.id),mediaName:String(i.originalName||i.filename||i.id),startedAt:new Date().toISOString(),durationMs:d}}));}
  function next(){videoLocked=false;if(pendingList!==null){items=pendingList;pendingList=null;}var n=active?items.findIndex(function(i){return i.id===active.id;}):-1;show(items.length?items[(n+1)%items.length]:null);}
  async function cached(i){try{if(!window.caches)return null;var c=await caches.open(cacheName);var r=await c.match(i.url);return r?await r.blob():null;}catch(e){return null;}}
  // Emergency mode: fetch once, play the downloaded blob, and retain existing cached media.
  var cacheFailures={};
  async function downloadOnce(i){
    if(!window.caches||!navigator.onLine||cacheFailures[i.url]>Date.now()||typeof AbortController==='undefined')return null;
    var controller=new AbortController(),timeout=setTimeout(function(){controller.abort();},30000);
    cacheController=controller;
    try{
      var c=await caches.open(cacheName);
      var r=await fetch(i.url,{mode:'cors',signal:controller.signal});
      if(!r.ok)throw Error('Media download failed');
      var b=await r.blob();
      if(b.size<=50*1024*1024){
        try{
          var keys=await c.keys();
          // Do not evict existing files or churn a large playlist.
          if(keys.length<80)await c.put(i.url,new Response(b,{headers:{'Content-Type':b.type||i.mimeType||'application/octet-stream'}}));
        }catch(e){cacheFailures[i.url]=Date.now()+300000;}
      }
      return b;
    }catch(e){cacheFailures[i.url]=Date.now()+300000;return null;}
    finally{clearTimeout(timeout);if(cacheController===controller)cacheController=null;}
  }
  async function show(i){
    clear();active=i||null;if(stopped||paused||!i)return;
    videoLocked=video(i);if(cacheController)cacheController.abort();
    var token=serial,started=false,lastTime=0,lastProgress=Date.now();
    var b=await cached(i);if(token!==serial||stopped||paused)return;if(!b)b=await downloadOnce(i);if(token!==serial||stopped||paused)return;
    var m=document.createElement(video(i)?'video':'img');media=m;
    m.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000;border:0;';
    if(fallback)fallback.style.display='none';
    function advance(){if(token===serial){videoLocked=false;next();}}
    function fail(){if(token!==serial)return;clearTimeout(timer);clearInterval(watch);timer=setTimeout(advance,3000);}
    function start(){if(token!==serial||started)return;started=true;clearTimeout(timer);lastProgress=Date.now();report(i,video(i)?(Number.isFinite(m.duration)?Math.round(m.duration*1000):null):10000);if(!video(i)){timer=setTimeout(advance,10000);}}
    m.onerror=fail;
    if(video(i)){m.muted=true;m.defaultMuted=true;m.playsInline=true;m.setAttribute('playsinline','');m.preload='auto';m.loop=false;m.controls=false;m.onplaying=start;m.onended=advance;watch=setInterval(function(){if(token!==serial)return;if(m.currentTime>lastTime+0.05){lastTime=m.currentTime;lastProgress=Date.now();}if(Date.now()-lastProgress>45000)fail();},5000);}
    else m.onload=start;
    timer=setTimeout(fail,45000);
    host.appendChild(m);
    if(b)objectUrl=URL.createObjectURL(b);
    m.src=objectUrl||i.url;
    if(video(i)){var p=m.play();if(p&&p.catch)p.catch(fail);}
  }
  async function pruneRemoved(previous,list){
    if(!window.caches)return;
    try{
      var keep=list.map(function(i){return i.url;});
      var other=JSON.parse(localStorage.getItem('rg-playlist-v1-'+(portrait?'landscape':'portrait'))||'[]');
      if(Array.isArray(other))other.forEach(function(i){if(i&&i.url)keep.push(i.url);});
      var c=await caches.open(cacheName);
      for(var i=0;i<previous.length;i++){
        var url=previous[i].url;
        if(keep.indexOf(url)<0)await c.delete(url);
      }
    }catch(e){}
  }
  function apply(state){if(!state||!Array.isArray(state.items))return;var previous=pendingList!==null?pendingList:items;var list=(Array.isArray(state.items)?state.items:[]).filter(valid);try{localStorage.setItem(storageKey,JSON.stringify(list));}catch(e){}pruneRemoved(previous,list);if(videoLocked){pendingList=list;return;}items=list;pendingList=null;if(!list.length){clear();active=null;return;}if(!active||!list.some(function(i){return i.id===active.id&&i.url===active.url;}))show(list[0]);}
  async function refresh(){if(stopped||paused||refreshing||!navigator.onLine)return;refreshing=true;var c=typeof AbortController!=='undefined'?new AbortController():null;var t=c?setTimeout(function(){c.abort();},8000):null;try{var r=await fetch(endpoint+'&_='+Date.now(),{headers:{apikey:publishable},cache:'no-store',signal:c?c.signal:undefined});if(r.ok&&!stopped&&!paused)apply(await r.json());}catch(e){}finally{clearTimeout(t);refreshing=false;}}
  window.addEventListener('roots-grill-player-stop',function(){stopped=true;clear();clearInterval(poll);});
  window.addEventListener('roots-grill-player-pause',function(){paused=true;clear();});
  window.addEventListener('roots-grill-player-resume',function(){if(!paused||stopped)return;paused=false;show(active||items[0]);refresh();});
  try{items=JSON.parse(localStorage.getItem(storageKey)||'[]').filter(valid);}catch(e){}
  if(items.length)show(items[0]);
  refresh();var poll=setInterval(refresh,300000);window.addEventListener('online',refresh);
})();
