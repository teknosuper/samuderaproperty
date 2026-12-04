import {roomAt} from './room-lighting.js';

const unit=(v)=>{
  const n=Math.hypot(...v)||1;
  return v.map((x)=>x/n);
};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const rgb=(x)=>Math.min(255,Math.round(Math.sqrt(Math.max(0,x)/(1+x*.19))*255));
export function createSoftwareRenderer(canvas,model,vertices) {
  const ctx=canvas.getContext('2d',{alpha:true});
  const near=.075;
  let frame,depth,W,H;
  const projection=new Float32Array(vertices.length/17*3);
  const circuits=model.roomSwitches?new Int8Array(vertices.length/51).fill(-1):null;
  if(circuits)for(let i=0;i<vertices.length;i+=51){
    const z=(vertices[i+2]+vertices[i+19]+vertices[i+36])/3;
    if(z<2.9)circuits[i/51]=roomAt((vertices[i]+vertices[i+17]+vertices[i+34])/3,
      (vertices[i+1]+vertices[i+18]+vertices[i+35])/3);
  }
  function render({position,direction,fov,doors,night=false,roomLights=-1}) {
    const resolution=Math.min(1,(night?742:800)/Math.max(1,canvas.clientWidth),560/Math.max(1,canvas.clientHeight));
    const w=Math.max(1,Math.round(canvas.clientWidth*resolution)),h=Math.max(1,Math.round(canvas.clientHeight*resolution));
    if(w!==W||h!==H){
      canvas.width=W=w;canvas.height=H=h;
      frame=ctx.createImageData(W,H);
      depth=new Float32Array(W*H);
    }
    frame.data.fill(0);depth.fill(0);
    const q=H*.5/Math.tan(fov/2),cx=W*.5,cy=H*.5;
    const f=unit(direction),r=unit(cross(f,Math.abs(f[2])>.9998?[0,1,0]:[0,0,1])),u=cross(r,f);
    let from=0;
    for(const [group,count] of model.counts.entries()){
      const door=model.doors[group-1],angle=door?doors[group-1]*door.turn:0;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      for(let j=from;j<from+count;j++){
        const i=j*17;
        let x=vertices[i],y=vertices[i+1],z=vertices[i+2];
        if(door){
          const dx=x-door.p[0],dy=y-door.p[1];
          x=door.p[0]+cos*dx-sin*dy;y=door.p[1]+sin*dx+cos*dy;
        }
        const a=x-position[0],b=y-position[1],c=z-position[2];
        projection[j*3]=a*r[0]+b*r[1]+c*r[2];
        projection[j*3+1]=a*u[0]+b*u[1]+c*u[2];
        projection[j*3+2]=a*f[0]+b*f[1]+c*f[2];
      }
      for(let j=from;j<from+count;j+=3){
        const pi=j*3;
        if(projection[pi+2]<near&&projection[pi+5]<near&&projection[pi+8]<near)continue;
        const i=j*17;
        const make=(k)=>{
          const v=[projection[pi+k*3],projection[pi+k*3+1],projection[pi+k*3+2]];
          if(night){
            const g=model.streetLight?.[j+k]||0,e=Math.min(vertices[i+13]*1.20,1.55);
            v.push(rgb(vertices[i+9]*(.093+g+e)),rgb(vertices[i+10]*(.118+g*.79+e)),rgb(vertices[i+11]*(.166+g*.51+e)));
          }
          return v;
        };
        const a=make(0),b=make(1),c=make(2);
        const normal=unit([vertices[i+3]+vertices[i+20]+vertices[i+37],vertices[i+4]+vertices[i+21]+vertices[i+38],vertices[i+5]+vertices[i+22]+vertices[i+39]]);
        const outside=vertices[i+1]<2.42||vertices[i+2]>2.68||vertices[i]<-.12||vertices[i]>6.12;
        const illumination=outside?.56+.51*Math.max(0,dot(normal,[-.45,-.52,.72])):.49+.22*Math.max(0,dot(normal,[.18,-.54,.8]));
        const circuit=circuits?.[j/3]??-1;
        const on=circuit<0||Boolean(roomLights&(1<<circuit));
        const roomLevel=circuit<0?1:on?1.10:circuit===0?.72:.42;
        const emission=vertices[i+13]<0?(on?1.3:.014):Math.min(vertices[i+13],1.3);
        const strength=illumination*roomLevel+emission;
        const R=rgb(vertices[i+9]*strength),G=rgb(vertices[i+10]*strength*.97),B=rgb(vertices[i+11]*strength*.92);
        let clipped=[a,b,c];
        if(a[2]<near||b[2]<near||c[2]<near){
          clipped=[];
          for(const [start,end] of [[c,a],[a,b],[b,c]]){
            if((start[2]<near)!==(end[2]<near)){
              const t=(near-start[2])/(end[2]-start[2]);
              clipped.push(start.map((v,k)=>k===2?near:v+t*(end[k]-v)));
            }
            if(end[2]>=near)clipped.push(end);
          }
        }
        const screen=clipped.map(([x,y,z,...shade])=>[cx+x*q/z,cy-y*q/z,1/z,...shade]);
        for(let k=1;k+1<screen.length;k++)raster(screen[0],screen[k],screen[k+1],R,G,B,night);
      }
      from+=count;
    }
    ctx.putImageData(frame,0,0);
  }
  function raster(a,b,c,r,g,b0,night){
    const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0]))),x1=Math.min(W-1,Math.floor(Math.max(a[0],b[0],c[0])));
    const y0=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1]))),y1=Math.min(H-1,Math.floor(Math.max(a[1],b[1],c[1])));
    if(x0>x1||y0>y1)return;
    const by=b[1]-c[1],bx=c[0]-b[0],cy=c[1]-a[1],cx=a[0]-c[0];
    const denom=by*(a[0]-c[0])+bx*(a[1]-c[1]);
    if(Math.abs(denom)<.001)return;
    const ai=by/denom,bi=cy/denom;
    for(let y=y0;y<=y1;y++){
      let aw=(by*(x0-c[0])+bx*(y-c[1]))/denom,bw=(cy*(x0-c[0])+cx*(y-c[1]))/denom;
      for(let x=x0;x<=x1;x++,aw+=ai,bw+=bi){
        const cw=1-aw-bw;
        if(aw<-.00001||bw<-.00001||cw<-.00001)continue;
        const z=aw*a[2]+bw*b[2]+cw*c[2],i=y*W+x;
        if(z<=depth[i])continue;
        depth[i]=z;
        const p=i*4;
        if(night){
          const A=aw*a[2]/z,B=bw*b[2]/z,C=cw*c[2]/z;
          frame.data[p]=A*a[3]+B*b[3]+C*c[3];
          frame.data[p+1]=A*a[4]+B*b[4]+C*c[4];
          frame.data[p+2]=A*a[5]+B*b[5]+C*c[5];
        }else{frame.data[p]=r;frame.data[p+1]=g;frame.data[p+2]=b0;}
        frame.data[p+3]=255;
      }
    }
  }
  return {render};
}
