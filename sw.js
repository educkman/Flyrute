const APP='flyrute-app-v2',FILES=['./','index.html','app.js','manifest.json','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(APP).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 if(new URL(e.request.url).origin!==location.origin){ // map tiles: saved copy first
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));return;}
 // app files: newest when online, saved copy in flight mode
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(APP).then(a=>a.put(e.request,c));}return r;})
  .catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
