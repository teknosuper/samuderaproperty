import { VERT, FRAG, DEPTH_V, DEPTH_F } from './shaders.js';
import {roomAt} from './room-lighting.js';

export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const normalize = (v) => {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};
const diff = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export function multiply(a, b) {
  const c = new Float32Array(16);
  for (let i=0; i<4; i++) for (let j=0; j<4; j++) {
    c[i*4+j] = a[j]*b[i*4] + a[j+4]*b[i*4+1] + a[j+8]*b[i*4+2] + a[j+12]*b[i*4+3];
  }
  return c;
}
export function look(eye, direction) {
  const f=normalize(direction);
  const r=normalize(cross(f, Math.abs(f[2])>.9998?[0,1,0]:[0,0,1]));
  const u=cross(r,f);
  return new Float32Array([r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-dot(r,eye),-dot(u,eye),dot(f,eye),1]);
}
export function perspective(fov, aspect, near=.04, far=85) {
  const f=1/Math.tan(fov/2), q=(far+near)/(near-far);
  return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,q,-1,0,0,2*far*near/(near-far),0]);
}
export const forward=(yaw,pitch)=>[Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)];
function orthographic(size, near, far) {
  return new Float32Array([1/size,0,0,0,0,1/size,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1]);
}
function createProgram(gl, source, pixel) {
  const program=gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER,source],[gl.FRAGMENT_SHADER,pixel]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}
export async function loadScene() {
  const revision='?v=samudra-residence-1';
  const [scene, data]=await Promise.all([fetch('./scene.json'+revision),fetch('./scene.bin.gz'+revision)]);
  if (!scene.ok||!data.ok) throw new Error('Model belum dapat dimuat.');
  const model=await scene.json();
  const bytes=await data.arrayBuffer();
  const magic=new Uint8Array(bytes,0,2);
  const geometry=magic[0]===31 && magic[1]===139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes;
  if (geometry.byteLength!==model.counts.reduce((sum,c)=>sum+c,0)*68) throw new Error('Ukuran geometri model tidak sesuai.');
  return [model,new Float32Array(geometry)];
}
export function createRenderer(canvas, model, geometry) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,powerPreference:'high-performance'});
  if (!gl) throw new Error('WebGL 2 tidak tersedia.');
  let scale=Math.min(1.35,window.devicePixelRatio||1);
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'';
  if (/swiftshader|llvmpipe|software/i.test(gpu)) scale=Math.min(scale,0.9);
  const colorProgram=createProgram(gl,VERT,FRAG);
  const shadowProgram=createProgram(gl,DEPTH_V,DEPTH_F);
  const loc=(program,key)=>gl.getUniformLocation(program,key);
  const setM=(program,key,m)=>gl.uniformMatrix4fv(loc(program,key),false,m);
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
  for (const [i,n,offset] of [[0,3,0],[1,3,3],[2,3,6],[3,3,9],[4,2,12],[5,3,14]]) {
    gl.vertexAttribPointer(i,n,gl.FLOAT,false,68,offset*4);
    gl.enableVertexAttribArray(i);
  }
  if(model.streetLight){
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,model.streetLight,gl.STATIC_DRAW);
    gl.vertexAttribPointer(6,1,gl.FLOAT,false,4,0);
    gl.enableVertexAttribArray(6);
  }
  gl.enable(gl.DEPTH_TEST);
  const depth=gl.createTexture();
  const size=/swiftshader|llvmpipe|software/i.test(gpu)?640:960;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,depth);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.DEPTH_COMPONENT24,size,size,17);
  for (const [key,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
    [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]]) {
    gl.texParameteri(gl.TEXTURE_2D_ARRAY,key,v);
  }
  const frameBuffer=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,frameBuffer);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  const lights=model.lights.slice(0,16);
  const matrices=new Float32Array(17*16);
  const positions=new Float32Array(17*4), directions=new Float32Array(17*4), tints=new Float32Array(17*4);
  for (const [i,l] of lights.entries()) {
    matrices.set(multiply(perspective(144*Math.PI/180,1,.025,4.5),look(l.pos,l.dir)),i*16);
    positions.set([...l.pos,l.energy*.026],i*4);
    directions.set([...l.dir,model.roomSwitches?roomAt(...l.pos):-1],i*4);
    tints.set([...l.rgb,1],i*4);
  }
  const center=model.sunCenter||[5,5,0];
  const sun=center.map((v,i)=>v+[-15,-24,model.sunSize?56:30][i]);
  matrices.set(multiply(orthographic(model.sunSize||28,1,model.sunSize?150:75),look(sun,diff(center,sun))),16*16);
  gl.viewport(0,0,size,size);
  gl.useProgram(shadowProgram);
  gl.uniform2f(loc(shadowProgram,'pivot'),0,0);
  gl.uniform2f(loc(shadowProgram,'turn'),1,0);
  for (const layer of [...lights.keys(),16]) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,depth,0,layer);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer bayangan tidak tersedia.');
    gl.clear(gl.DEPTH_BUFFER_BIT);
    setM(shadowProgram,'mvp',matrices.subarray(layer*16,layer*16+16));
    gl.drawArrays(gl.TRIANGLES,0,model.counts[0]);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.useProgram(colorProgram);
  gl.uniform1i(loc(colorProgram,'shadows'),0);
  gl.uniform1i(loc(colorProgram,'light_count'),lights.length);
  gl.uniform4fv(loc(colorProgram,'light_pos[0]'),positions);
  gl.uniform4fv(loc(colorProgram,'light_dir[0]'),directions);
  gl.uniform4fv(loc(colorProgram,'light_tint[0]'),tints);
  setM(colorProgram,'light_matrix[0]',matrices);
  const camera=loc(colorProgram,'mvp'), eye=loc(colorProgram,'eye'), nightMode=loc(colorProgram,'sceneNight');
  const roomLightsMode=loc(colorProgram,'roomLights');
  const pivot=loc(colorProgram,'pivot'), turn=loc(colorProgram,'turn');
  gl.clearColor(0,0,0,0);
  function render({position, direction, fov, doors, night=false, roomLights=-1}) {
    const ratio=Math.min(scale,1460/Math.max(1,canvas.clientWidth),1100/Math.max(1,canvas.clientHeight));
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio)), h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if (canvas.width!==w || canvas.height!==h) {
      canvas.width=w;canvas.height=h;
    }
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(camera,false,multiply(perspective(fov,w/h,.04,model.far||85),look(position,direction)));
    gl.uniform3fv(eye,position);
    gl.uniform1i(nightMode,night?1:0);
    gl.uniform1i(roomLightsMode,roomLights);
    gl.uniform2f(pivot,0,0);gl.uniform2f(turn,1,0);
    gl.drawArrays(gl.TRIANGLES,0,model.counts[0]);
    let index=model.counts[0];
    for (const [i,d] of model.doors.entries()) {
      const angle=doors[i]*d.turn;
      gl.uniform2f(pivot,...d.p);
      gl.uniform2f(turn,Math.cos(angle),Math.sin(angle));
      gl.drawArrays(gl.TRIANGLES,index,model.counts[i+1]);
      index+=model.counts[i+1];
    }
  }
  return {render,gl};
}
