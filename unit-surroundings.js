import {buildEstate,estateFootprints} from './estate-model.js';

const stride=17;

export async function addSurroundings(unitId,model,geometry){
  const response=await fetch('./site-data.json');
  if(!response.ok)throw new Error('Siteplan belum dapat dimuat.');
  const data=await response.json();
  const footprints=estateFootprints(data.lots);
  const [left,right]=footprints.get(unitId);
  const [ux,uy]=right.map((v,i)=>v-left[i]);
  const width=Math.hypot(ux,uy),rx=ux/width,ry=uy/width;
  const scale=6/width;
  const [,estate]=buildEstate(data,footprints,unitId);
  const exterior=new Float32Array(estate.length);
  let written=0;
  const localX=(x,y)=>((x-left[0])*rx+(y-left[1])*ry)*scale;
  const localY=(x,y)=>-(x-left[0])*ry+(y-left[1])*rx;
  for(let i=0;i<estate.length;i+=stride*3){
    const j=i+stride,k=j+stride;
    const a=localX(estate[i],estate[i+1]),b=localX(estate[j],estate[j+1]),c=localX(estate[k],estate[k+1]);
    const d=localY(estate[i],estate[i+1]),e=localY(estate[j],estate[j+1]),f=localY(estate[k],estate[k+1]);
    if(Math.max(a,b,c)<-70||Math.min(a,b,c)>76||Math.max(d,e,f)<-70||Math.min(d,e,f)>80)continue;
    exterior.set(estate.subarray(i,i+stride*3),written);
    for(const [offset,x,y] of [[0,a,d],[stride,b,e],[stride*2,c,f]]){
      const src=i+offset,dst=written+offset;
      exterior[dst]=x;exterior[dst+1]=y;
      const [nx,ny,nz]=estate.subarray(src+3,src+6);
      const lx=(nx*rx+ny*ry)/scale,ly=-nx*ry+ny*rx;
      const length=Math.hypot(lx,ly,nz)||1;
      exterior[dst+3]=lx/length;exterior[dst+4]=ly/length;exterior[dst+5]=nz/length;
    }
    written+=stride*3;
  }

  const unitLength=model.unitRanges.reduce((n,[start,end])=>n+(end-start)*stride,0);
  const doors=geometry.subarray(model.counts[0]*stride);
  const composite=new Float32Array(unitLength+written+doors.length);
  let offset=0;
  for(const [start,end] of model.unitRanges){
    const mesh=geometry.subarray(start*stride,end*stride);
    composite.set(mesh,offset);
    offset+=mesh.length;
  }
  composite.set(exterior.subarray(0,written),offset);
  composite.set(doors,offset+written);
  return [{...model,counts:[(offset+written)/stride,...model.counts.slice(1)],far:120},composite];
}
