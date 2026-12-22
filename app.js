'use strict';
const $=id=>document.getElementById(id), R=Math.PI/180;
const TILE=(z,x,y)=>`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`;
const CACHE='flyrute-tiles-v1', MINZ=4;
const OSL={c:'OSL',name:'Oslo Gardermoen (OSL)',city:'Oslo',lat:60.1939,lon:11.1004}, ATH={c:'ATH',name:'Athens Airport (ATH)',city:'Athens',lat:37.9364,lon:23.9445};
const CITIES=[['Oslo',59.91,10.75],['Gothenburg',57.71,11.97],['Copenhagen',55.68,12.57],['Malmö',55.6,13.0],['Gdansk',54.35,18.65],['Berlin',52.52,13.4],['Poznan',52.41,16.93],['Warsaw',52.23,21.01],['Wroclaw',51.11,17.04],['Krakow',50.06,19.94],['Vienna',48.21,16.37],['Bratislava',48.15,17.11],['Budapest',47.5,19.04],['Belgrade',44.79,20.45],['Sofia',42.7,23.32],['Skopje',42.0,21.43],['Thessaloniki',40.64,22.94],['Athens',37.98,23.73]];
let from=OSL,to=ATH,mode='live',t=0,zoom=7,headUp=true,gpsId=null,gpsOffset=0,last=0;

