const step=.10, minX=.18, maxX=5.83, minY=-2.1, maxY=9.77;
const width=Math.floor((maxX-minX)/step)+1, height=Math.floor((maxY-minY)/step)+1;
export const stops=[
 {id:'access',name:'Pintu masuk',point:[3.83,1.48],heading:0,pitch:-.03},
 {id:'living',name:'Ruang tamu',point:[4.15,4.05],heading:1.48,pitch:-.055},
 {id:'bed1',name:'Kamar 1',point:[2.30,5.82],heading:-1.99,pitch:-.48},
 {id:'hall',name:'Lorong',point:[3.43,6.48],heading:-.72,pitch:-.07},
 {id:'bed2',name:'Kamar 2',point:[3.78,7.67],heading:1.33,pitch:-.41},
 {id:'kitchen',name:'Dapur',point:[1.51,8.14],heading:-1.75,pitch:-.40},
 {id:'laundry',name:'Area cuci',point:[1.32,8.79],heading:-.99,pitch:-.52},
 {id:'bath',name:'Kamar mandi',point:[1.89,9.51],heading:1.86,pitch:-.20},
 {id:'carport',name:'Carport',point:[1.49,1.43],heading:0,pitch:-.08}
];
export function createNavigation(blockers) {
  const bounds=blockers.map(([,x,y,w,h,a])=>[x,y,w,h,Math.cos(a),Math.sin(a)]);
  function canStand(x,y,r=.17) {
    if (x<minX || x>maxX || y<minY || y>maxY) return false;
    for (const [cx,cy,w,h,c,s] of bounds) {
      if (Math.abs(x-cx)>w+h+r || Math.abs(y-cy)>w+h+r) continue;
      const dx=x-cx,dy=y-cy;
      const u=Math.max(Math.abs(dx*c+dy*s)-w,0),v=Math.max(Math.abs(-dx*s+dy*c)-h,0);
      if (u*u+v*v<r*r) return false;
    }
    return true;
  }
  const xy=(i)=>[minX+i%width*step,minY+Math.floor(i/width)*step];
  const open=new Uint8Array(width*height);
  for(let i=0;i<open.length;i++)open[i]=Number(canStand(...xy(i),.19));
  function nearest(point,range=10) {
    const gx=Math.round((point[0]-minX)/step),gy=Math.round((point[1]-minY)/step);
    let best=-1,cost=Infinity;
    for(let y=Math.max(0,gy-range);y<=Math.min(height-1,gy+range);y++)
      for(let x=Math.max(0,gx-range);x<=Math.min(width-1,gx+range);x++){
        const i=y*width+x,d=(x-gx)**2+(y-gy)**2;
        if(open[i]&&d<cost){best=i;cost=d;}
      }
    return best;
  }
  function clearLine(a,b) {
    const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.06);
    for(let i=1;i<=n;i++){
      const t=i/n;
      if(!canStand(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),.18))return false;
    }
    return true;
  }
  function route(from,to) {
    const start=nearest(from,4),goal=nearest(to,7);
    if(start<0||goal<0)return null;
    const queue=new Int32Array(open.length), came=new Int32Array(open.length).fill(-1);
    let head=0,tail=1;queue[0]=start;came[start]=start;
    while(head<tail&&came[goal]===-1){
      const current=queue[head++],x=current%width,y=Math.floor(current/width);
      for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]]){
        if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
        const next=current+dx+dy*width;
        if(!open[next]||came[next]!==-1)continue;
        if(dx&&dy&&(!open[current+dx]||!open[current+dy*width]))continue;
        came[next]=current;queue[tail++]=next;
      }
    }
    if(came[goal]===-1)return null;
    const path=[];
    for(let pos=goal;pos!==start;pos=came[pos])path.push(xy(pos));
    path.push(xy(start));path.reverse();
    if(canStand(...to,.18)&&clearLine(path[path.length-1],to))path.push(to);
    const result=[];let cursor=from;
    for(let i=0;i<path.length;){
      let j=i+1;
      while(j<path.length&&clearLine(cursor,path[j]))j++;
      const next=path[j-1];
      if(Math.hypot(next[0]-cursor[0],next[1]-cursor[1])>.035)result.push(next);
      cursor=next;i=j;
    }
    return result;
  }
  return {canStand,route,clearLine};
}
