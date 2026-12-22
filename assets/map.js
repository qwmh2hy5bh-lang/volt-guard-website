import {loadCoverage, zoneMessage} from './coverage.js';

// Orthographic model. X and Y are map units, Z is the zone's physical relief.
// The static scene is cached so a sweep only needs the beam and beacon overlay.
const shell = document.querySelector('.map-shell');
const canvas = shell.querySelector('canvas'), ctx = canvas.getContext('2d');
const plate = document.createElement('canvas'), base = plate.getContext('2d');
const search = document.querySelector('#locate'), result = document.querySelector('#coverage-result');
const dialog = document.querySelector('#map-full');
const compact = matchMedia('(max-width: 389px)');
const hint = search.elements.place.placeholder;
function setHint(){
  search.elements.place.placeholder = compact.matches ? 'Postcode or town' : hint;
}
compact.addEventListener('change',setHint);
setHint();
const [orbit,topView,expand] = shell.querySelectorAll('.tools button');
const [plus,minus] = shell.querySelectorAll('.zooms button');
const scan = shell.querySelector('.scan-switch');
const views = [...shell.querySelectorAll('#views button')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TAU = Math.PI*2;
const zones = [
  ['#71ffe4','#0d827a','#054d4e','#10d4af','#00ffe0'],
  ['#72cbff','#125ab5','#08275f','#196edb','#41acff'],
  ['#ffce78','#825027','#3d231a','#b9702b','#ffb84a']
];
const focus = [[-152,56,1390],[27,23,354],[-160,-58,164]];
const cities = [
  ['Ruislip','London','Reading','Oxford','Watford','Winchester','Chelmsford','Guildford','Dunstable','Aylesbury','Colchester','Basingstoke','Harlow'],
  ['London','Ruislip','Harrow','Ealing','Canary Wharf','Croydon','Uxbridge','Enfield','Richmond','Bromley','Romford','Wimbledon','Ilford','Kingston'],
  ['Ruislip','Pinner','Harrow','Ealing','Uxbridge','Wembley','Stanmore','Southall','Hayes','Northwood','Greenford','Edgware']
];
let data, layers, view=0, zoom=1, angle=0, flat=false, selected=null;
let w,h,d,ox,oy,radius,tilt,height,k,ax,ay,cos,sin,beacons=[];
let paused = reduced.matches, visible=false, frame=0, phase=0, last=0, spin=null;

function project(x,y,z=0) {
  const a=(x-ax)*k, b=(y-ay)*k;
  return [ox+a*cos-b*sin, oy+(a*sin+b*cos)*tilt-z*height];
}
function circle(c,x,y,r,col,fill=true) {
  c.beginPath(); c.arc(x,y,r,0,TAU);
  if(fill) {c.fillStyle=col;c.fill()} else {c.strokeStyle=col;c.stroke()}
}
function halo(c,x,y,r,col) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
  circle(c,x,y,r,g);
}
function segment(c,x,y,x2,y2,color,size=1){
  c.strokeStyle=color;c.lineWidth=size;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
}
function dial() {
  const c=base, small=w<540;
  c.save();
  c.translate(ox,oy);c.scale(1,tilt);
  halo(c,0,0,radius*1.34,'#187de035');
  for (const q of [.24,.47,.69,.87,.93,.96,1,1.018]){
    c.lineWidth=q===1?1.6:1;
    circle(c,0,0,radius*q,q===1?'#60d9ff92':'#368ad153',false);
  }
  for(let j=0;j<360;j+=small?3:1) {
    const a=TAU*j/360+angle-Math.PI/2;
    const u=Math.cos(a),v=Math.sin(a);
    const len=j%30===0?.055:j%5===0?.031:.013;
    segment(c,u*radius*.994,v*radius*.994,u*radius*(.994-len),v*radius*(.994-len),
      j%30===0?'#98edff':j%5===0?'#62bcfc99':'#458bc882',j%30===0?1.7:1);
    if(j%30===0) segment(c,u*radius*.92,v*radius*.92,0,0,'#488ff92d');
  }
  for(let j=0;j<8;j++){
    const from=angle+j*Math.PI/4;
    c.strokeStyle=j%2?'#248aff':'#51e9ff';c.lineWidth=2;
    c.beginPath();c.arc(0,0,radius*1.017,from+.038,from+.28);c.stroke();
  }
  c.restore();
  c.font='600 '+(small?10:12)+'px monospace';c.textAlign='center';c.textBaseline='middle';
  for(let j=0;j<360;j+=small?90:30) {
    const a=TAU*j/360+angle-Math.PI/2;
    const x=ox+Math.cos(a)*(radius+16),y=oy+Math.sin(a)*(radius*tilt+14);
    if(x<8||w-x<8||y<6||h-y<6)continue;
    c.fillStyle=j%90?'#7da4c8':'#91f6ff';
    c.fillText(['N','E','S','W'][j/90]||j+'°',x,y);
  }
}
// Vary luminance deterministically across the luminous point lattice.
function texture(i) {
  const tile=document.createElement('canvas'), side=w<550?48:74;
  tile.width=tile.height=side;
  const c=tile.getContext('2d'), gap=side/8;
  for(let y=0;y<8;y++) for(let x=0;x<8;x++){
    const u=(x+.5)*gap,v=(y+.5)*gap;
    const a=((x*13+y*7+x*y*3)%19)/19;
    c.globalAlpha=.58+.42*a;
    circle(c,u,v,gap*(.2+.11*a),zones[i][4]);
    if(a>.69)circle(c,u,v,gap*.125,zones[i][0]);
  }
  return base.createPattern(tile,'repeat');
}

