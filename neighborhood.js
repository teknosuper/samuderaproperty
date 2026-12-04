const mix=(a,b,k)=>a.map((n,i)=>n+(b[i]-n)*k);
const orientation=[.87199,.48972];
const across=[-.48972,.87199];
const center=(road)=>mix(road[1],road[2],.5);
const material=(c,rough=.8,glow=0,grain=[0,0,0])=>[...c,rough,glow,...grain];
export const mainLightStops=[-37,-23,-9,7,22,37];
export function neighborhoodLayout(village){
  const end=center(village);
  const pt=(s,t=0)=>end.map((v,i)=>v+orientation[i]*s+across[i]*t);
  const p1=village[1],p2=village[2];
  const shoulder=(p,advance)=>p.map((v,i)=>v+advance*orientation[i]);
  return {
    pt,
    road:[shoulder(p1,-.47),shoulder(p2,-.47),shoulder(p2,53),shoulder(p1,53)],
    lookout:pt(2),destination:pt(45),
    homes:[
      [5,4.6,6.7,5.5,2.9,0],[13.7,5.6,7,6.2,2.8,1],[12.1,12.5,6.2,5.3,2.45,2],
      [5,-11.7,6.9,6.6,2.85,1],[13.9,-10.9,7.5,6.15,2.95,0],[21.8,-13.3,6.2,5.7,2.7,2],
      [11.8,-18.9,7.3,6.4,2.75,2],[3.4,-19.7,6.3,5.3,2.65,0],[-13.5,-13.5,8.4,6.3,2.95,1]
    ]
  };
}

export function drawNeighborhood(layout,{pt,block,polygon,paved,quad,triangle,strip}){
  const a=layout.pt,P=(x,y,z)=>pt(...a(x,y),z);
  const gravel=material([.44,.39,.29],.95,0,[11,13,0]);
  const road=material([.225,.228,.210],.93,0,[5,5,0]);
  const muted=material([.25,.26,.22],.96);
  polygon([a(-.35,-3.23),a(53,-3.23),a(53,3.23),a(-.35,3.23)],-.09,gravel);
  paved(layout.road,-.048,road);
  for(const t of [-2.84,2.84])strip(a(.4,t),a(52.8,t),-.073,.14,muted);
  const plaster=[material([.68,.64,.54],.85,0,[6,6,3]),material([.73,.66,.51],.81),material([.58,.64,.60],.86)];
  const tiles=[material([.34,.16,.10],.88,0,[11,13,2]),material([.43,.215,.138],.85,0,[12,12,1]),material([.23,.24,.22],.81,0,[12,11,0])];
  const tileSeams=[material([.25,.104,.065]),material([.34,.157,.092]),material([.15,.17,.17])];
  const trim=material([.52,.38,.255]), frame=material([.105,.093,.083]), glass=material([.16,.226,.213],.53);
  const apron=material([.44,.409,.330]), foundation=material([.315,.300,.271]);
  const grass=[material([.29,.37,.171],.92,0,[2,2,0]),material([.34,.406,.20],.94,0,[1.5,2,0])];
  for(const [s,t,w,d,h,k] of layout.homes){
    const r=(x,y,z)=>P(s+x,t+y,z),b=(...args)=>block(r,...args);
    const e=t>0?0:d, outward=t>0?-1:1;
    polygon([a(s-.5,t-.87),a(s+w+.8,t-.87),a(s+w+.8,t+d+.75),a(s-.5,t+d+.75)],-.118,grass[k%2]);
    b(.21,w-.19,e+(outward<0?-1.05:-.08),e+(outward<0?.08:1.05),-.103,.013,apron);
    b(0,w,0,d,-.11,.30,foundation);
    b(0,w,0,d,.30,h,plaster[k]);
    b(.11,w-.11,e-.038,e+.038,.30,.43,trim);
    const ridge=h+1.25, e0=-.36, e1=d+.36, mid=d/2;
    quad(r(-.32,e0,h),r(w+.32,e0,h),r(w+.32,mid,ridge),r(-.32,mid,ridge),tiles[k]);
    quad(r(-.32,mid,ridge),r(w+.32,mid,ridge),r(w+.32,e1,h),r(-.32,e1,h),tiles[k]);
    triangle(r(0,0,h),r(0,mid,ridge),r(0,d,h),plaster[k]);
    triangle(r(w,d,h),r(w,mid,ridge),r(w,0,h),plaster[k]);
    for(const sign of [-1,1])for(let j=0;j<7;j++){
      const u=j/7,v=Math.min(1,u+.018),edge=sign<0?e0:e1;
      const f0=mid+(edge-mid)*u,f1=mid+(edge-mid)*v;
      quad(r(-.32,f0,ridge-(ridge-h)*u+.014),r(w+.32,f0,ridge-(ridge-h)*u+.014),
        r(w+.32,f1,ridge-(ridge-h)*v+.014),r(-.32,f1,ridge-(ridge-h)*v+.014),tileSeams[k]);
    }
    b(-.38,w+.38,mid-.09,mid+.09,ridge-.008,ridge+.072,tileSeams[k]);
    const part=(x0,x1,z0,z1,mat,shift=.04)=>{
      const y=e+outward*shift;b(x0,x1,y-.023,y+.023,z0,z1,mat);
    };
    part(w*.43,w*.59,.31,2.21,frame);
    part(w*.449,w*.577,.35,2.15,trim,.069);
    for(const x of [.16,.71]){
      part(w*x,w*(x+.14),1.0,2.02,frame);
      part(w*x+.092,w*(x+.14)-.092,1.09,1.93,glass,.071);
      part(w*x+.092,w*(x+.14)-.092,1.45,1.49,frame,.09);
    }
    for(const x of [.18,w-.18]){
      const y=e+outward*.92;b(x-.071,x+.071,y-.071,y+.071,.03,2.32,trim);
    }
    const awning=e+outward*1.23;
    quad(r(.12,e,2.57),r(w-.12,e,2.57),r(w-.12,awning,2.31),r(.12,awning,2.31),tiles[k]);
  }
  const leafy=[material([.165,.265,.095],.93),material([.255,.359,.135],.9),material([.319,.416,.168],.88)];
  const bark=material([.285,.204,.133]);
  let seed=23601;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  function tree(x,y,h,w,k){
    const p=(a,b,z)=>pt(x+a*w,y+b*w,z*h);
    block(p,-.045,.045,-.045,.045,-.10,.65,bark);
    const base=[],outer=[],top=[];
    for(let i=0;i<6;i++){
      const t=2*Math.PI*i/6,c=Math.cos(t),s=Math.sin(t);
      base.push(p(.44*c,.44*s,.47));outer.push(p(c,s,.72+(i%2)*.08));top.push(p(.6*c,.6*s,1.02));
    }
    for(let i=0;i<6;i++){
      const j=(i+1)%6,mat=leafy[(k+(i%3===0?1:0))%3];
      quad(base[i],base[j],outer[j],outer[i],mat);
      quad(outer[i],outer[j],top[j],top[i],mat);
      triangle(top[i],top[j],p(.10,.02,1.13),mat);
    }
  }
  const plots=[
    [4,18,21,28,14],[24,6,48,21,27],[29,-22,51,-6,31],[-5,-27,24,-22,18],
    [31,23,51,31,12]
  ];
  for(const [s,t,s2,t2,count] of plots){
    polygon([a(s,t),a(s2,t),a(s2,t2),a(s,t2)],-.121,grass[count%2]);
    for(let i=0;i<count;i++){
      const xy=a(s+.63+rand()*(s2-s-1.26),t+.62+rand()*(t2-t-1.24));
      tree(...xy,1.05+1.43*rand(),.42+.40*rand(),Math.floor(rand()*3));
    }
  }
  for(const [x0,y0,x1,y1,count] of [[-14,26,1,66,29],[2,70,41,80,28],[41,45,55,68,23]]){
    for(let i=0;i<count;i++)tree(x0+rand()*(x1-x0),y0+rand()*(y1-y0),1.06+1.34*rand(),.43+.50*rand(),Math.floor(rand()*3));
  }
}

