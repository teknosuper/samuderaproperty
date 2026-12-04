import {clamp,createRenderer,forward,loadScene,look,multiply,perspective} from './engine.js';
import {createSoftwareRenderer} from './software.js';
import {createNavigation,stops} from './navigation.js';
import {addSurroundings} from './unit-surroundings.js';
import {roomAt} from './room-lighting.js';

const $=(s)=>document.querySelector(s);
const elements={
  start:$('#start'), modes:[...document.querySelectorAll('[data-mode-button]')], help:$('#help'),
  helpButton:$('#help-button'), map:$('#map'), mapButton:$('#map-toggle'), floor:$('#floor'),
  roomLight:$('#room-light'), switches:$('#wall-switches'),
  stops:$('#stops'), status:$('#walk-status'), loading:$('#loading'), notice:$('#notice')
};
let canvas=$('#view');
const d2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const shortest=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const keys=new Set();
const requestedUnit=new URLSearchParams(window.location.search).get('unit')||'';
const unitId=/^(?:L(?:0[1-9]|10)|R0[1-8])$/.test(requestedUnit)?requestedUnit:null;
let estateReady=false;
if(unitId){
  document.title='Unit '+unitId+' · Samudra Residence 1, Babalan Kidul';
  const navLabel=document.querySelector('[data-mode-button="outside"]');
  navLabel.textContent='Pintu masuk';
  const badge=document.querySelector('#tour-unit');
  badge.textContent='Unit '+unitId;
  badge.hidden=false;
}
let mode='outside',model,renderer,nav;
const walk={point:[3.83,1.48],yaw:0,pitch:-.045,fov:Math.PI/3};
const bathroomView=()=>model?.roomSwitches&&roomAt(...walk.point)===5;
const eyeHeight=()=>bathroomView()?1.32:1.60;
const walkFieldOfView=()=>bathroomView()?Math.min(1.74,walk.fov+.55):walk.fov;
const orbit={yaw:-.12,pitch:.27,zoom:1};
let path=[],targetStop=null,arrived='access',turnTo=null,drag=null;
let doorProgress=[],dirty=true,oldTime=0,noticeTimeout;
let lightMask=-1,currentCircuit=-1;
const switchButtons=[];
const lowMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;