function mesh(i, relief) {
  const c=base, [rim,light,dark,edge]=zones[i];
  const cap=new Path2D(), walls=Array.from({length:7},()=>new Path2D());
  const z=height*relief;
  for(const polygon of layers[i]) {
    const points=polygon.map(([x,y])=>project(x,y,relief));
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    if(Math.max(...xs)<0||Math.min(...xs)>w||Math.max(...ys)+z<0||Math.min(...ys)>h)continue;
    cap.moveTo(...points[0]);
    for(let j=1;j<points.length;j++){
      const [x,y]=points[j-1],[u,v]=points[j];
      cap.lineTo(u,v);
      if(flat || Math.abs(x-u)<.01)continue;
      // Each boundary edge is a vertical quad. Its normal controls the reflected light.
      const slope=(u-x)/Math.hypot(x-u,y-v);
      const wall=walls[Math.round(Math.abs(slope)*6)];
      wall.moveTo(x,y);wall.lineTo(u,v);wall.lineTo(u,v+z);wall.lineTo(x,y+z);wall.closePath();
    }
    cap.closePath();
  }
  c.save();
  c.lineJoin='round';
  if(!flat){
    c.save();c.translate(0,z);
    c.shadowBlur=w<500?7:15;c.shadowColor=edge;
    c.fillStyle=dark;c.fill(cap);
    c.strokeStyle=rim+'a0';c.lineWidth=1.5;c.stroke(cap);c.restore();
    walls.forEach((path,n)=>{
      c.globalAlpha=1;c.fillStyle='#011025';c.fill(path);
      c.globalAlpha=.23+.09*n;c.fillStyle=edge;c.fill(path);
      c.strokeStyle=dark;c.lineWidth=.45;c.stroke(path);
    });
    c.globalAlpha=1;
  }
  const g=c.createLinearGradient(ox-radius*.7,oy-radius*tilt,ox+radius*.7,oy+radius*tilt);
  g.addColorStop(0,dark);g.addColorStop(.46,light);g.addColorStop(1,dark);
  c.fillStyle=g;c.fill(cap);
  c.save();c.clip(cap);
  c.translate(ox,oy-z);c.scale(1,tilt);c.rotate(angle);
  const dotPitch=(w<500?3:4.5)*Math.pow(zoom,.24);
  c.scale(dotPitch*8/(w<550?48:74),dotPitch*8/(w<550?48:74));
  c.fillStyle=texture(i);c.fillRect(-6000,-6000,12000,12000);c.restore();
  c.strokeStyle=edge+'a0';c.lineWidth=w<500?1.7:3;c.stroke(cap);
  c.strokeStyle=rim;c.lineWidth=w<500?.7:1.15;c.stroke(cap);
  c.restore();
}
const elevations=[2.2,1.55,1];
function placeLabels(){
  beacons=[];
  const boxes=[], small=w<550;
  const fontSize=small?10.8:w<850?12.3:14;
  base.font='700 '+fontSize+'px Manrope,Arial';
  const candidates=[selected,...cities[view].map(data.match)].filter(Boolean);
  for(const p of candidates) {
    if(p.x==null||beacons.some(b=>b.p.label===p.label))continue;
    const [x,y]=project(p.x,p.y,elevations[p.zone]);
    // Keep markers on the model and prioritise the selected town in tight clusters.
    if(Math.hypot(x-ox,(y-oy)/tilt)>radius*.925)continue;
    if(beacons.some(b=>Math.hypot(b.x-x,b.y-y)<(small?15:21)))continue;
    if(boxes.some(([a,b,r])=>Math.abs(a-x)<r+6&&Math.abs(b-y)<fontSize+4))continue;
    const half=base.measureText(p.label).width/2+5;
    let position=null;
    for(const [dx,dy] of [[0,-1],[1,-1],[-1,-1],[0,1],[1,1],[-1,1]]){
      const u=x+dx*(half+6),v=y+dy*(small?17:23);
      if(u<half||u>w-half||v<10||v>h-14)continue;
      if(u+half>w-55&&v>h-112||u-half<59&&v>h-52)continue;
      if(boxes.some(b=>Math.abs(b[0]-u)<b[2]+half+3&&Math.abs(b[1]-v)<fontSize+9))continue;
      position=[u,v];boxes.push([u,v,half]);boxes.push([x,y,7]);break;
    }
    if(!position && p!==selected)continue;
    beacons.push({p,x,y,position,fontSize});
    if(beacons.length>=(w<400?6:small?8:12))break;
  }
}
function model(){
  if(!data||!canvas.clientWidth||!canvas.clientHeight)return;
  w=canvas.clientWidth;h=canvas.clientHeight;d=Math.min(devicePixelRatio||1,2);
  const width=Math.round(w*d),rows=Math.round(h*d);
  if(width!==canvas.width||rows!==canvas.height||plate.width!==width||plate.height!==rows){
    canvas.width=plate.width=width;canvas.height=plate.height=rows;
  }
  base.setTransform(d,0,0,d,0,0);base.clearRect(0,0,w,h);
  ox=w/2;oy=h*.51;
  tilt=flat?1:w<550?.71:.54;
  radius=Math.min(w*.469,(h*.474-10)/tilt);
  height=flat?0:Math.min(21,Math.max(9,radius*.05))*Math.sqrt(zoom);
  const [x,y,extent]=focus[view];
  ax=x;ay=y;k=radius/extent*zoom;sin=Math.sin(angle);cos=Math.cos(angle);
  dial();
  base.save();
  base.beginPath();base.ellipse(ox,oy,radius*.925,radius*.925*tilt,0,0,TAU);base.clip();
  for(const i of [2,1,0])mesh(i,elevations[i]);
  base.restore();
  placeLabels();
  composite();
}
function composite() {
  if(!w)return;
  const c=ctx;c.setTransform(d,0,0,d,0,0);
  c.clearRect(0,0,w,h);c.drawImage(plate,0,0,w,h);
  c.save();c.translate(ox,oy);c.scale(1,tilt);c.rotate(phase);
  const r=radius*.985;
  c.globalCompositeOperation='lighter';
  // Narrow leading edge followed by a soft spectral fall-off.
  for(let n=0;n<36;n++){
    c.beginPath();c.moveTo(0,0);c.arc(0,0,r,-(n+1)*.016,-n*.016);c.closePath();
    c.fillStyle='rgba(24,187,254,'+(.27*(1-n/36)**2)+')';c.fill();
  }
  c.shadowColor='#20dfff';c.shadowBlur=9;
  segment(c,0,0,r,0,'#8afcffbb',1.6);
  circle(c,r,0,2.5,'#9ffaff');c.restore();
  c.textBaseline='middle';c.textAlign='center';
  for(const {p,x,y,position,fontSize} of beacons) {
    const lit=p===selected, col=zones[p.zone][0], wave=(phase*5/TAU+x*.013)%1;
    halo(c,x,y,lit?24:14,col+'ac');
    c.globalAlpha=(1-wave)*.85;c.lineWidth=1.2;
    circle(c,x,y,4+wave*(lit?18:10),col,false);c.globalAlpha=1;
    if(lit)circle(c,x,y,10,'#fff',false);
    if(position) {
      const [a,b]=position;
      segment(c,x,y,a,b,col+'c0',.85);
      c.font='700 '+fontSize+'px Manrope,Arial';
      c.lineWidth=4;c.lineJoin='round';c.strokeStyle='#031128';c.strokeText(p.label,a,b);
      c.fillStyle=lit?'#afffff':'#f2faff';c.fillText(p.label,a,b);
    }
    circle(c,x,y,lit?5:3.8,col);circle(c,x,y,lit?3.3:2.2,'#fff');
  }
}
function loop(now){
  frame=0;
  if(!visible||document.hidden||(!spin&&paused))return;
  if(!last||now-last>=(spin?32:48)){
    if(!paused)phase=(phase+Math.min(now-last,70)*.00053)%TAU;
    last=now;
    if(spin){
      const t=Math.min(1,(now-spin.start)/4400);
      angle=spin.from+Math.PI*(1-Math.cos(t*Math.PI));
      if(t===1){angle=0;spin=null}
      model();
    } else composite();
  }
  schedule();
}
function schedule(){
  if(!frame&&visible&&!document.hidden&&(spin||!paused))frame=requestAnimationFrame(loop);
}
function motion(){
  scan.setAttribute('aria-label',paused?'Resume map scan':'Pause map scan');
  scan.setAttribute('aria-pressed',String(paused));
  schedule();
}
scan.onclick=()=>{paused=!paused;motion()};
reduced.onchange=()=>{paused=reduced.matches;spin=null;angle=0;motion();model()};
motion();
function setZoom(value){
  zoom=Math.max(.6,Math.min(5,value));
  plus.disabled=zoom>=5;minus.disabled=zoom<=.6;model();
}
function setView(i){
  spin=null;angle=0;view=i;
  views.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  setZoom(1);
}
views.forEach((button,i)=>button.onclick=()=>setView(i));
plus.onclick=()=>setZoom(zoom*1.35);
minus.onclick=()=>setZoom(zoom/1.35);
orbit.onclick=()=>{
  if(reduced.matches){angle=(angle+TAU/4)%TAU;model();return}
  if(!spin)spin={start:performance.now(),from:angle};schedule();
};
topView.onclick=()=>{
  flat=!flat;topView.setAttribute('aria-pressed',String(flat));
  topView.textContent=flat?'Tilt view':'Top view';model();
};
expand.onclick=()=>{
  if(dialog.open){dialog.close();return}
  dialog.append(shell);expand.lastChild.textContent=' Close';dialog.showModal();expand.focus();model();
};
dialog.onclose=()=>{
  document.querySelector('.map-foot').before(shell);
  expand.lastChild.textContent=' Expand';expand.focus({preventScroll:true});model();
};
async function check(e){
  e?.preventDefault();
  try {
    const lookup=await loadCoverage();
    selected=lookup.match(search.elements.place.value);
    result.textContent=zoneMessage(selected);
    // The Check button also brings the result back into view after zoom or rotation.
    if(selected?.x!=null) setView(selected.zone===0 ? 2 : selected.zone===1 ? 1 : 0);
    else model();
  } catch {result.textContent='Call us to check this postcode.'}
}
search.onsubmit=check;
search.elements.place.addEventListener('input',()=>{
  if(!search.elements.place.value){
    result.textContent='All London boroughs covered · Planned visits beyond London';selected=null;model();
  }
});
loadCoverage().then(lookup=>{
  data=lookup;
  layers=zones.map((_,i)=>data.areas.filter(a=>a[1]===i).flatMap(a=>a[4].split('M').filter(Boolean)
    .map(ring=>ring.replace('Z','').trim().split(/\s+/).map(pair=>pair.split(',').map(Number)))));
  new ResizeObserver(model).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(canvas);
  document.addEventListener('visibilitychange',schedule);
  model();
  if(search.elements.place.value)check();
}).catch(()=>{result.textContent='Map data unavailable. Call to check coverage.'});
