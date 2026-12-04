import {clamp,createRenderer,forward,look,multiply,perspective} from './engine.js';
import {createSoftwareRenderer} from './software.js';
import {accessLayout} from './access-layout.js';
import {neighborhoodLayout} from './neighborhood.js';
import {buildEstate,contains,estateFootprints,housePosition,siteWorksLayout} from './estate-model.js';

const $=(s)=>document.querySelector(s), root=$('#estate');
const modeButtons=[...document.querySelectorAll('.tabs button')];
const svgNS='http://www.w3.org/2000/svg';
const norm=(a)=>Math.hypot(...a);
const distance=(a,b)=>norm(a.map((x,i)=>x-b[i]));
const subtract=(a,b)=>a.map((x,i)=>x-b[i]);
const yawTo=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1]);
const shortest=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const place=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
let canvas=$('#view'),data,lots,model,geometry,renderer,mode='aerial',active=null,plan,roadsRoute;
let dirty=true,lastTime=0,auto=null,toast;
const keys=new Set();
const orbit={yaw:.14,pitch:1.03,zoom:1},street={point:[20,10],yaw:0,pitch:.02,fov:1.00};
let planZoom=1;
const mapBounds=[-3,-69,50,76];
const planCenter=[mapBounds[0]+mapBounds[2]/2,mapBounds[1]+mapBounds[3]/2];
let planFocus=[...planCenter];
let footprints,siteWorks,access,district,accessTrip=null,night=false;
const planFeatures=new Map(),pinButtons=new Map(),listButtons=new Map();

