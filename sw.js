const APP='flyrute-app-v5',FILES=['./','index.html','app.js','view3d.js','maplibre-gl.js','manifest.json','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(APP).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
// drop older app versions, never the saved map tiles
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('flyrute-app-')&&k!==APP).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 if(new URL(e.request.url).origin!==location.origin){ // map tiles: saved copy first
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));return;}
 // app files: newest when online, saved copy in flight mode or when the network hangs
 e.respondWith((async()=>{
  const app=await caches.open(APP),saved=await app.match(e.request,{ignoreSearch:true});
  const net=fetch(e.request).then(r=>{if(r.ok)app.put(e.request,r.clone());return r;});
  if(!saved)return net;
  net.catch(()=>{});
  return Promise.race([net,new Promise(ok=>setTimeout(ok,4000,saved))]).catch(()=>saved);
 })());
});