const lightMetal=material([.283,.333,.328],.65);
const lightLens=material([.97,.82,.52],.67,1.45);
export function streetFixtures(layout,layoutAccess,data,{pt,block}){
  const fixtures=[];
  const basis=(p,q)=>q.map((n,i)=>n-p[i]);
  const add=(pole,head,h,radius)=>{
    const [dx,dy]=basis(pole,head),d=Math.hypot(dx,dy);
    const project=(x,y,z)=>pt(pole[0]+(dx*x-dy*y)/d,pole[1]+(dy*x+dx*y)/d,z);
    const b=(...args)=>block(project,...args);
    b(-.105,.105,-.096,.096,-.12,h-.04,lightMetal);
    b(-.162,.162,-.162,.162,-.12,.34,lightMetal);
    b(-.06,d-.12,-.039,.039,h-.04,h+.055,lightMetal);
    b(d-.21,d+.20,-.112,.112,h-.094,h+.031,lightMetal);
    b(d-.17,d+.167,-.083,.083,h-.109,h-.092,lightLens);
    fixtures.push({pos:[...head,h-.112],radius});
  };
  for(const [a,b,h,r] of layoutAccess.lampAnchors)add(a,b,h,r);
  for(const s of [5.1,16.4,28.7,41.3,51])add(layout.pt(s,-3.35),layout.pt(s,-1.02),4.85,9.5);
  for(const p of [data.roads[0][8],data.roads[0][5],data.roads[0][2]]){
    add([p[0]+.058,p[1]],[p[0]+1.38,p[1]-.10],4.7,8.2);
  }
  return fixtures;
}

export function bakeStreetLight(vertices,fixtures){
  const strengths=new Float32Array(vertices.length/17);
  for(let i=0,j=0;i<vertices.length;i+=17,j++){
    let strength=0;
    const x=vertices[i],y=vertices[i+1],z=vertices[i+2];
    for(const {pos:[px,py,pz],radius,intensity=1.16} of fixtures){
      if(z>=pz)continue;
      const dx=px-x,dy=py-y,dz=pz-z;
      const r2=(dx*dx+dy*dy)/(radius*radius);
      if(r2>=1)continue;
      const lambert=Math.max(.08,(vertices[i+3]*dx+vertices[i+4]*dy+vertices[i+5]*dz)/Math.hypot(dx,dy,dz));
      strength+=intensity*(1-r2)**2*lambert*Math.min(1,26/(dz*dz));
    }
    strengths[j]=Math.min(1.65,strength);
  }
  return strengths;
}
