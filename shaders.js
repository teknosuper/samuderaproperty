import {roomLightingShader} from './room-lighting.js';

export const VERT=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 local;
layout(location=3) in vec3 color;
layout(location=4) in vec2 surface;
layout(location=5) in vec3 grain;
layout(location=6) in float streetLight;
uniform mat4 mvp;
uniform vec2 pivot;
uniform vec2 turn;
vec2 spin(vec2 v){return vec2(v.x*turn.x-v.y*turn.y,v.x*turn.y+v.y*turn.x);}

out float lampGlow;
out vec3 pos;
out vec3 norm;
out vec3 coord;
flat out vec3 col;
flat out vec2 material;
flat out vec3 pattern;
void main(){ pos=vec3(pivot+spin(position.xy-pivot),position.z); norm=vec3(spin(normal.xy),normal.z); coord=local; lampGlow=streetLight; col=color; material=surface; pattern=grain; gl_Position=mvp*vec4(pos,1.0); }
`;
export const FRAG=`#version 300 es
precision highp float;
precision highp int;
#define N 17
in float lampGlow;
in vec3 pos;
in vec3 norm;
in vec3 coord;
flat in vec3 col;
flat in vec2 material;
flat in vec3 pattern;
out vec4 outcol;
uniform vec3 eye;
uniform int sceneNight;
uniform int roomLights;
uniform vec4 light_pos[N];
uniform vec4 light_dir[N];
uniform vec4 light_tint[N];
uniform mat4 light_matrix[N];
uniform highp sampler2DArrayShadow shadows;
uniform int light_count;
${roomLightingShader}
float hash(vec3 p){p=fract(p*.3183099+vec3(.11,.27,.31));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float texture_noise(vec3 x){
 vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float shadow(int i,vec3 n,float d){
 vec4 p=light_matrix[i]*vec4(pos+n*.023,1.0);
 if(p.w<=0.0)return 0.0;
 vec3 q=p.xyz/p.w*.5+.5;
 if(any(lessThan(q,vec3(0)))||any(greaterThan(q,vec3(1))))return 0.0;
 vec2 stepv=vec2(2.4)/vec2(textureSize(shadows,0).xy);
 float strength=i==16?1.0:clamp(.67+d*.24,.75,1.65);
 stepv*=strength;
 float z=q.z-(i==16?.00075:.0014);
 float a=texture(shadows,vec4(q.xy+vec2(-stepv.x,-stepv.y),float(i),z));
 float b=texture(shadows,vec4(q.xy+vec2( stepv.x,-stepv.y),float(i),z));
 float c=texture(shadows,vec4(q.xy+vec2(-stepv.x, stepv.y),float(i),z));
 float d0=texture(shadows,vec4(q.xy+vec2( stepv.x, stepv.y),float(i),z));
 return (a+b+c+d0)*.25;
}
void main(){
 vec3 n=normalize(norm);
 int room=roomLights>=0 && pos.z<2.90 ? roomAt(pos.xy) : -1;
 bool lampOn=room<0 || (roomLights & (1<<room))!=0;
 vec3 v=normalize(eye-pos);
 vec3 base=col;
 if(length(pattern)>0.1){
  vec3 tex=coord*pattern;
  float strength=1.-smoothstep(.20,1.3,length(fwidth(tex)));
  float g=texture_noise(tex);
  base*=1.+strength*(g-.5)*.48;
 }
 float warmth=.32+max(n.z,0.0)*.061+max(-n.z,0.0)*.14;
 warmth*=1.-(1.-abs(n.z))*.16*(1.-smoothstep(0.0,.29,pos.z));
 vec3 direct=vec3(warmth,warmth*.95,warmth*.89);
 float sun=shadow(16,n,2.5);
 direct+=vec3(1.00,.94,.81)*sun*(.26+max(dot(n,normalize(vec3(-.48,-.63,.72))),0.)*.75);
 if(pos.y<.08 || pos.y>10.11 || pos.x<-.10 || pos.x>6.10) direct+=vec3(.11,.13,.16);
 if(room>=0) direct*=lampOn ? 1.02 : (room==0 ? .72 : .43);

 vec3 spec=vec3(0);
 for(int i=0;i<light_count;i++){
  int circuit=int(light_dir[i].w);
  if(roomLights>=0 && circuit>=0 && (room!=circuit || (roomLights & (1<<circuit))==0))continue;
  vec3 ray=light_pos[i].xyz-pos;
  float d2=dot(ray,ray);
  if(d2>13.4)continue;
  vec3 l=ray*inversesqrt(max(d2,.002));
  float lam=max(dot(n,l),0.);
  float beam=dot(-l,light_dir[i].xyz);
  if(lam<.004 || beam<.14)continue;
  float vol=lam*smoothstep(.14,.79,beam)*light_pos[i].w*(1.-smoothstep(8.0,13.4,d2))/(.34+d2);
  if(vol<.002)continue;
  float sh=shadow(i,n,sqrt(d2));
  float inlight=vol*mix(.19,1.,sh);
  direct+=light_tint[i].rgb*inlight;
  vec3 h=normalize(v+l);
  float gloss=pow(max(dot(n,h),0.),mix(66.,5.,material.x));
  spec+=inlight*gloss*light_tint[i].rgb*(1.-material.x)*.13;
 }
 if(sceneNight==1){
  direct=vec3(.093,.118,.166)+vec3(1.,.79,.51)*lampGlow;
  spec=vec3(0.);
 }
 float emission=material.y<0.0 ? (lampOn ? 1.32 : .015) : min(material.y*1.37,1.8);
 vec3 hdr=base*direct+base*emission+spec;
 hdr=hdr/(.79+hdr*.31);
 outcol=vec4(pow(clamp(hdr,0.0,1.0),vec3(.4545)),1.);
}
`;
export const DEPTH_V=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 position;
uniform mat4 mvp;
uniform vec2 pivot;
uniform vec2 turn;
vec2 spin(vec2 v){return vec2(v.x*turn.x-v.y*turn.y,v.x*turn.y+v.y*turn.x);}

void main(){gl_Position=mvp*vec4(pivot+spin(position.xy-pivot),position.z,1.0);}
`;
export const DEPTH_F=`#version 300 es
precision highp float;
precision highp int;
void main(){}
`;
