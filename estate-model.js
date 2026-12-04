import {neighborhoodLayout,drawNeighborhood,streetFixtures,bakeStreetLight} from './neighborhood.js';
import {accessLayout,drawAccessRoads,drawVillageDrain} from './access-layout.js';
import {gateLetterPoints,gateLetterFaces} from './gate-label.js';

export function contains(p,poly){
  let inside=false;
  for(const [i,a] of poly.entries()){
    const b=poly[(i+1)%poly.length];
    if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}

const interpolate=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const samePoint=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-6;

// Use the actual frontage and subdivision edges as the four guide lines.
export function parcelFootprint(lot){
  const [frontA,frontB]=lot.front;
  const cameraRight=[-lot.frontNormal[1],lot.frontNormal[0]];
  const wx=frontB[0]-frontA[0],wy=frontB[1]-frontA[1];
  const [left,right]=wx*cameraRight[0]+wy*cameraRight[1]>0?[frontA,frontB]:[frontB,frontA];
  const returnEdge=(corner,opposite)=>{
    const i=lot.poly.findIndex(p=>samePoint(p,corner));
    if(i<0)throw new Error('Batas muka '+lot.id+' tidak ditemukan.');
    const prev=lot.poly[(i+lot.poly.length-1)%lot.poly.length];
    const next=lot.poly[(i+1)%lot.poly.length];
    const rear=samePoint(prev,opposite)?next:prev;
    const length=Math.hypot(rear[0]-corner[0],rear[1]-corner[1]);
    return lot.street==='Jalan Desa'?rear:interpolate(corner,rear,Math.min(1,10/length));
  };
  return [left,right,returnEdge(right,left),returnEdge(left,right)];
}
export function estateFootprints(lots){
  const footprints=new Map(lots.map(lot=>[lot.id,parcelFootprint(lot)]));
  const rowSides=lots.filter(lot=>lot.street!=='Jalan Desa').flatMap(lot=>{
    const [fl,fr,rr,rl]=footprints.get(lot.id);
    return [[fl,rl],[fr,rr]];
  });
  // Join the corner blocks to the rows at the PDF's near-coincident junctions.
  for(const lot of lots.filter(lot=>lot.street==='Jalan Desa')){
    const footprint=footprints.get(lot.id);
    for(const i of [2,3]){
      const point=footprint[i];
      let nearest=point,best=.01;
      for(const [a,b] of rowSides){
        const edge=[b[0]-a[0],b[1]-a[1]];
        const t=((point[0]-a[0])*edge[0]+(point[1]-a[1])*edge[1])/(edge[0]**2+edge[1]**2);
        if(t<0||t>1)continue;
        const aligned=interpolate(a,b,t),d=Math.hypot(point[0]-aligned[0],point[1]-aligned[1]);
        if(d<best){nearest=aligned;best=d;}
      }
      footprint[i]=nearest;
    }
  }
  return footprints;
}
export function housePosition(footprint,width,depth){
  const [fl,fr,rr,rl]=footprint;
  return interpolate(interpolate(fl,fr,width),interpolate(rl,rr,width),depth);
}

const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function triangulate(poly){
  const ids=poly.map((_,i)=>i);
  let sign=0;
  for(let i=0;i<poly.length;i++)sign+=poly[i][0]*poly[(i+1)%poly.length][1]-poly[(i+1)%poly.length][0]*poly[i][1];
  if(sign<0)ids.reverse();
  const triangles=[];
  while(ids.length>3){
    let ear=-1;
    for(let i=0;i<ids.length;i++){
      const q=[ids[(i+ids.length-1)%ids.length],ids[i],ids[(i+1)%ids.length]];
      const [a,b,c]=q.map((i)=>poly[i]);
      if(cross(a,b,c)<1e-7)continue;
      if(ids.some((j)=>!q.includes(j)&&cross(a,b,poly[j])>1e-8&&cross(b,c,poly[j])>1e-8&&cross(c,a,poly[j])>1e-8))continue;
      triangles.push(q);ear=i;break;
    }
    if(ear<0)throw new Error('Batas siteplan tidak bisa ditriangulasi.');
    ids.splice(ear,1);
  }
  triangles.push(ids);
  return triangles;
}
export function siteWorksLayout(data){
  const [local,village]=data.roads;
  const gateLeft=interpolate(local[10],local[9],.31);
  const gateRight=interpolate(local[13],local[14],.57);
  const gateCenter=interpolate(gateLeft,gateRight,.5);
  const left=data.lots.find(lot=>lot.id==='L01');
  const right=data.lots.find(lot=>lot.id==='R01');
  const walls=[[left.poly[3],local[0]],[local[0],local.at(-1)],[local.at(-1),right.poly[0]]];
  const drains=[
    {points:local.slice(0,12),road:local},
    {points:local.slice(12),road:local},
    {points:[interpolate(village[0],village[1],.043),local[11]],road:village},
    {points:[local[12],interpolate(village[0],village[1],.97)],road:village}
  ];
  const dx=gateRight[0]-gateLeft[0],dy=gateRight[1]-gateLeft[1],width=Math.hypot(dx,dy);
  const view=[gateCenter[0]+dy*4.43/width,gateCenter[1]-dx*4.43/width];
  return {gateLeft,gateRight,gateCenter,walls,drains,view};
}

const material=(color,rough=.65,emission=0,grain=[0,0,0])=>[...color,rough,emission,...grain];
const m={
 ground:material([.23,.32,.17],.93,0,[1.7,1.9,0]),
 lot:material([.31,.39,.23],.95,0,[3.7,4.4,0]),
 lot2:material([.33,.385,.22],.93,0,[3.2,3.7,0]),
 white:material([.70,.67,.58]),
 cream:material([.82,.76,.65]),
 trim:material([.79,.76,.67]),
 dark:material([.041,.048,.047]),
 window:material([.14,.23,.26],.22,.05),
 door:material([.42,.225,.10],.48,0,[18,17,1.4]),
 roof:material([.083,.096,.102],.82,0,[8,8,0]),
 shade:material([.12,.126,.13],.7),
 roofJoint:material([.22,.23,.23],.74),
 tile:material([.105,.114,.117],.85),
 zinc:material([.27,.30,.31],.52),
 line:material([.68,.66,.55],.92),
 road:material([.19,.199,.195],.94,0,[14,14,0]),
 public:material([.22,.225,.21],.95,0,[12,13,0]),
 paver:material([.52,.51,.465],.86,0,[9,9,0]),
 paverDark:material([.38,.38,.34],.86,0,[8,8,0]),
 concrete:material([.58,.56,.50],.86),
 trimWall:material([.72,.70,.62],.72),
 plinth:material([.27,.29,.275],.86),
 gateSteel:material([.043,.046,.049],.53),
 gatePanel:material([.021,.023,.026],.76),
 gateEdge:material([.072,.075,.081],.49),
 lettering:material([.98,.99,1],.46,1.31),
 gateDiffuser:material([.84,.90,.96],.55,.89),
 drainBase:material([.035,.045,.045],.89),
 drainIron:material([.35,.39,.39],.7),
 drainRail:material([.205,.245,.245],.71),
 fieldSoil:material([.24,.194,.121],.94,0,[.72,.72,0]),
 fieldRow:material([.29,.227,.137],.93),
 cropDark:material([.20,.33,.122],.92,0,[2,2,0]),
 cropLight:material([.34,.45,.162],.87,0,[1.5,2,0]),
 lamp:material([.9,.76,.50],.4,.16)
};
export function buildEstate(data,footprints=estateFootprints(data.lots),interiorUnit=null){
  const verts=[];
  const triangle=(pa,pb,pc,mat)=>{
    const [a,b,c]=[pa,pb,pc].map((x)=>x.slice(0,3));
    const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const mag=Math.hypot(...n);
    if(mag<1e-9)return;
    const unit=n.map((x)=>x/mag);
    for(const [xyz,raw] of [[a,pa],[b,pb],[c,pc]])verts.push(...xyz,...unit,...raw.slice(3,6),...mat);
  };
  const quad=(a,b,c,d,mat)=>{triangle(a,b,c,mat);triangle(a,c,d,mat);};
  const pt=(x,y,z)=>[x,y,z,x,y,z];
  function polygon(points,z,mat){
    const p=points.map(([x,y])=>pt(x,y,z));
    for(const [a,b,c] of triangulate(points))triangle(p[a],p[b],p[c],mat);
  }
  function paved(points,z,mat){
    function segment(a,b,c){
      const len=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2;
      const lengths=[len(a,b),len(b,c),len(c,a)],longest=Math.max(...lengths);
      if(longest<=4.8){triangle(pt(...a,z),pt(...b,z),pt(...c,z),mat);return;}
      if(lengths[1]===longest)[a,b,c]=[b,c,a];
      else if(lengths[2]===longest)[a,b,c]=[c,a,b];
      const mid=interpolate(a,b,.5);
      segment(a,mid,c);segment(mid,b,c);
    }
    for(const [a,b,c] of triangulate(points))segment(points[a],points[b],points[c]);
  }
  function strip(a,b,z,w,mat){
    const v=[b[0]-a[0],b[1]-a[1]],len=Math.hypot(...v);
    if(len<.05)return;
    const n=[-v[1]*w/len/2,v[0]*w/len/2],l=(q,t)=>pt(q[0]+n[0]*t,q[1]+n[1]*t,z);
    quad(l(a,-1),l(b,-1),l(b,1),l(a,1),mat);
  }
  function block(project,x0,x1,y0,y1,z0,z1,mat){
    const a=project(x0,y0,z0),b=project(x1,y0,z0),c=project(x1,y1,z0),d=project(x0,y1,z0);
    const e=project(x0,y0,z1),f=project(x1,y0,z1),g=project(x1,y1,z1),h=project(x0,y1,z1);
    quad(a,b,f,e,mat);quad(b,c,g,f,mat);quad(c,d,h,g,mat);quad(d,a,e,h,mat);
    quad(e,f,g,h,mat);
  }
  function house(lot,i){
    const footprint=footprints.get(lot.id);
    const project=(x,y,z)=>[...housePosition(footprint,x/6,y/10),z,x,y,z];
    const b=(...args)=>block(project,...args);
    const surface=(x0,x1,y0,y1,z0,z1,mat)=>quad(project(x0,y0,z0),project(x1,y0,z0),project(x1,y1,z1),project(x0,y1,z1),mat);
    const wall=i%3===1?m.white:m.cream;
    // Retained carport and access positions from the unit reference.
    b(.07,2.96,.08,4.15,0,.036,m.paverDark);
    b(3.02,5.94,.08,2.65,0,.038,m.paver);
    for(let k=1;k<6;k++)b(3.08,5.88,.42*k,.023+.42*k,.036,.042,m.line);
    b(0,.11,0,10,.035,2.61,wall);
    b(5.89,6,0,10,.035,2.61,wall);
    b(0,6,9.86,10,.035,2.69,wall);
    b(.08,3.02,3.98,4.15,.04,2.77,wall);
    b(2.95,3.06,2.39,4.12,.04,2.66,wall);
    b(3.02,5.94,2.41,2.57,.035,2.82,wall);
    b(2.95,3.055,.17,.28,.035,2.46,m.dark);
    b(0,6,0,.14,2.40,2.55,m.dark);

    surface(0,6,0,2.70,2.53,2.84,m.zinc);
    for(let j=1;j<31;j++){
      const x=j*.187;
      surface(x,x+.022,.016,2.68,2.54,2.853,m.shade);
    }
    surface(0,6,2.70,6.11,2.84,4.11,m.roof);
    surface(0,6,6.11,10,4.11,2.69,m.roof);
    for(const [a,b] of [[0,.062],[5.938,6]]){
      surface(a,b,0,2.70,2.549,2.86,m.roofJoint);
      surface(a,b,2.70,6.11,2.86,4.13,m.roofJoint);
      surface(a,b,6.11,10,4.13,2.71,m.roofJoint);
    }
    for(let j=1;j<12;j++){
      const y=2.70+j*.282,z=2.84+(y-2.70)*(1.27/3.41);
      surface(.09,5.91,y,y+.024,z+.008,z+.018,j%3?m.shade:m.tile);
      const y2=6.11+j*.307,z2=4.11-(y2-6.11)*(1.42/3.89);
      surface(.09,5.91,y2,y2+.024,z2+.012,z2+.004,m.tile);
    }
    for(const x of [0,6]){
      const side=(y0,y1,z0,z1)=>{
        const a=project(x,y0,2.609),b=project(x,y1,2.609);
        const c=project(x,y1,z1),d=project(x,y0,z0);
        if(x===0)quad(b,a,d,c,wall);
        else quad(a,b,c,d,wall);
      };
      side(.70,2.70,2.61,2.84);
      side(2.70,6.11,2.84,4.11);
      side(6.11,10,4.11,2.69);
    }
    b(3.40,4.30,2.372,2.421,.05,2.18,m.dark);
    b(3.455,4.247,2.350,2.387,.066,2.135,m.door);
    b(4.11,4.20,2.328,2.358,.98,1.015,m.dark);
    b(3.40,4.30,2.374,2.425,2.215,2.49,m.dark);
    b(3.44,4.26,2.352,2.38,2.247,2.455,m.window);
    function window(x0,x1,y,z0,z1){
      b(x0,x1,y-.038,y+.012,z0,z1,m.dark);
      b(x0+.033,x1-.034,y-.050,y-.034,z0+.042,z1-.041,m.window);
    }
    window(4.88,5.43,2.41,.82,2.10);
    window(.52,.86,3.98,.79,2.08);window(2.18,2.52,3.98,.79,2.08);
    for(const x of [3.18,4.49]){
      b(x-.038,x+.038,2.369,2.412,1.72,1.94,m.dark);
      b(x-.026,x+.026,2.350,2.370,1.765,1.895,m.lamp);
    }
  }
  const access=accessLayout(data,siteWorksLayout(data));
  const builders={polygon,paved,pt,quad,block,strip,triangle};
  drawVillageDrain(access.villageDrain,builders,m.ground);
  for(const [i,lot] of data.lots.entries()){
    polygon(lot.poly,-.012,i%2?m.lot:m.lot2);
    for(const [j,a] of lot.poly.entries())strip(a,lot.poly[(j+1)%lot.poly.length],.004,.045,m.line);
    if(lot.id!==interiorUnit)house(lot,i);
  }
  const district=neighborhoodLayout(data.roads[1]);
  drawAccessRoads(access,builders);
  drawNeighborhood(district,builders);
  data.roads.forEach((road,i)=>paved(road,-.027-i*.008,i?m.public:m.road));
  for(const [i,road] of data.roads.entries()){
    for(const [j,p] of road.entries()){
      const q=road[(j+1)%road.length];
      if((!i && j===Math.floor(road.length/2)) || (i===1 && j===1))continue;
      if(Math.hypot(q[0]-p[0],q[1]-p[1])>1)strip(p,q,-.012-i*.008,i?.05:.075,m.line);
    }
  }
  const {gateLeft,gateRight,walls,drains}=siteWorksLayout(data);
  function frameBetween(a,b){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const axis=b.map((v,i)=>(v-a[i])/length),normal=[-axis[1],axis[0]];
    return {length,normal,project:(x,y,z)=>pt(a[0]+axis[0]*x+normal[0]*y,a[1]+axis[1]*x+normal[1]*y,z)};
  }
  const gate=frameBetween(gateLeft,gateRight), span=gate.length;
  const g=(...args)=>block(gate.project,...args);
  for(const x of [.16,span-.16]){
    g(x-.060,x+.060,-.060,.060,-.08,4.00,m.gateSteel);
    g(x-.105,x+.105,-.105,.105,-.045,.022,m.gateEdge);
  }
  g(.03,span-.03,-.097,.097,3.925,4.445,m.gatePanel);
  g(.025,span-.025,-.100,.100,4.429,4.450,m.gateEdge);
  g(.025,span-.025,-.100,.100,3.925,3.944,m.gateEdge);
  g(.24,span-.24,-.018,.018,3.914,3.929,m.gateDiffuser);
  for(const side of [-1,1]){
    const points=gateLetterPoints.map(([x,z])=>gate.project(span/2+x*5.62*-side,side*.101,4.183+z*.300));
    for(const [a,b,c] of gateLetterFaces)triangle(points[a],points[b],points[c],m.lettering);
  }
  for(const [a,b] of walls){
    const wall=frameBetween(a,b),w=(...args)=>block(wall.project,...args);
    w(0,wall.length,-.11,.11,-.12,1.89,m.concrete);
    w(0,wall.length,-.124,.124,-.12,.22,m.plinth);
    w(0,wall.length,-.153,.153,1.87,2.01,m.trimWall);
    const posts=Math.ceil(wall.length/2.75);
    for(let i=0;i<=posts;i++){
      const x=i*wall.length/posts;
      const left=Math.max(0,x-.128),right=Math.min(wall.length,x+.128);
      w(left,right,-.17,.17,-.12,2.03,m.concrete);
    }
  }
  function grate(a,b,road){
    const inner=frameBetween(a,b),L=inner.length;
    const test=inner.project(L/2,.2,0);
    const s=contains(test,road)?1:-1;
    const p=(x,y,z)=>inner.project(x,y*s,z);
    const band=(a,b,low,high,z,mat)=>quad(p(a,low,z),p(b,low,z),p(b,high,z),p(a,high,z),mat);
    const w=(a,b,low,high,z0,z1,mat)=>block(inner.project,a,b,Math.min(low*s,high*s),Math.max(low*s,high*s),z0,z1,mat);
    if(L<.4)return;
    band(0,L,.028,.437,-.014,m.drainBase);
    w(0,L,.014,.076,-.024,.035,m.concrete);
    w(0,L,.399,.466,-.026,.026,m.concrete);
    band(0,L,.075,.105,.035,m.drainRail);
    band(0,L,.367,.401,.035,m.drainRail);
    band(.028,L-.028,.207,.227,.024,m.drainRail);
    const segments=Math.ceil(L/.142);
    for(let i=0;i<segments;i++){
      const x=(i+.5)*L/segments;
      band(Math.max(0,x-.021),Math.min(L,x+.021),.092,.385,.038,m.drainIron);
    }
  }
  for(const {points,road} of drains)
    for(let i=1;i<points.length;i++)grate(points[i-1],points[i],road);
  function field(x0,y0,x1,y1,vertical){
    polygon([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],-.123,m.fieldSoil);
    const xMax=vertical?x1-x0:y1-y0,yMax=vertical?y1-y0:x1-x0;
    const f=(u,v,z)=>vertical?pt(x0+u,y0+v,z):pt(x0+v,y0+u,z);
    for(let u=.62,j=0;u<xMax-.31;u+=.96,j++){
      block(f,u-.30,u+.30,.36,yMax-.36,-.123,-.074,m.fieldRow);
      quad(f(u-.17,.51,-.07),f(u+.17,.51,-.07),f(u+.17,yMax-.51,-.07),f(u-.17,yMax-.51,-.07),j%3===0?m.cropLight:m.cropDark);
      for(let v=.70;v<yMax-.42;v+=1.82){
        const shift=Math.sin(u*5+v*7)*.075;
        const a=f(u-.145,v-.31,-.069),b=f(u+.155,v-.25,-.067);
        const c=f(u+.13,v+.25,-.068),d=f(u-.16,v+.28,-.069);
        const crown=f(u+shift,v,.07+(j%2)*.04),mat=j%3===0?m.cropLight:m.cropDark;
        triangle(a,b,crown,mat);triangle(b,c,crown,mat);
        triangle(c,d,crown,mat);triangle(d,a,crown,mat);
      }
    }
  }
  [[-17,5,-2.1,33,true],[-17,35,-2.1,63,true],[-17,65,9.8,81,false],
   [12,70.4,39.9,82,false],[42,56,54,73,true],
   [-7,-17,17,-9,false],[19,-15,40,-7,false]]
    .forEach(plot=>field(...plot));
  const fixtures=streetFixtures(district,access,data,builders);
  const signLights=[.30,.70].map(t=>({pos:gate.project(span*t,0,3.91).slice(0,3),radius:4.4,intensity:.28}));
  const geometry=new Float32Array(verts);
  return [{counts:[geometry.length/17],doors:[],lights:[],streetLight:interiorUnit?null:bakeStreetLight(geometry,[...fixtures,...signLights]),
    streetLampCount:fixtures.length,sunCenter:[19,26,0],sunSize:95,far:480},geometry];
}
