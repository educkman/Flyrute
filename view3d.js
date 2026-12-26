'use strict';
// 3D view: MapLibre draws the ground (satellite photos on real heights); the route, plane and names are drawn on top.
const V3={map:null,m:null,tilt:58,orbit:0,shown:null,det:0,failed:false};
const DEM=(z,x,y)=>`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const demMax=det=>det-1, CRUISE=11000;

async function savedOrNet(url){
 const hit=window.caches&&await(await caches.open(CACHE)).match(url);
 if(hit)return hit.blob();
 if(!navigator.onLine)throw Error('offline');
 const r=await fetch(url,{signal:AbortSignal.timeout?.(8000)});
 if(!r.ok)throw Error(r.status);
 return r.blob();
}
// the wanted tile, or the part of a coarser one that covers it when it was not saved
async function tileCanvas(urlOf,z,x,y,smooth){
 for(let d=0;d<=z;d++){
  let img;try{img=await createImageBitmap(await savedOrNet(urlOf(z-d,x>>d,y>>d)));}catch(e){continue;}
  const c=document.createElement('canvas');c.width=c.height=256;
  const k=c.getContext('2d',{willReadFrequently:!smooth}),n=256/2**d;
  k.imageSmoothingEnabled=smooth;k.drawImage(img,(x&((1<<d)-1))*n,(y&((1<<d)-1))*n,n,n,0,0,256,256);img.close();
  return {c,k,d};
 }
 throw Error('no tile');
}
const zxy=u=>u.split('://')[1].split('/').map(Number);
if(window.maplibregl){
 maplibregl.addProtocol('sat',async q=>({data:await createImageBitmap((await tileCanvas(TILE,...zxy(q.url),true)).c)}));
 maplibregl.addProtocol('dem',async q=>{
  const {c,k,d}=await tileCanvas(DEM,...zxy(q.url),false),im=k.getImageData(0,0,256,256),a=im.data,h=new Float32Array(65536);
  for(let i=0;i<65536;i++)h[i]=Math.max(0,a[4*i]*256+a[4*i+1]+a[4*i+2]/256-32768); // sea floor -> sea level
  const s=2**Math.min(d,8);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   let v=h[y*256+x];
   if(s>1){ // smooth the steps of an enlarged coarse tile
    const o=s/2-.5,fx=Math.max(0,Math.min(255,x-o)),fy=Math.max(0,Math.min(255,y-o));
    const x0=Math.floor(fx/s)*s,y0=Math.floor(fy/s)*s,x1=Math.min(255,x0+s),y1=Math.min(255,y0+s),u=(fx-x0)/s,w=(fy-y0)/s;
    v=(h[y0*256+x0]*(1-u)+h[y0*256+x1]*u)*(1-w)+(h[y1*256+x0]*(1-u)+h[y1*256+x1]*u)*w;}
   const e=v+32768,i=4*(y*256+x);a[i]=e>>8;a[i+1]=e&255;a[i+2]=(e%1)*256;a[i+3]=255;}
  k.putImageData(im,0,0);return {data:await createImageBitmap(c)};
 });
}

function start3d(){
 if(V3.map||V3.failed)return;
 try{
  const det=V3.det=+$('det').value,dem={type:'raster-dem',tiles:['dem://{z}/{x}/{y}'],tileSize:256,maxzoom:demMax(det),encoding:'terrarium'};
  const p=pos(t);
  V3.map=new maplibregl.Map({container:'map',interactive:false,attributionControl:false,fadeDuration:0,maxPitch:80,minZoom:0,
   center:[p.lon,p.lat],zoom:zoom-1,pitch:V3.tilt,centerClampedToGround:false,pixelRatio:Math.min(devicePixelRatio||1,2),
   style:{version:8,sources:{sat:{type:'raster',tiles:['sat://{z}/{x}/{y}'],tileSize:256,maxzoom:det},dem,shade:{...dem}},
    layers:[{id:'bg',type:'background',paint:{'background-color':'#0c1a2c'}},
     {id:'sat',type:'raster',source:'sat',paint:{'raster-fade-duration':0,'raster-brightness-min':.05,'raster-contrast':.12,'raster-saturation':.15}},
     {id:'shade',type:'hillshade',source:'shade',paint:{'hillshade-exaggeration':.45,'hillshade-shadow-color':'#02060c','hillshade-highlight-color':'#fff3dc','hillshade-accent-color':'#0a1420'}}],
    terrain:{source:'dem',exaggeration:2},
    sky:{'sky-color':'#1f4f8f','horizon-color':'#93afc8','fog-color':'#93afc8','sky-horizon-blend':.7,'horizon-fog-blend':.7,'fog-ground-blend':.75}}});
  V3.map.setVerticalFieldOfView(45);
  V3.map.on('load',()=>V3.map.addLayer({id:'cam',type:'custom',renderingMode:'3d',render(gl,a){V3.m=Array.from(a.defaultProjectionData.mainMatrix);}}));
  V3.map.on('render',()=>{if(is3d)draw3d();});
  V3.map.on('error',()=>{});
 }catch(e){V3.failed=true;V3.map=null;set3d(false);$('status').textContent='3D does not work in this browser, showing the flat map.';}
}
function stop3d(){if(V3.map){V3.map.remove();V3.map=null;V3.m=null;V3.shown=null;}}

// heights are stretched more when zoomed out, or a 2 km mountain would be invisible
const stretch=()=>Math.max(1.4,Math.min(5,3.4*2**(-.45*(zoom-7))));
const mpp=lat=>40075016*Math.cos(lat*R)/(256*2**zoom);
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const climb=f=>Math.min(ease(f/.11),ease((1-f)/.13)); // 0 on the ground, 1 at cruise
const heading3=()=>{const a=merc(pos(Math.max(0,t-.002)),0),b=merc(pos(Math.min(1,t+.002)),0);return Math.atan2(b[0]-a[0],-(b[1]-a[1]))/R;};

function step3d(){
 const map=V3.map;if(!map)return;
 if(V3.det!==+$('det').value){stop3d();start3d();return;}
 const p=pos(t),W=innerWidth,H=innerHeight,s=V3.shown,bearing=(headUp?heading3():0)+V3.orbit;
 // skip frames where nothing would move on screen: saves battery in live mode
 const moved=!s||Math.abs(s.t-t)*km(from,to)*1000/mpp(p.lat)>.12||s.zoom!==zoom||s.tilt!==V3.tilt||Math.abs(s.bearing-bearing)>.01||s.W!==W||s.H!==H||s.from!==from;
 if(!moved)return;
 V3.shown={t,zoom,tilt:V3.tilt,bearing,W,H,from};
 if(map.terrain)map.terrain.exaggeration=stretch();
 map.jumpTo({center:[p.lon,p.lat],zoom:zoom-1,bearing,pitch:V3.tilt,padding:{top:H*.3,bottom:0,left:0,right:0}});
 map.triggerRepaint();
}

// low-poly plane: x right, y forward, z up; wingspan about 2
const PLANE=(()=>{
 const f=[],ring=(y,r,z)=>Array.from({length:10},(_,i)=>[r*Math.sin(i*Math.PI/5),y,z+r*Math.cos(i*Math.PI/5)]);
 const rings=[ring(1.12,.015,-.03),ring(1.03,.065,-.015),ring(.88,.105,0),ring(.5,.118,0),ring(-.45,.118,0),ring(-.8,.075,.035),ring(-1.05,.02,.07)];
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<10;j++){const k=(j+1)%10;
  f.push({p:[rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]],c:i===0?'dark':i===5?'org':'white'});}
 for(const s of [-1,1]){
  f.push({p:[[s*.09,.32,-.05],[s*1.02,-.3,.05],[s*1.02,-.42,.05],[s*.42,-.2,-.01],[s*.09,-.2,-.05]],c:'wing',flat:1});
  f.push({p:[[s*1.02,-.3,.05],[s*1.05,-.42,.17],[s*1.05,-.48,.17],[s*1.02,-.42,.05]],c:'org',flat:1});
  f.push({p:[[s*.04,-.78,.05],[s*.4,-1.02,.08],[s*.4,-1.1,.08],[s*.04,-.98,.05]],c:'wing',flat:1});
  const e=(y,r)=>Array.from({length:6},(_,i)=>[s*.36+r*Math.sin(i*Math.PI/3),y,-.1+r*Math.cos(i*Math.PI/3)]),a=e(.26,.06),b=e(-.02,.045);
  for(let j=0;j<6;j++)f.push({p:[a[j],a[(j+1)%6],b[(j+1)%6],b[j]],c:'org'});
  f.push({p:a,c:'dark',flat:1});
 }
 f.push({p:[[0,-.68,.09],[0,-1.0,.42],[0,-1.13,.42],[0,-1.03,.07]],c:'org',flat:1});
 return f;
})();
const COL={white:[246,248,251],wing:[214,222,232],org:[240,124,56],dark:[40,54,74]};
function drawPlane(x,y,size,yaw,pitchDeg,nose){
 const ca=Math.cos(yaw),sa=Math.sin(yaw),cp=Math.cos(pitchDeg*R),sp=Math.sin(pitchDeg*R),cn=Math.cos(nose),sn=Math.sin(nose);
 const tr=([px,py,pz])=>{const y1=py*cn-pz*sn,z1=py*sn+pz*cn,X=px*ca+y1*sa,Y=-px*sa+y1*ca;return [X,Y,z1,X*size,-(Y*cp+z1*sp)*size,z1*cp-Y*sp];};
 const faces=PLANE.map(f=>{const q=f.p.map(tr),a=q[0],b=q[1],c=q[2];
  let n=[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
  const l=Math.hypot(...n)||1;n=n.map(v=>v/l);if(n[2]*cp-n[1]*sp<0)n=n.map(v=>-v);
  const lit=Math.max(0,n[0]*-.45+n[1]*.25+n[2]*.86);
  return {q,d:q.reduce((s,v)=>s+v[5],0)/q.length,k:.5+.55*lit,c:COL[f.c]};}).sort((a,b)=>a.d-b.d);
 g.lineJoin='round';
 for(const pass of [0,1])for(const f of faces){g.beginPath();f.q.forEach(v=>g.lineTo(x+v[3],y+v[4]));g.closePath();
  if(!pass){g.strokeStyle='rgba(6,14,26,.75)';g.lineWidth=2.5;g.stroke();} // dark rim so it stands out on snow
  else{const c=`rgb(${f.c.map(v=>Math.min(255,v*f.k)|0)})`;g.fillStyle=g.strokeStyle=c;g.lineWidth=.6;g.fill();g.stroke();}}
}
function planeShadow(P,p,size,yaw){
 const outline=[[0,1.1],[.12,.8],[.12,.32],[1.02,-.3],[1.02,-.44],[.12,-.22],[.08,-.8],[.4,-1.02],[.4,-1.1],[0,-1.02]];
 const pts=[...outline,...outline.slice().reverse().map(([a,b])=>[-a,b])],c=Math.cos(V3.tilt*R),ca=Math.cos(yaw),sa=Math.sin(yaw);
 g.beginPath();for(const [a,b] of pts)g.lineTo(p[0]+(a*ca+b*sa)*size,p[1]-(-a*sa+b*ca)*size*c);g.closePath();g.fillStyle='rgba(0,0,0,.42)';g.fill();
}

function draw3d(){
 const m=V3.m,map=V3.map;if(!m||!V3.shown)return;
 const W=innerWidth,H=innerHeight;fitCanvas(W,H);g.clearRect(0,0,W,H);
 const t=V3.shown.t,P=(q,alt)=>{const [x,y]=merc(q,0),X=x/256,Y=y/256,Z=alt/(40030229*Math.cos(q.lat*R)),w=m[3]*X+m[7]*Y+m[11]*Z+m[15];
  if(w<=0)return null;return [((m[0]*X+m[4]*Y+m[8]*Z+m[12])/w+1)/2*W,(1-(m[1]*X+m[5]*Y+m[9]*Z+m[13])/w)/2*H,w];};
 const here=pos(t),ground=q=>map.queryTerrainElevation([q.lon,q.lat])||0;
 // the plane shares the stretch of the mountains, but never leaves the screen when zoomed in
 const top=Math.min(CRUISE*stretch(),H*.17*mpp(here.lat)),fly=f=>Math.max(climb(f)*top,ground(pos(f)));
 const base=P(here,0);if(!base)return;
 const near=q=>base[2]/q[2],yaw=(heading3()-V3.shown.bearing)*R;
 // flown part: a see-through curtain down to the ground with a solid line on top
 const N=160,up=[],dn=[];
 for(let i=0;i<=N;i++){const f=t*i/N,q=pos(f),a=P(q,fly(f)),b=P(q,ground(q));if(!a||!b||near(a)>6){up.length=dn.length=0;continue;}up.push(a);dn.push(b);}
 if(up.length>1){
  g.beginPath();up.forEach(q=>g.lineTo(q[0],q[1]));dn.slice().reverse().forEach(q=>g.lineTo(q[0],q[1]));g.closePath();g.fillStyle='rgba(255,138,61,.2)';g.fill();
  g.beginPath();dn.forEach(q=>g.lineTo(q[0],q[1]));g.strokeStyle='rgba(0,0,0,.4)';g.lineWidth=2;g.stroke();}
 // still to fly: dashes with a real length, so they shrink with distance
 g.lineCap='round';
 const n=90*2**Math.max(0,Math.round(zoom)-7),seg=(f0,f1,col)=>{const a=P(pos(f0),fly(f0)),b=P(pos(f1),fly(f1));if(!a||!b||near(b)<.22)return;
  g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.strokeStyle=col;g.lineWidth=Math.max(1.2,Math.min(6,3.4*near(b)));g.stroke();};
 for(let i=Math.floor(t*n),e=Math.min(n,i+130);i<e;i++){const f0=Math.max(t,i/n),f1=(i+.5)/n;if(f1>f0)seg(f0,f1,'#fff');}
 for(let i=1;i<up.length;i++){g.beginPath();g.moveTo(up[i-1][0],up[i-1][1]);g.lineTo(up[i][0],up[i][1]);g.strokeStyle='#ff8a3d';g.lineWidth=Math.max(1.5,Math.min(7,3.6*near(up[i])));g.stroke();}
 g.lineCap='butt';
 // airport and city dots on the ground, nearest names first
 const size=Math.max(30,Math.min(46,W*.1)),sh=P(here,ground(here)),pl=P(here,fly(t));
 const marks=[...[from,to].map(a=>({name:a.name,p:a,air:true})),...CITIES.map(([name,lat,lon])=>({name,p:{lat,lon}}))]
  .map(k=>{const q=P(k.p,ground(k.p));return q&&{...k,x:q[0],y:q[1],s:near(q),r:k.air?9:4};})
  .filter(k=>k&&k.s>.22&&k.x>0&&k.y>0&&k.x<W&&k.y<H).sort((a,b)=>(b.air?9:b.s)-(a.air?9:a.s));
 drawNames(marks,[[pl[0]-size,pl[1]-size*.8,size*2,size*1.6]]);
 // shadow, height line, plane
 planeShadow(P,sh,size*.8,yaw);
 if(sh[1]-pl[1]>size*.6){g.beginPath();g.moveTo(sh[0],sh[1]);g.lineTo(pl[0],pl[1]);g.strokeStyle='rgba(255,255,255,.45)';g.lineWidth=1.2;g.setLineDash([3,4]);g.stroke();g.setLineDash([]);}
 drawPlane(pl[0],pl[1],size,yaw,V3.tilt,(climb(Math.min(1,t+.01))-climb(Math.max(0,t-.01)))*1.3);
 $('needle').style.transform=`rotate(${-V3.shown.bearing}deg)`;
}