const vec=p=>[Math.cos(p.lat*R)*Math.cos(p.lon*R),Math.cos(p.lat*R)*Math.sin(p.lon*R),Math.sin(p.lat*R)];
function pos(f){ // point on the great circle, f = 0..1
 const a=vec(from),b=vec(to),d=Math.acos(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]);
 const s=Math.sin((1-f)*d)/Math.sin(d),u=Math.sin(f*d)/Math.sin(d),v=a.map((x,i)=>s*x+u*b[i]);
 return {lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))/R,lon:Math.atan2(v[1],v[0])/R};
}
function km(a,b){const x=vec(a),y=vec(b);return 6371*Math.acos(Math.min(1,x[0]*y[0]+x[1]*y[1]+x[2]*y[2]));}
function merc(p,z){const n=256*2**z,s=Math.sin(p.lat*R);return [(p.lon+180)/360*n,(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n];}

function corridor(maxz){
 const set=new Map(),total=km(from,to);
 for(let z=MINZ;z<=maxz;z++){
  // wider strip at low zoom so the screen stays filled when zoomed out
  const half=z<=6?600:z===7?300:z===8?160:100;
  for(let i=0;i<=400;i++){
   const p=pos(i/400),[x,y]=merc(p,z),r=half/(40075*Math.cos(p.lat*R)/(256*2**z));
   for(let tx=Math.floor((x-r)/256);tx<=Math.floor((x+r)/256);tx++)
    for(let ty=Math.floor((y-r)/256);ty<=Math.floor((y+r)/256);ty++)
     if(tx>=0&&ty>=0&&tx<2**z&&ty<2**z)set.set(`${z}/${tx}/${ty}`,[z,tx,ty]);
  }
 }
 return [...set.values()];
}
let busy=false;
async function download(){
 if(busy)return;
 if(!('caches' in window)){$('status').textContent='Needs https (or localhost) to save maps.';return;}
 busy=true;
 try{
  navigator.storage?.persist?.();
  const cache=await caches.open(CACHE),list=corridor(+$('det').value);
  let done=0,fail=0,bytes=0,i=0;
  const worker=async()=>{while(i<list.length){const u=TILE(...list[i++]);
   try{let r=await cache.match(u);
    if(!r){r=await fetch(u,{mode:'cors'});if(!r.ok)throw 0;await cache.put(u,r.clone());}
    bytes+=(await r.blob()).size;}catch(e){fail++;}
   $('status').textContent=`${++done} / ${list.length} tiles, ${(bytes/1e6).toFixed(1)} MB`;}};
  await Promise.all([1,2,3,4].map(worker));
  $('status').textContent=fail?`${fail} of ${list.length} tiles failed. Press Download again.`:`Ready for flight mode: ${list.length} tiles, ${(bytes/1e6).toFixed(1)} MB.`;
  tiles.clear();
 }catch(e){$('status').textContent='Could not save the map: '+e.message;}
 busy=false;
}

const tiles=new Map();
function tile(z,x,y){
 const k=`${z}/${x}/${y}`;let e=tiles.get(k);
 if(!e){e={img:new Image(),ok:false};tiles.set(k,e);e.img.crossOrigin='anonymous';
  e.img.onload=()=>e.ok=true;e.img.onerror=()=>setTimeout(()=>tiles.delete(k),5000);e.img.src=TILE(z,x,y);
  if(tiles.size>300)tiles.delete(tiles.keys().next().value);}
 return e.ok?e.img:null;
}
const cv=$('c'),g=cv.getContext('2d');
function draw(){
 const dpr=Math.min(devicePixelRatio||1,2),W=innerWidth,H=innerHeight;
 if(cv.width!==Math.round(W*dpr)){cv.width=Math.round(W*dpr);}
 if(cv.height!==Math.round(H*dpr)){cv.height=Math.round(H*dpr);}
 g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#08121f';g.fillRect(0,0,W,H);
 const p=pos(t),z=Math.max(MINZ,Math.min(+$('det').value,Math.round(zoom))),sc=2**(zoom-z);
 const [cx,cy]=merc(p,z),[ax,ay]=merc(pos(Math.max(0,t-.002)),z),[bx,by]=merc(pos(Math.min(1,t+.002)),z);
 const heading=Math.atan2(bx-ax,-(by-ay)),rot=headUp?-heading:0;
 g.save();g.translate(W/2,H/2);g.rotate(rot);g.scale(sc,sc);
 const r=Math.hypot(W,H)/2/sc;
 for(let x=Math.floor((cx-r)/256);x<=Math.floor((cx+r)/256);x++)
  for(let y=Math.floor((cy-r)/256);y<=Math.floor((cy+r)/256);y++){
   // fall back to a coarser tile when the sharp one is outside the saved strip
   for(let d=0;z-d>=MINZ;d++){const img=tile(z-d,x>>d,y>>d);
    if(img){const n=256/2**d;g.drawImage(img,(x&((1<<d)-1))*n,(y&((1<<d)-1))*n,n,n,x*256-cx,y*256-cy,256.5,256.5);break;}}
  }
 const line=(a,b,col)=>{g.beginPath();for(let i=0;i<=200;i++){const [x,y]=merc(pos(a+(b-a)*i/200),z);g.lineTo(x-cx,y-cy);}g.strokeStyle=col;g.lineWidth=3/sc;g.stroke();};
 line(0,t,'#ff8a3d');g.setLineDash([8/sc,8/sc]);line(t,1,'#fff');g.setLineDash([]);
 g.restore();
 g.font='13px system-ui';g.lineWidth=3;g.strokeStyle='#000';g.fillStyle='#fff';
 for(const [name,lat,lon] of CITIES){const [x,y]=merc({lat,lon},z),dx=(x-cx)*sc,dy=(y-cy)*sc;
  const sx=W/2+dx*Math.cos(rot)-dy*Math.sin(rot),sy=H/2+dx*Math.sin(rot)+dy*Math.cos(rot);
  if(sx<0||sy<0||sx>W||sy>H)continue;
  g.beginPath();g.arc(sx,sy,3,0,7);g.fill();g.strokeText(name,sx+6,sy+4);g.fillText(name,sx+6,sy+4);}
 // airports: the route ends in a dot, labelled on the side away from the city name
 const screen=q=>{const [x,y]=merc(q,z),dx=(x-cx)*sc,dy=(y-cy)*sc;
  return [W/2+dx*Math.cos(rot)-dy*Math.sin(rot),H/2+dx*Math.sin(rot)+dy*Math.cos(rot)];};
 for(const a of [from,to]){const [sx,sy]=screen(a),city=CITIES.find(c=>c[0]===a.city);
  const left=screen({lat:city[1],lon:city[2]})[0]>=sx;
  g.beginPath();g.arc(sx,sy,8,0,7);g.fillStyle='#ff8a3d';g.fill();g.strokeStyle='#fff';g.lineWidth=2.5;g.stroke();
  g.textAlign=left?'right':'left';g.font='bold 14px system-ui';g.lineWidth=3;g.strokeStyle='#000';g.fillStyle='#fff';
  const tx=sx+(left?-13:13);g.strokeText(a.name,tx,sy+5);g.fillText(a.name,tx,sy+5);g.textAlign='left';}
 $('needle').style.transform=`rotate(${rot}rad)`;
 $('compass').style.top=$('top').getBoundingClientRect().bottom+8+'px';
 g.save();g.translate(W/2,H/2);g.rotate(heading+rot);g.fillStyle='#fff';g.strokeStyle='#d96a2b';g.lineWidth=2;
 g.beginPath();[[0,-20],[3,-14],[3,-5],[19,5],[19,9],[3,4],[2,13],[8,18],[8,20],[0,18],[-8,20],[-8,18],[-2,13],[-3,4],[-19,9],[-19,5],[-3,-5],[-3,-14]].forEach(q=>g.lineTo(...q));
 g.closePath();g.fill();g.stroke();g.restore();
 const left=Math.round((1-t)*+$('dur').value);
 $('title').textContent=`${from.c} → ${to.c}`;
 $('info').textContent=`${Math.round((1-t)*km(from,to))} km, ${Math.floor(left/60)} h ${left%60} min left`;
}
function frame(now){
 const dt=Math.min(.1,(now-last)/1000);last=now;
 if(mode==='live'){const dep=new Date($('dep').value).getTime(),dur=+$('dur').value*60000;
  t=dep&&dur>0?Math.max(0,Math.min(1,(Date.now()+gpsOffset-dep)/dur)):0;}
 else if(mode==='play'){t=Math.min(1,t+dt/90);}
 $('slider').value=t*1000;draw();requestAnimationFrame(frame);
}
function setMode(m){mode=m;$('live').classList.toggle('on',m==='live');$('play').classList.toggle('on',m==='play');}
function save(){try{localStorage.flyrute=JSON.stringify({dep:$('dep').value,dur:$('dur').value,det:$('det').value,rev:from===ATH});}catch(e){}}
function gps(){
 if(gpsId!==null){navigator.geolocation.clearWatch(gpsId);gpsId=null;gpsOffset=0;$('gps').classList.remove('on');$('gps').textContent='GPS';return;}
 $('gps').classList.add('on');$('gps').textContent='GPS…';
 gpsId=navigator.geolocation.watchPosition(e=>{
  const me={lat:e.coords.latitude,lon:e.coords.longitude};let best=0,d=1e9;
  for(let i=0;i<=1000;i++){const x=km(me,pos(i/1000));if(x<d){d=x;best=i/1000;}}
  const dep=new Date($('dep').value).getTime();
  if(d<200&&dep){gpsOffset=dep+best*$('dur').value*60000-Date.now();$('gps').textContent='GPS ✓';}
  else $('gps').textContent='Off route';
 },()=>{$('gps').textContent='No GPS';},{enableHighAccuracy:true});
}
$('dl').onclick=download;
$('cfg').onclick=()=>document.body.classList.toggle('hide');
$('rev').onclick=()=>{[from,to]=[to,from];gpsOffset=0;save();};
$('live').onclick=()=>setMode('live');
$('play').onclick=()=>{if(mode==='play')setMode('manual');else{if(t>=1||mode==='live')t=0;setMode('play');document.body.classList.add('hide');}};
$('compass').onclick=()=>$('head').click();
$('head').onclick=()=>{headUp=!headUp;$('head').classList.toggle('on',headUp);};
$('gps').onclick=gps;
$('zi').onclick=()=>zoom=Math.min(11,zoom+.5);$('zo').onclick=()=>zoom=Math.max(5,zoom-.5);
$('slider').oninput=e=>{setMode('manual');t=e.target.value/1000;};
for(const id of ['dep','dur','det'])$(id).onchange=save;
try{const s=JSON.parse(localStorage.flyrute);$('dep').value=s.dep;$('dur').value=s.dur;$('det').value=s.det;if(s.rev)[from,to]=[ATH,OSL];}catch(e){}
if(!$('dep').value){const d=new Date(Date.now()-new Date().getTimezoneOffset()*60000);$('dep').value=d.toISOString().slice(0,16);}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
requestAnimationFrame(frame);