function make(tag,attrs={}){
  const n=document.createElementNS(svgNS,tag);
  for(const [key,v] of Object.entries(attrs))n.setAttribute(key,v);
  return n;
}
const points=(p)=>p.map(([x,y])=>x+','+(-y)).join(' ');
function drainLine(path,name){
  const line=make('polyline',{points:points(path),fill:'none',stroke:'#663c95',
    'stroke-width':.73,'stroke-linecap':'round','stroke-linejoin':'round','aria-label':name});
  const title=make('title');title.textContent=name;line.append(title);
  return line;
}
function mapText(s,x,y,attrs={}){
  const t=make('text',{x,y,'text-anchor':'middle',...attrs});
  t.textContent=s;return t;
}
function drawMap(){
  plan=make('svg',{role:'group','aria-label':'Siteplan Samudra Residence 1, Babalan Kidul, 18 kavling',preserveAspectRatio:'xMidYMid meet'});
  syncPlanZoom();
  for(const [i,road] of data.roads.entries()){
    const p=make('polygon',{points:points(road),fill:i?'#6c7468':'#778271',stroke:'#5b685b','stroke-width':.065,tabindex:0,role:'button','aria-label':i?'Masuk dari Jalan Desa':'Buka jalan lingkungan'});
    p.addEventListener('click',(e)=>{
      const m=plan.getScreenCTM();
      if(m){
        const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
        const xy=[point.x,-point.y];
        if(onRoad(xy))street.point=xy;
      }
      setMode('street');
    });
    p.addEventListener('keydown',(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();street.point=data.roadPaths[i][i?3:5];setMode('street');}});
    plan.append(p);
  }
  plan.append(mapText('Jalan lingkungan',21.2,-32.1,{transform:'rotate(-83 21.2 -32.1)',fill:'#f6f4e9','font-size':1.13,'font-weight':'700','pointer-events':'none'}));
  plan.append(mapText('Jalan Desa',28.5,-14.5,{transform:'rotate(-29 28.5 -14.5)',fill:'#f6f4e9','font-size':1.14,'font-weight':'700','pointer-events':'none'}));
  for(const lot of data.lots){
    const g=make('g',{class:'plot'+(lot.street==='Jalan Desa'?' public':''),tabindex:0,role:'button','aria-label':lot.id+', '+lot.area+' meter persegi, '+lot.street});
    g.append(make('polygon',{points:points(lot.poly)}));
    const shape=make('polygon',{points:points(footprints.get(lot.id)),style:'fill:#8b9978;opacity:.33;stroke:none;pointer-events:none'});
    g.append(shape);
    const [x,y]=lot.poly.reduce((c,p)=>c.map((v,i)=>v+p[i]/lot.poly.length),[0,0]);
    g.append(mapText(lot.id,x,-y-.17,{'font-size':1.45}),mapText(lot.area+' m²',x,-y+1.19,{'font-size':.92}));
    g.addEventListener('click',()=>select(lot));
    g.addEventListener('keydown',(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(lot);}});
    plan.append(g);planFeatures.set(lot.id,g);
  }
  for(const [a,b] of siteWorks.walls){
    plan.append(make('polyline',{points:points([a,b]),fill:'none',stroke:'#4a5048','stroke-width':.24,'pointer-events':'none'}));
  }
  plan.append(drainLine(access.villageDrain,'Selokan desa menuju Jl. Raya Bojong'));
  const gate=make('g',{role:'button',tabindex:0,'aria-label':'Lihat gapura Samudra Residence 1',class:'plan-gate'});
  const gateHelp=make('title');gateHelp.textContent='Gapura Samudra Residence 1';
  const [a,b]=[siteWorks.gateLeft,siteWorks.gateRight];
  gate.append(gateHelp,make('polyline',{points:points([a,b]),fill:'none',stroke:'#25292b','stroke-width':.31}));
  for(const v of [a,b])gate.append(make('circle',{cx:v[0],cy:-v[1],r:.29,fill:'#25292b'}));
  gate.addEventListener('click',showEntrance);
  gate.addEventListener('keydown',(e)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showEntrance();}});
  plan.append(gate);
  plan.append(mapText('L dan R mengikuti sisi kiri dan kanan gambar PDF',22,5.5,{fill:'#4c5d4b','font-size':.79,'font-family':'Arial, sans-serif'}));
  $('#siteplan').append(plan);
}
function drawAccessMap(){
  const svg=make('svg',{viewBox:'-56 -74 149 131',role:'group','aria-label':'Rute dari Jl. Raya Bojong ke Samudra Residence 1'});
  svg.append(make('rect',{x:-56,y:-74,width:149,height:131,fill:'#e3e7d7'}));
  for(const road of [access.main,...access.sideLanes,access.lane,...data.roads,district.road]){
    svg.append(make('polygon',{points:points(road),fill:road===access.main?'#8f9c98':'#aec0ae',stroke:'#76897c','stroke-width':.22}));
  }
  for(const lot of data.lots)svg.append(make('polygon',{points:points(lot.poly),fill:'#d7dfc6',stroke:'#8a9a80','stroke-width':.11}));
  svg.append(make('polygon',{points:points(access.boundary),fill:'none',stroke:'#ce681a','stroke-width':.59,'stroke-linejoin':'round'}));
  svg.append(drainLine(access.villageDrain,'Selokan desa menuju Jl. Raya Bojong'),
    drainLine(access.roadsideDrain,'Selokan tepi Jl. Raya Bojong'));
  svg.append(make('polyline',{points:points([...access.route,siteWorks.gateCenter]),fill:'none',stroke:'#f8f7df','stroke-width':1.02,'stroke-linecap':'round','stroke-linejoin':'round'}));
  svg.append(make('polyline',{points:points([...access.route,siteWorks.gateCenter]),fill:'none',stroke:'#236953','stroke-width':.55,'stroke-dasharray':'1.6 .65','stroke-linecap':'round','stroke-linejoin':'round'}));
  const label=(name,x,y,attrs={})=>mapText(name,x,y,{'font-size':2.12,fill:'#2a4436','font-weight':'700','font-family':'Arial, sans-serif',...attrs});
  svg.append(label('JL. RAYA BOJONG',-15.7,27.8,{transform:'rotate(61 -15.7 27.8)',fill:'#f7f6e9'}));
  svg.append(label('Gang akses',-12,4.1,{transform:'rotate(-29 -12 4.1)','font-size':1.8}));
  svg.append(label('SAMUDRA',31.6,-43.2,{'font-size':2.05,'text-anchor':'middle',fill:'#994718'}));
  svg.append(label('RESIDENCE 1',31.6,-40.6,{'font-size':2.05,'text-anchor':'middle',fill:'#994718'}));
  svg.append(label('18 unit',31.6,-37.2,{'font-size':1.63,fill:'#55745d'}));
  for(const [i,step] of access.steps.entries()){
    const [x,y]=step.mark||step.point,g=make('g',{role:'button',tabindex:0,'aria-label':'Lihat '+step.name+' dalam 3D'});
    g.append(make('circle',{cx:x,cy:-y,r:1.77,fill:'#27563f',stroke:'#fff4dc','stroke-width':.38}));
    g.append(label(String(i+1),x,-y+.53,{'font-size':1.55,fill:'#fff7e7','pointer-events':'none'}));
    g.addEventListener('click',()=>showAccessStep(i));
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showAccessStep(i);}});
    svg.append(g);
  }
  const [x,y]=district.pt(29);
  const continuation=make('g',{role:'button',tabindex:0,'aria-label':'Lihat jalan lanjutan'});
  continuation.append(make('circle',{cx:x,cy:-y,r:1.54,fill:'#27563f',stroke:'#f8f7df','stroke-width':.35}));
  continuation.append(label('Jalan lanjutan',x,-y+4.1,{'font-size':1.8,'font-weight':'700'}));
  continuation.addEventListener('click',showContinuation);
  continuation.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showContinuation();}});
  svg.append(continuation);
  $('#access-map').append(svg);
}
function syncPlanZoom(){
  const w=mapBounds[2]/planZoom,h=mapBounds[3]/planZoom;
  plan.setAttribute('viewBox',[planFocus[0]-w/2,planFocus[1]-h/2,w,h].join(' '));
}
function notice(message){
  clearTimeout(toast);
  $('#message').textContent=message;$('#message').hidden=false;
  toast=setTimeout(()=>{$('#message').hidden=true;},3300);
}
function zoomReadout(){
  const scale=mode==='aerial'?1/orbit.zoom:mode==='street'?Math.tan(.5)/Math.tan(street.fov/2):planZoom;
  $('#zoom-level').textContent=Math.round(scale*100)+'%';
}
function zoom(factor,clientPoint){
  if(mode==='access')return;
  if(mode==='aerial')orbit.zoom=clamp(orbit.zoom/factor,.28,2.12);
  else if(mode==='street')street.fov=clamp(2*Math.atan(Math.tan(street.fov/2)/factor),.52,1.50);
  else {
    const old=planZoom,next=clamp(old*factor,.6,3.6);
    const transform=clientPoint?plan.getScreenCTM():null;
    if(transform){
      const pivot=new DOMPoint(...clientPoint).matrixTransform(transform.inverse());
      const center=[pivot.x,pivot.y];
      planFocus=center.map((x,i)=>x+(planFocus[i]-x)*old/next);
    }
    planZoom=next;
    limitPlanPan();
    syncPlanZoom();
  }
  zoomReadout();
  dirty=true;
}
function limitPlanPan(){
  planFocus=planFocus.map((v,i)=>clamp(v,mapBounds[i]-3,mapBounds[i]+mapBounds[i+2]+3));
}
function attachViewGestures(surface,isPlan){
  const pointers=new Map();
  let blockClick=false, anchor=null;
  surface.addEventListener('click',(e)=>{
    if(isPlan&&blockClick){e.preventDefault();e.stopPropagation();blockClick=false;}
  },true);
  surface.addEventListener('pointerdown',(e)=>{
    if(e.button!==0)return;
    if(pointers.size===0){blockClick=false;anchor=[e.clientX,e.clientY];}
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(!isPlan||pointers.size>1){
      if(pointers.size>1)blockClick=true;
      surface.setPointerCapture(e.pointerId);
    }
  });
  surface.addEventListener('pointermove',(e)=>{
    const old=pointers.get(e.pointerId);
    if(!old)return;
    const point=[e.clientX,e.clientY],delta=subtract(point,old);
    if(pointers.size>1){
      const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
      const before=distance(old,other),now=distance(point,other);
      if(before>8&&now>8)zoom(now/before,place(point,other,.5));
      pointers.set(e.pointerId,point);
      return;
    }
    pointers.set(e.pointerId,point);
    if(isPlan){
      if(!blockClick&&anchor&&distance(anchor,point)<6)return;
      blockClick=true;
      if(!surface.hasPointerCapture(e.pointerId))surface.setPointerCapture(e.pointerId);
      const matrix=plan.getScreenCTM();
      if(matrix){
        planFocus=[planFocus[0]-delta[0]/matrix.a,planFocus[1]-delta[1]/matrix.d];
        limitPlanPan();syncPlanZoom();
      }
    }else if(mode==='aerial'){
      orbit.yaw-=delta[0]*.006;orbit.pitch=clamp(orbit.pitch+delta[1]*.004,.33,1.43);
    }else if(mode==='street'){
      if(auto||accessTrip)stopAuto();street.yaw-=delta[0]*.005;street.pitch=clamp(street.pitch+delta[1]*.005,-1.2,1.2);
    }
    dirty=true;
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    surface.addEventListener(event,(e)=>{pointers.delete(e.pointerId);});
  window.addEventListener('blur',()=>pointers.clear());
  surface.addEventListener('wheel',(e)=>{
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?160:1);
    zoom(Math.exp(clamp(-delta*.0023,-.31,.31)),isPlan?[e.clientX,e.clientY]:null);
  },{passive:false});
}

function select(lot){
  active=lot;
  for(const table of [planFeatures,listButtons,pinButtons])
    for(const [id,el] of table)el.setAttribute('aria-current',String(id===lot?.id));
  $('#card').hidden=!lot;
  if(lot){
    $('#unit-name').textContent=lot.id;
    $('#unit-area').textContent=lot.area+' m²';
    $('#unit-street').textContent=lot.street;
    $('#interior-link').href='./rumah.html?unit='+encodeURIComponent(lot.id);
  }
  dirty=true;
}
function stopAuto(){
  auto=null;accessTrip=null;
  $('#auto').setAttribute('aria-pressed','false');
  $('#auto').textContent='Putar tur jalan';
}
function setMode(next){
  if(next!=='street')stopAuto();
  mode=next;root.dataset.mode=next;
  $('#siteplan').hidden=next!=='plan';
  $('#access-view').hidden=next!=='access';
  if(next==='access')select(null);
  $('#street-tools').hidden=next!=='street';
  $('#view').tabIndex=next==='plan'||next==='access'?-1:0;
  for(const button of modeButtons)button.setAttribute('aria-pressed',String(button.dataset.mode===next));
  zoomReadout();
  dirty=true;
}
function placeAtEntrance(){
  street.point=[...siteWorks.view];
  street.yaw=yawTo(street.point,siteWorks.gateCenter);
  street.pitch=.25;
  street.fov=1.21;
  $('#street-status').textContent='Gapura Samudra Residence 1';
}
function showEntrance(){
  stopAuto();
  select(null);
  placeAtEntrance();
  setMode('street');
}
function showAccessStep(index){
  stopAuto();
  select(null);
  const step=access.steps[index];
  street.point=[...step.point];
  street.yaw=yawTo(step.point,step.look);
  street.pitch=step.pitch;
  street.fov=index===3?1.21:1.08;
  $('#street-status').textContent=step.name;
  setMode('street');
}
function startAccessTrip(){
  showAccessStep(0);
  accessTrip={index:1};
  $('#auto').setAttribute('aria-pressed','true');
  $('#auto').textContent='Hentikan tur';
  $('#street-status').textContent='Rute akses · Jl. Raya Bojong';
}
function tickAccess(dt){
  const trip=accessTrip,p=access.route[trip.index],d=distance(street.point,p);
  const targetYaw=yawTo(street.point,p);
  street.yaw+=shortest(street.yaw,targetYaw)*Math.min(dt*4.4,1);
  const pitch=trip.index===access.route.length-1?.075:-.025;
  street.pitch+=(pitch-street.pitch)*Math.min(1,dt*4);
  const step=4.7*dt;
  if(d<=step){
    street.point=[...p];
    trip.index+=1;
    if(trip.index>=access.route.length){
      stopAuto();placeAtEntrance();zoomReadout();
    }else if(trip.index===3)$('#street-status').textContent='Rute akses · Belok kiri ke gang';
    else if(trip.index===6)$('#street-status').textContent='Rute akses · Susuri gang menuju gapura';
  }else street.point=place(street.point,p,step/d);
  dirty=true;
}
function showContinuation(){
  stopAuto();select(null);
  street.point=[...district.lookout];
  street.yaw=yawTo(street.point,district.destination);
  street.pitch=-.034;street.fov=1.05;
  $('#street-status').textContent='Jalan lanjutan · rumah warga dan kebun';
  setMode('street');
}
function toggleNight(){
  night=!night;
  root.dataset.light=night?'night':'day';
  const control=$('#light-mode');
  control.setAttribute('aria-pressed',String(night));
  control.textContent=night?'Mode siang':'Mode malam';
  dirty=true;
}
function roadName(p){
  if(contains(p,data.roads[0]))return 'Jalan lingkungan';
  if(contains(p,data.roads[1]))return 'Jalan Desa';
  if(contains(p,district.road))return 'Jalan lanjutan · rumah warga dan kebun';
  if(contains(p,access.main))return 'Jl. Raya Bojong';
  if(contains(p,access.lane))return 'Gang akses Samudra Residence 1';
  return 'Jalan sekitar';
}
function focusStreet(lot){
  stopAuto();
  select(lot);
  street.point=[...lot.view];
  street.yaw=yawTo(street.point,lot.frontMid);
  street.pitch=.113;street.fov=1.13;
  $('#street-status').textContent=lot.street+' · '+lot.id;
  setMode('street');
}
function onRoad(p){return [access.main,access.lane,...access.sideLanes,...data.roads,district.road].some(poly=>contains(p,poly));}
function clearRoad(a,b){
  const steps=Math.max(1,Math.ceil(distance(a,b)/.14));
  for(let j=1;j<=steps;j++)if(!onRoad(place(a,b,j/steps)))return false;
  return true;
}
function widenStreetView(lot){
  const road=data.roads[lot.street==='Jalan Desa'?1:0];
  const n=lot.frontNormal,start=lot.view;
  let best=start;
  for(let d=.18;d<=2.48;d+=.18){
    const next=start.map((v,i)=>v+n[i]*d);
    const ahead=next.map((v,i)=>v+n[i]*.28);
    if(!contains(ahead,road)||!clearRoad(best,next))break;
    best=next;
  }
  return best;
}
function roadRouter(){
  const step=.50,width=309,height=277,y0=-61,originX=-57;
  const xy=(i)=>[originX+i%width*step,y0+Math.floor(i/width)*step];
  const isRoad=new Uint8Array(width*height);
  for(let i=0;i<isRoad.length;i++)isRoad[i]=Number(onRoad(xy(i)));
  function nearest(point){
    const x0=Math.round((point[0]-originX)/step),y1=Math.round((point[1]-y0)/step);
    let result=-1,best=99;
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      if(x0+i<0||x0+i>=width||y1+j<0||y1+j>=height)continue;
      const n=(y1+j)*width+x0+i;
      if(isRoad[n]&&i*i+j*j<best&&clearRoad(point,xy(n))){result=n;best=i*i+j*j;}
    }
    return result;
  }
  return (a,b)=>{
    if(clearRoad(a,b))return [b];
    const start=nearest(a),end=nearest(b);
    if(start<0||end<0)return null;
    const prev=new Int32Array(isRoad.length).fill(-1),q=new Int32Array(isRoad.length);
    q[0]=start;prev[start]=start;
    let head=0,tail=1;
    while(head<tail&&prev[end]<0){
      const i=q[head++],x=i%width,y=Math.floor(i/width);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
        const j=i+dx+dy*width;
        if(!isRoad[j]||prev[j]>=0||!clearRoad(xy(i),xy(j)))continue;
        prev[j]=i;q[tail++]=j;
      }
    }
    if(prev[end]<0)return null;
    const raw=[b];
    for(let i=end;i!==start;i=prev[i])raw.push(xy(i));
    raw.push(xy(start));raw.reverse();
    const result=[];let point=a;
    for(let i=0;i<raw.length;){
      let j=i+1;
      while(j<raw.length&&clearRoad(point,raw[j]))j++;
      point=raw[j-1];result.push(point);i=j;
    }
    return result;
  };
}
const tourOrder=['L09','L10','R07','R08','R06','R05','R04','R03','R02','R01','L01','L02','L03','L04','L05','L06','L07','L08'];
function nextTourStop(){
  if(!auto)return;
  auto.index++;
  if(auto.index>=tourOrder.length){
    stopAuto();$('#street-status').textContent='Seluruh 18 unit telah dilihat';return;
  }
  auto.lot=lots.get(tourOrder[auto.index]);
  auto.path=roadsRoute(street.point,auto.lot.view);
  if(!auto.path){
    stopAuto();$('#street-status').textContent='Pilih unit untuk melihat dari jalan';return;
  }
  auto.pause=1.35;
  $('#street-status').textContent=auto.lot.street+' · '+auto.lot.id+' ('+(auto.index+1)+'/18)';
}
function startAuto(){
  auto={index:-1,lot:null,path:[],pause:0};
  $('#auto').setAttribute('aria-pressed','true');
  $('#auto').textContent='Hentikan tur';
  $('#card').hidden=true;
  nextTourStop();
}
function tickAuto(dt){
  if(auto.path.length){
    const p=auto.path[0],d=distance(p,street.point);
    const heading=yawTo(street.point,p);
    const mix=clamp(1-d/2.1,0,1);
    const facade=yawTo(auto.lot.view,auto.lot.frontMid);
    const desired=auto.path.length===1?heading+shortest(heading,facade)*mix:heading;
    street.yaw+=shortest(street.yaw,desired)*Math.min(1,dt*5);
    street.pitch+=(.075-street.pitch)*Math.min(1,dt*4);
    const speed=3.1;
    if(d<=dt*speed)street.point=auto.path.shift();
    else street.point=place(street.point,p,dt*speed/d);
  }else{
    street.yaw+=shortest(street.yaw,yawTo(street.point,auto.lot.frontMid))*Math.min(dt*7,1);
    auto.pause-=dt;
    if(auto.pause<=0)nextTourStop();
  }
  dirty=true;
}
function drawPins(cam){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const matrix=multiply(perspective(cam.fov,w/h,.04,model.far),look(cam.position,cam.direction));
  for(const lot of data.lots){
    const btn=pinButtons.get(lot.id), footprint=footprints.get(lot.id);
    const [x,y,z]=mode==='aerial'?[...housePosition(footprint,.5,.54),4.7]:[...lot.frontMid,2.67];
    const dw=matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15];
    const sx=(matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])/dw;
    const sy=(matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])/dw;
    const delta=subtract(street.point,lot.frontMid),d=norm(delta);
    const inFront=delta[0]*lot.frontNormal[0]+delta[1]*lot.frontNormal[1]>.35;
    const streetName=contains(street.point,data.roads[0])?'Jalan lingkungan':'Jalan Desa';
    btn.hidden=dw<=0||Math.abs(sx)>1.04||Math.abs(sy)>.89||(mode==='street'&&(d>14.5||!inFront||lot.street!==streetName));
    if(!btn.hidden){
      btn.style.left=((sx+1)*w/2)+'px';btn.style.top=((1-sy)*h/2)+'px';
      btn.style.zIndex=mode==='street'?String(Math.max(1,25-Math.round(d))):'1';
    }
  }
}
function frame(time){
  const dt=Math.min((time-(lastTime||time))/1000,.14);lastTime=time;
  if(mode==='street'){
    const m=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));
    const sideways=Number(keys.has('d'))-Number(keys.has('a'));
    const turn=Number(keys.has('arrowright'))-Number(keys.has('arrowleft'));
    if(m||sideways||turn){
      if(auto||accessTrip)stopAuto();
      const step=2.65*dt/(Math.hypot(m,sideways)||1);
      street.yaw+=turn*dt*1.55;
      const dx=(Math.sin(street.yaw)*m+Math.cos(street.yaw)*sideways)*step;
      const dy=(Math.cos(street.yaw)*m-Math.sin(street.yaw)*sideways)*step;
      const [x,y]=street.point;
      if(clearRoad(street.point,[x+dx,y+dy]))street.point=[x+dx,y+dy];
      else if(clearRoad(street.point,[x+dx,y]))street.point=[x+dx,y];
      else if(clearRoad(street.point,[x,y+dy]))street.point=[x,y+dy];
      $('#street-status').textContent=roadName(street.point);
      dirty=true;
    }else if(accessTrip)tickAccess(dt);
    else if(auto)tickAuto(dt);
  }else if(mode==='aerial'){
    const rotate=Number(keys.has('arrowright'))-Number(keys.has('arrowleft'));
    const tilt=Number(keys.has('arrowup'))-Number(keys.has('arrowdown'));
    if(rotate||tilt){orbit.yaw+=rotate*dt;orbit.pitch=clamp(orbit.pitch+tilt*dt,.33,1.43);dirty=true;}
  }
  if(dirty&&mode!=='plan'&&mode!=='access'){
    let cam;
    if(mode==='aerial'){
      const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
      const d=Math.max(81,54/aspect)*orbit.zoom, r=d*Math.cos(orbit.pitch);
      const pos=[22+Math.sin(orbit.yaw)*r,31-Math.cos(orbit.yaw)*r,.8+d*Math.sin(orbit.pitch)];
      const pivot=[22-(aspect>1.15?8:0)*Math.cos(orbit.yaw),31-(aspect<.95?5:0),0];
      cam={position:pos,direction:subtract(pivot,pos),fov:.89,doors:[]};
    }else cam={position:[...street.point,1.65],direction:forward(street.yaw,street.pitch),fov:street.fov,doors:[]};
    renderer.render({...cam,night});drawPins(cam);dirty=false;
  }
  requestAnimationFrame(frame);
}
function connect(){
  for(const lot of data.lots){
    const b=document.createElement('button');
    b.type='button';b.textContent=lot.id;b.className='pin';
    b.setAttribute('aria-label','Pilih unit '+lot.id);b.addEventListener('click',()=>select(lot));
    $('#pins').append(b);pinButtons.set(lot.id,b);
    const d=document.createElement('button');
    d.type='button';d.textContent=lot.id;d.title=lot.area+' m² · '+lot.street;
    d.setAttribute('aria-label',lot.id+' · '+lot.area+' m²');
    d.addEventListener('click',()=>select(lot));$('#unit-list').append(d);listButtons.set(lot.id,d);
  }
  for(const b of modeButtons)b.addEventListener('click',()=>setMode(b.dataset.mode));
  $('#go-street').addEventListener('click',showEntrance);
  $('#entrance').addEventListener('click',showEntrance);
  $('#go-access').addEventListener('click',()=>setMode('access'));
  $('#start-main').addEventListener('click',()=>showAccessStep(0));
  $('#start-continuation').addEventListener('click',showContinuation);
  $('#light-mode').addEventListener('click',toggleNight);
  for(const button of document.querySelectorAll('[data-access-step]'))button.addEventListener('click',()=>showAccessStep(Number(button.dataset.accessStep)));
  document.querySelector('[data-play-access]').addEventListener('click',startAccessTrip);
  $('#close-card').addEventListener('click',()=>select(null));
  $('#street-focus').addEventListener('click',()=>{if(active)focusStreet(active);});
  $('#auto').addEventListener('click',()=>{if(auto||accessTrip){stopAuto();$('#street-status').textContent='Tur jalan dijeda';}else startAuto();});
  $('#zoom-in').addEventListener('click',()=>zoom(1.2));
  $('#zoom-out').addEventListener('click',()=>zoom(1/1.2));
  $('#reset').addEventListener('click',()=>{
    stopAuto();planZoom=1;planFocus=[...planCenter];syncPlanZoom();
    Object.assign(orbit,{yaw:.14,pitch:1.03,zoom:1});
    placeAtEntrance();
    zoomReadout();dirty=true;
  });
  $('#help-button').addEventListener('click',()=>{
    const p=$('#help');p.hidden=!p.hidden;$('#help-button').setAttribute('aria-expanded',String(!p.hidden));
  });
  for(const b of document.querySelectorAll('[data-key]')){
    b.addEventListener('pointerdown',(e)=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);});
    for(const e of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(e,()=>keys.delete(b.dataset.key));
  }
  window.addEventListener('keydown',(e)=>{
    const k=e.key.toLowerCase();
    if(['+','=','-'].includes(k)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();zoom(k==='-'?1/1.2:1.2);return;}
    if(k==='escape'){stopAuto();select(null);$('#help').hidden=true;$('#help-button').setAttribute('aria-expanded','false');return;}
    if(!['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)||mode==='plan'||mode==='access'||e.ctrlKey||e.metaKey||e.altKey)return;
    e.preventDefault();keys.add(k);
  });
  window.addEventListener('keyup',(e)=>keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>keys.clear());
  window.addEventListener('resize',()=>{dirty=true;});
  attachViewGestures($('#siteplan'),true);
  attachViewGestures(canvas,false);
}
try{
  const req=await fetch('./site-data.json');
  if(!req.ok)throw new Error('Data siteplan belum bisa dimuat.');
  data=await req.json();
  siteWorks=siteWorksLayout(data);
  access=accessLayout(data,siteWorks);
  district=neighborhoodLayout(data.roads[1]);
  for(const lot of data.lots)lot.view=widenStreetView(lot);
  footprints=estateFootprints(data.lots);
  lots=new Map(data.lots.map((lot)=>[lot.id,lot]));
  [model,geometry]=buildEstate(data,footprints);
  try{renderer=createRenderer(canvas,model,geometry);}
  catch(error){
    console.info('Render kawasan pada Canvas 3D:',error.message);
    const newCanvas=canvas.cloneNode(false);canvas.replaceWith(newCanvas);canvas=newCanvas;
    renderer=createSoftwareRenderer(canvas,model,geometry);
  }
  placeAtEntrance();
  roadsRoute=roadRouter();
  drawMap();drawAccessMap();connect();zoomReadout();$('#loading').hidden=true;
  const query=new URLSearchParams(location.search);
  const initialLot=lots.get(query.get('unit'));
  if(initialLot)select(initialLot);
  else if(query.get('view')==='siteplan')setMode('plan');
  else if(query.get('view')==='akses')setMode('access');
  else select(null);
  requestAnimationFrame(frame);
}catch(error){
  console.error(error);
  $('#loading').hidden=true;
  notice('Siteplan gagal dimuat. Muat ulang halaman untuk mencoba lagi.');
}