function notify(message) {
  clearTimeout(noticeTimeout);
  elements.notice.textContent=message;elements.notice.hidden=false;
  noticeTimeout=setTimeout(()=>{elements.notice.hidden=true;},3900);
}
function activeStop(id) {
  arrived=id;
  for(const button of elements.stops.children)button.setAttribute('aria-current',String(button.dataset.stop===id));
}
function say(message) {if(elements.status.textContent!==message)elements.status.textContent=message;}
function toggleLight(circuit){
  if(circuit<0)return;
  lightMask^=1<<circuit;
  dirty=true;
}
function connectLights(){
  if(!model.roomSwitches?.length)return;
  lightMask=(1<<model.roomSwitches.length)-1;
  elements.roomLight.addEventListener('click',()=>toggleLight(currentCircuit));
  for(const [circuit,spec] of model.roomSwitches.entries()){
    const button=document.createElement('button');
    button.type='button';button.className='wall-switch';button.hidden=true;
    button.setAttribute('aria-label','Saklar dinding '+spec.name.toLowerCase());
    button.title='Saklar '+spec.name.toLowerCase();
    button.addEventListener('click',()=>toggleLight(circuit));
    elements.switches.append(button);
    switchButtons.push(button);
  }
}
function drawSwitches(position,direction,fov){
  if(!switchButtons.length)return;
  currentCircuit=mode==='walk'?roomAt(...walk.point):-1;
  const main=elements.roomLight;
  main.hidden=currentCircuit<0;
  if(currentCircuit>=0){
    const label='Lampu '+model.roomSwitches[currentCircuit].name.toLowerCase();
    const on=Boolean(lightMask&(1<<currentCircuit));
    main.setAttribute('aria-label',label);
    main.setAttribute('aria-pressed',String(on));
    const text=label+' · '+(on?'Nyala':'Padam');
    if(main.textContent!==text)main.textContent=text;
  }
  const w=canvas.clientWidth,h=Math.max(1,canvas.clientHeight);
  const m=multiply(perspective(fov,w/h),look(position,direction));
  for(const [i,button] of switchButtons.entries()){
    const {position:[x,y,z],normal:[nx,ny]}=model.roomSwitches[i];
    const distanceX=position[0]-x,distanceY=position[1]-y;
    const front=distanceX*nx+distanceY*ny>.04;
    const depth=m[3]*x+m[7]*y+m[11]*z+m[15];
    const sx=(m[0]*x+m[4]*y+m[8]*z+m[12])/depth;
    const sy=(m[1]*x+m[5]*y+m[9]*z+m[13])/depth;
    button.hidden=currentCircuit!==i||!front||Math.hypot(distanceX,distanceY)>2.7||depth<=.10||Math.abs(sx)>.95||Math.abs(sy)>.89;
    button.setAttribute('aria-pressed',String(Boolean(lightMask&(1<<i))));
    if(!button.hidden){
      button.style.left=((sx+1)*w/2)+'px';
      button.style.top=((1-sy)*h/2)+'px';
    }
  }
}
function modeTo(next) {
  if(!renderer)return;
  mode=next;document.body.dataset.mode=mode;
  elements.stops.hidden=mode!=='walk';
  if(mode==='outside'){
    path=[];targetStop=null;turnTo=null;keys.clear();
    activeStop(null);
  } else activeStop(atStop()?.id);
  for(const button of elements.modes)button.setAttribute('aria-pressed',String(button.dataset.modeButton===mode));
  dirty=true;
}
function atStop() {
  return stops.find((s)=>d2(s.point,walk.point)<.36);
}
function go(point,stop=null) {
  const next=nav.route(walk.point,point);
  if(next===null){say('Jalur tidak tersedia dari posisi ini.');return;}
  path=next;
  targetStop=estateReady&&stop?.id==='carport'?{...stop,heading:Math.PI,pitch:-.12}:stop;
  turnTo=null;
  if(stop){
    activeStop(stop.id);
    if(!path.length)finishWalk();
    else say('Menuju '+stop.name.toLowerCase()+'…');
  }else{
    activeStop(null);
    say('Berjalan…');
  }
  dirty=true;
}
function finishWalk() {
  if(targetStop){
    turnTo={yaw:targetStop.heading,pitch:targetStop.pitch};
    say(targetStop.name);
  }else say(atStop()?.name || 'Tur rumah');
  targetStop=null;
}
function start() {
  walk.point=[...stops[0].point];walk.yaw=0;walk.pitch=-.045;
  modeTo('walk');
  go(stops[1].point,stops[1]);
}
function zoom(amount) {
  if(mode==='outside')orbit.zoom=clamp(orbit.zoom+amount,.57,1.58);
  else walk.fov=clamp(walk.fov+amount*.63,.75,1.32);
  dirty=true;
}
function setMap(open) {
  elements.map.hidden=!open;
  elements.mapButton.setAttribute('aria-pressed',String(open));
  dirty=true;
}
function setHelp(open) {
  elements.help.hidden=!open;
  elements.helpButton.setAttribute('aria-expanded',String(open));
}
function stopWalking() {
  path=[];targetStop=null;turnTo=null;
  activeStop(atStop()?.id);
  say(atStop()?.name || 'Tur rumah');
}
function interaction() {
  elements.start.disabled=false;
  elements.start.addEventListener('click',start);
  for(const b of elements.modes)b.addEventListener('click',()=>{
    if(unitId && b.dataset.modeButton==='outside'){
      modeTo('walk');go(stops[0].point,stops[0]);
    }else if(b.dataset.modeButton==='walk' && mode==='outside'){
      modeTo('walk');say(atStop()?.name || 'Tur rumah');
    }else modeTo(b.dataset.modeButton);
  });
  elements.helpButton.addEventListener('click',()=>setHelp(elements.help.hidden));
  elements.mapButton.addEventListener('click',()=>setMap(elements.map.hidden));
  $('#map-close').addEventListener('click',()=>setMap(false));
  $('#zoom-in').addEventListener('click',()=>zoom(-.13));
  $('#zoom-out').addEventListener('click',()=>zoom(.13));
  for(const stop of stops){
    const b=document.createElement('button');
    b.type='button';b.textContent=stop.name;b.dataset.stop=stop.id;
    b.setAttribute('aria-current','false');
    b.addEventListener('click',()=>go(stop.point,stop));
    elements.stops.append(b);
  }
  for(const button of document.querySelectorAll('[data-move]')){
    button.addEventListener('pointerdown',(e)=>{
      e.preventDefault();button.setPointerCapture(e.pointerId);
      keys.add(button.dataset.move);
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>keys.delete(button.dataset.move));
  }
  const controls=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','escape','+','-'];
  window.addEventListener('keydown',(e)=>{
    const key=e.key.toLowerCase();
    if(!controls.includes(key)||e.ctrlKey||e.metaKey||e.altKey)return;
    if(key==='escape'){
      stopWalking();setHelp(false);setMap(false);return;
    }
    if(key==='+'||key==='-'){e.preventDefault();zoom(key==='+'?-.12:.12);return;}
    if((mode==='walk'||document.activeElement===canvas))e.preventDefault();
    keys.add(key);
  });
  window.addEventListener('keyup',(e)=>keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>{keys.clear();drag=null;});
  canvas.addEventListener('wheel',(e)=>{e.preventDefault();zoom(clamp(e.deltaY*.001,-.17,.17));},{passive:false});
  canvas.addEventListener('pointerdown',(e)=>{
    if(e.button!==0 && e.button!==2)return;
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({preventScroll:true});
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,distance:0,button:e.button};
  });
  canvas.addEventListener('contextmenu',(e)=>e.preventDefault());
  canvas.addEventListener('pointermove',(e)=>{
    if(!drag || e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.distance+=Math.abs(dx)+Math.abs(dy);
    drag.x=e.clientX;drag.y=e.clientY;
    if(drag.distance<=4)return;
    if(mode==='outside'){
      orbit.yaw=clamp(orbit.yaw-dx*.006,-1.14,1.14);
      orbit.pitch=clamp(orbit.pitch+dy*.005,.06,1.2);
    }else{
      walk.yaw-=dx*.0047;
      walk.pitch=clamp(walk.pitch+dy*.0047,-1.2,1.2);
      turnTo=null;
    }
    dirty=true;
  });
  canvas.addEventListener('pointerup',(e)=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(mode==='walk'&&drag.distance<7&&drag.button===0)floorClick(e.clientX,e.clientY);
    drag=null;
  });
  canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('webglcontextlost',(e)=>{
    e.preventDefault();
    const next=canvas.cloneNode(false);
    canvas.replaceWith(next);canvas=next;
    renderer=createSoftwareRenderer(canvas,model,geometry);
    interactionCanvasFallback();
    notify('Mode 3D ringan aktif.');dirty=true;
  },{once:true});
  elements.floor.addEventListener('click',(e)=>{
    if(mode!=='walk')modeTo('walk');
    const r=elements.floor.getBoundingClientRect();
    const x=(e.clientX-r.left)*260/r.width,y=(e.clientY-r.top)*340/r.height;
    go([(x-37)/31,(309-y)/28]);
  });
  window.addEventListener('resize',()=>{dirty=true;});
}

