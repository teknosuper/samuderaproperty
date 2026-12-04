import {mainLightStops} from './neighborhood.js';
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const mul=(a,k)=>a.map(v=>v*k);
const junction=[-23,-14.84];
const along=[.49,-.87172], into=[.87172,.49];
const from=(s,t=0)=>add(add(junction,mul(along,s)),mul(into,t));
const M=(s,t)=>from(s,t);
const main=[M(-47,-4.25),M(45,-4.25),M(45,4.25),M(-47,4.25)];

export function accessLayout(data,gate){
  const lane=[M(-1.95,-1.1),M(1.95,-1.1),[.8,-3.44],[.8,.46]];
  const sideLanes=[
    [M(-1.55,-1),M(1.55,-1),M(2,-22),M(-1,-22)],
    [M(18,-.5),M(21.1,-.5),M(23.4,22),M(20.15,22)]
  ];
  const route=[M(-22),M(-7),M(-3.65),M(-1.5,1),M(-.42,2.85),M(0,5.9),[-4,-4.14],[.55,-1.65],gate.view];
  const lots=new Map(data.lots.map(lot=>[lot.id,lot]));
  const p=(id,i)=>lots.get(id).poly[i];
  const boundary=[
    p('L09',2),p('L09',3),p('L08',3),p('L07',3),p('L06',3),p('L06',2),p('L05',2),
    p('L04',2),p('L03',2),p('L02',2),p('L01',2),p('L01',3),
    p('R01',0),p('R01',1),p('R02',1),p('R03',1),p('R04',1),p('R05',1),p('R06',1),
    p('R08',1),p('R08',2),p('R07',2),p('L10',1),p('L09',1)
  ];
  const steps=[
    {name:'Jalan raya',point:route[0],look:route[1],pitch:-.03},
    {name:'Mulut gang',point:route[2],mark:junction,look:route[5],pitch:-.035},
    {name:'Gang menuju perumahan',point:route[6],look:route[7],pitch:-.03},
    {name:'Gapura Samudera Residence',point:route.at(-1),mark:gate.gateCenter,look:gate.gateCenter,pitch:.23}
  ];
  const lampAnchors=[
    ...mainLightStops.map(s=>[M(s,5.55),M(s,2.58),5.85,11.3]),
    [[-16.4,-8.3],[-15.5,-11.0],4.9,9.8],
    [[-5.8,-2.45],[-4.8,-4.55],4.8,9.1],
    [[8.3,5.22],[9.28,3.72],4.9,9.5],
    [[28.0,16.29],[28.82,14.16],4.9,9.6]
  ];
  return {main,lane,sideLanes,route,boundary,steps,junction,lampAnchors};
}

const material=(c,rough=.8,grain=[0,0,0])=>[...c,rough,0,...grain];
export function drawAccessRoads(layout,{polygon,paved,pt,quad,block,strip,triangle}){
  const asphalt=material([.205,.207,.198],.92,[3,3,0]), alley=material([.265,.259,.226],.95,[6,5,0]);
  const gravel=material([.4,.358,.279],.97,[12,15,0]);
  const wall=material([.61,.52,.40]), stucco=material([.72,.68,.58]), fascia=material([.47,.315,.202]);
  const roof=material([.225,.24,.258],.92,[8,8,0]), clay=material([.35,.205,.145]);
  const dark=material([.058,.071,.069]), post=material([.42,.425,.388]), signage=material([.64,.49,.23]);
  const p=(s,t,z)=>pt(...from(s,t),z);
  polygon([M(-47,-6.15),M(45,-6.15),M(45,6.05),M(-47,6.05)],-.103,gravel);
  paved(layout.main,-.046,asphalt);
  paved(layout.lane,-.049,alley);
  layout.sideLanes.forEach(lane=>paved(lane,-.052,alley));
  const s0=-1.95, s1=2.0;
  for(const [a,b] of [[-47,s0],[s1,45]])strip(M(a,4.24),M(b,4.24),-.042,.038,gravel);
  for(const [s,t,w,d,h,k] of [[-34,7.3,7,5.5,2.74,0],[-17,7,8.8,5.3,2.55,1],[-8.25,6.7,6.5,5.8,2.95,0],
    [4.6,7.0,7.5,6.3,2.91,1],[13.2,7.6,6.5,5.0,2.58,0],[26,7.4,7.3,6.9,2.74,0],
    [-37,-11.3,8,5.3,2.57,1],[-23,-12.1,8,6,2.62,0],[-9,-12,7,5,2.52,0],
    [6,-13.8,7,6.7,2.7,1],[17,-14.5,8,6,2.63,0],[33,-12.8,7,5.3,2.58,1]]){
    const b=(x0,x1,y0,y1,z0,z1,m)=>block(p,s+x0,s+x1,t+y0,t+y1,z0,z1,m);
    b(0,w,0,d,-.11,h,k?stucco:wall);
    const r=(x,y,z)=>p(s+x,t+y,z);
    const h2=h+1.15;
    quad(r(-.28,-.29,h),r(w+.28,-.29,h),r(w+.28,d/2,h2),r(-.28,d/2,h2),k?roof:clay);
    quad(r(-.28,d/2,h2),r(w+.28,d/2,h2),r(w+.28,d+.29,h),r(-.28,d+.29,h),k?roof:clay);
    triangle(r(0,0,h),r(0,d/2,h2),r(0,d,h),wall);
    triangle(r(w,d,h),r(w,d/2,h2),r(w,0,h),wall);
    const face=t>0?0:d;
    b(.05,w-.05,face-.022,face+.022,h-.12,h+.02,fascia);
    b(w*.37,w*.63,face-.044,face+.044,.02,2.03,dark);
    for(const x of [.14,.72])b(w*x,w*(x+.14),face-.04,face+.04,.89,1.72,dark);
    if(t>0&&s>-12&&s<10){
      b(.12,w-.1,-1.05,.035,2.36,2.46,roof);
      b(.16,.27,-1.05,-.92,.0,2.36,fascia);
      b(w-.27,w-.16,-1.05,-.92,.0,2.36,fascia);
      if(s>0)b(w*.20,w*.80,-1.071,-1.053,2.09,2.35,signage);
    }
  }
  const poles=[-42,-27,-10,3.05,16.45,28,41];
  for(const s of poles){
    block(p,s-.086,s+.086,5.06,5.24,-.12,5.55,post);
    block(p,s-.33,s+.33,5.096,5.21,5.32,5.44,post);
  }
  for(let i=1;i<poles.length;i++){
    const a=poles[i-1],b=poles[i];
    for(const height of [5.36,5.17])for(let j=0;j<10;j++){
      const t=j/10,u=(j+1)/10;
      const low=x=>height-.39*Math.sin(Math.PI*x);
      const x=a+(b-a)*t, y=a+(b-a)*u;
      quad(p(x,5.17,low(t)),p(y,5.17,low(u)),p(y,5.17,low(u)+.017),p(x,5.17,low(t)+.017),dark);
    }
  }
}
