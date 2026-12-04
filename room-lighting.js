// Indices match the switch positions exported with the house model.
const rectangle=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const zones=[
  [5,rectangle(1.63,8.43,3.055,10.065)],
  [2,[[-.06,4],[2.85,4],[2.85,6.41],[2.3,6.96],[-.06,6.96]]],
  [3,[[3.30,6.96],[6.065,6.96],[6.065,10.065],[2.75,10.065],[2.75,7.51]]],
  [4,rectangle(-.06,6.96,3.05,10.065)],
  [1,rectangle(2.946,2.47,6.065,7.13)],
  [0,rectangle(-.06,-.12,6.065,4.05)]
];
const planes=zones.map(([id,poly])=>[id,poly.map(([x,y],i)=>{
  const [xx,yy]=poly[(i+1)%poly.length];
  return [y-yy,xx-x,x*yy-y*xx];
})]);

export function roomAt(x,y){
  for(const [id,edges] of planes){
    if(edges.every(([a,b,c])=>a*x+b*y+c>=-.00001))return id;
  }
  return -1;
}

export const roomLightingShader=`
int roomAt(vec2 p){
${planes.map(([id,edges])=>`  if(${edges.map(([a,b,c])=>`dot(vec3(p,1.0),vec3(${a.toFixed(6)},${b.toFixed(6)},${c.toFixed(6)}))>=-.00001`).join(' && ')})return ${id};`).join('\n')}
  return -1;
}
`;