function interactionCanvasFallback() {
  let p=null;
  canvas.addEventListener('pointerdown',(e)=>{
    canvas.setPointerCapture(e.pointerId);p=[e.clientX,e.clientY,0];
  });
  canvas.addEventListener('pointermove',(e)=>{
    if(!p)return;
    const dx=e.clientX-p[0],dy=e.clientY-p[1];
    p=[e.clientX,e.clientY,p[2]+Math.abs(dx)+Math.abs(dy)];
    if(mode==='walk'){walk.yaw-=dx*.005;walk.pitch=clamp(walk.pitch+dy*.005,-1.2,1.2);}
    else{orbit.yaw=clamp(orbit.yaw-dx*.006,-1.14,1.14);orbit.pitch=clamp(orbit.pitch+dy*.005,.06,1.2);}
    dirty=true;
  });
  canvas.addEventListener('pointerup',(e)=>{if(p&&p[2]<7&&mode==='walk')floorClick(e.clientX,e.clientY);p=null;});
  canvas.addEventListener('pointercancel',()=>{p=null;});
  canvas.addEventListener('wheel',(e)=>{e.preventDefault();zoom(clamp(e.deltaY*.001,-.17,.17));},{passive:false});
}
function floorClick(x,y) {
  const b=canvas.getBoundingClientRect();
  const ndcX=(x-b.left)/b.width*2-1,ndcY=1-(y-b.top)/b.height*2;
  const q=Math.tan(walkFieldOfView()/2),f=forward(walk.yaw,walk.pitch);
  const r=[Math.cos(walk.yaw),-Math.sin(walk.yaw),0];
  const u=[-Math.sin(walk.yaw)*Math.sin(walk.pitch),-Math.cos(walk.yaw)*Math.sin(walk.pitch),Math.cos(walk.pitch)];
  const ray=f.map((k,i)=>k+r[i]*ndcX*q*b.width/b.height+u[i]*ndcY*q);
  if(ray[2]>-.115)return;
  const t=-eyeHeight()/ray[2];
  const pt=[walk.point[0]+ray[0]*t,walk.point[1]+ray[1]*t];
  if(t>9||pt[0]<0||pt[0]>6||pt[1]<-2.2||pt[1]>10.1)return;
  go(pt);
}
function drawPlan() {
  if(elements.map.hidden)return;
  const ctx=elements.floor.getContext('2d');
  const X=(x)=>37+x*31,Y=(y)=>309-y*28;
  const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(X(x),Y(y+h),w*31,h*28)};
  ctx.clearRect(0,0,260,340);
  ctx.strokeStyle='#9d9e86';ctx.strokeRect(X(0),Y(10),186,280);
  fill(0,0,3,4,'#4a5142');fill(3,0,3,2.5,'#4a5142');
  fill(3,2.5,3,4.5,'#796b51');fill(0,4,2.82,2.88,'#536052');
  fill(2.82,7.05,3.18,2.9,'#536052');fill(0,7,2.78,2.96,'#6c7256');
  fill(1.72,8.54,1.27,1.41,'#52686b');
  for(const [n,x,y,w,h,a] of model.blockers){
    if(!/^(Fasad|Pagar|Tiang|Pembatas|Sambungan|Dinding|Kamar|KM)/.test(n))continue;
    ctx.save();ctx.translate(X(x),Y(y));ctx.scale(31,-28);ctx.rotate(a);
    ctx.fillStyle='#dfd5b6';ctx.fillRect(-w,-h,w*2,h*2);
    ctx.restore();
  }
  ctx.font='bold 10px Arial';ctx.textAlign='center';ctx.fillStyle='#fff5df';
  for(const [name,x,y] of [['Carport',1.5,1.95],['Akses',4.5,1.05],['Ruang tamu',4.54,4.95],
    ['Kamar 1',1.26,5.56],['Kamar 2',4.49,8.39],['Dapur',.78,7.89],['KM',2.21,9.02],['Jalan',3,-.56]]){
    ctx.fillText(name,X(x),Y(y));
  }
  if(mode==='walk'){
    if(path.length){
      ctx.setLineDash([3,3]);ctx.strokeStyle='#fff2b1';ctx.beginPath();ctx.moveTo(X(walk.point[0]),Y(walk.point[1]));
      for(const [x,y] of path)ctx.lineTo(X(x),Y(y));ctx.stroke();ctx.setLineDash([]);
    }
    ctx.save();ctx.translate(X(walk.point[0]),Y(walk.point[1]));ctx.rotate(walk.yaw);
    ctx.fillStyle='#ffc764';ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(6,7);ctx.lineTo(0,5);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();ctx.restore();
  }
}
function frame(time) {
  const dt=Math.min((time-(oldTime||time))/1000,.14);oldTime=time;
  if(mode==='walk'){
    const move=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));
    const strafe=Number(keys.has('d'))-Number(keys.has('a'));
    const turn=Number(keys.has('arrowright'))-Number(keys.has('arrowleft'));
    if(move||strafe||turn){
      if(path.length||targetStop||turnTo)stopWalking();
      walk.yaw+=turn*dt*1.8;
      const distance=1.85*dt/Math.hypot(move,strafe,0.0001);
      const dx=(Math.sin(walk.yaw)*move+Math.cos(walk.yaw)*strafe)*distance;
      const dy=(Math.cos(walk.yaw)*move-Math.sin(walk.yaw)*strafe)*distance;
      const [x,y]=walk.point;
      if(nav.clearLine([x,y],[x+dx,y+dy]))walk.point=[x+dx,y+dy];
      else if(nav.clearLine([x,y],[x+dx,y]))walk.point=[x+dx,y];
      else if(nav.clearLine([x,y],[x,y+dy]))walk.point=[x,y+dy];
      const now=atStop();
      if(now?.id!==arrived){activeStop(now?.id);say(now?.name||'Tur rumah');}
      dirty=true;
    }else if(path.length){
      const next=path[0], d=d2(walk.point,next), speed=lowMotion?2.2:1.75;
      const heading=Math.atan2(next[0]-walk.point[0],next[1]-walk.point[1]);
      if(!drag){
        walk.yaw+=shortest(walk.yaw,heading)*Math.min(dt*4.4,1);
        walk.pitch+=(-.075-walk.pitch)*Math.min(dt*4,1);
      }
      if(d<=dt*speed)walk.point=path.shift();
      else walk.point=walk.point.map((v,i)=>v+(next[i]-v)*dt*speed/d);
      if(!path.length)finishWalk();
      dirty=true;
    }else if(turnTo){
      const a=shortest(walk.yaw,turnTo.yaw),b=turnTo.pitch-walk.pitch;
      const k=Math.min(1,dt*(lowMotion?15:6));
      walk.yaw+=a*k;walk.pitch+=b*k;
      if(Math.abs(a)+Math.abs(b)<.012)turnTo=null;
      dirty=true;
    }
  }else{
    const turn=Number(keys.has('arrowright'))-Number(keys.has('arrowleft'));
    const tilt=Number(keys.has('arrowup'))-Number(keys.has('arrowdown'));
    if(turn||tilt){
      orbit.yaw=clamp(orbit.yaw+turn*dt,-1.14,1.14);orbit.pitch=clamp(orbit.pitch+tilt*dt,.06,1.2);dirty=true;
    }
  }
  for(const [i,d] of model.doors.entries()){
    const wanted=mode==='walk'&&d2(walk.point,d.center)<1.22?1:0;
    const a=doorProgress[i],b=a+clamp(wanted-a,-dt*1.9,dt*3.6);
    if(a!==b){doorProgress[i]=b;dirty=true;}
  }
  if(dirty){
    let position,direction,fov;
    if(mode==='outside'){
      const narrow=canvas.clientWidth<680,aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
      const center=[6,3.5,1.45];
      const dist=(narrow?Math.max(28,23/aspect):Math.max(28.4,39/aspect))*orbit.zoom;
      const horizontal=dist*Math.cos(orbit.pitch);
      position=[center[0]+Math.sin(orbit.yaw)*horizontal,center[1]-Math.cos(orbit.yaw)*horizontal,1.2+dist*Math.sin(orbit.pitch)];
      const lookAt=[center[0]-(narrow?0:5.1)*Math.cos(orbit.yaw),center[1],center[2]-(narrow?dist*.09:0)];
      direction=lookAt.map((x,i)=>x-position[i]);fov=.88;
    }else{
      position=[...walk.point,eyeHeight()];direction=forward(walk.yaw,walk.pitch);fov=walkFieldOfView();
    }
    renderer.render({position,direction,fov,doors:doorProgress,roomLights:lightMask});
    drawSwitches(position,direction,fov);
    drawPlan();dirty=false;
  }
  requestAnimationFrame(frame);
}

let geometry;
try{
  [model,geometry]=await loadScene();
  if(unitId&&model.unitRanges){
    try{
      [model,geometry]=await addSurroundings(unitId,model,geometry);
      estateReady=true;
    }catch(error){
      console.warn('Siteplan context could not be loaded:',error);
      notify('Lingkungan kawasan gagal dimuat. Tur interior masih bisa digunakan.');
    }
  }
  nav=createNavigation(model.blockers);
  doorProgress=model.doors.map(()=>0);
  try{renderer=createRenderer(canvas,model,geometry);}
  catch(error){
    console.info('Using software 3D renderer:',error.message);
    const next=canvas.cloneNode(false);canvas.replaceWith(next);canvas=next;
    renderer=createSoftwareRenderer(canvas,model,geometry);
    notify('Mode 3D ringan aktif.');
  }
  connectLights();
  interaction();
  if(unitId){modeTo('walk');say('Pintu masuk · '+unitId);}
  elements.loading.hidden=true;
  requestAnimationFrame(frame);
}catch(error){
  console.error(error);
  elements.loading.hidden=true;
  notify('Model 3D gagal dimuat. Muat ulang halaman untuk mencoba lagi.');
}
