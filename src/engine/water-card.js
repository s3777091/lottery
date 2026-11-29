// Water-goat edition: static layers composited each frame through a WebGL liquid surface
// (refraction, caustics, specular crests, lens droplets). Falls back to plain 2D without WebGL.
export const WATER_W = 1320, WATER_H = 720;
let ornament, layers, renderer;
export function loadWaterCardAssets(){return new Promise(resolve=>{if(ornament)return resolve();const image=new Image();image.onload=()=>{ornament=image;resolve();};image.onerror=()=>resolve();image.src='/brand/tidal-goat-abstract-v2.webp';});}
function rim(x,inset=0){
 const pts=[[30,120],[85,64],[254,44],[370,48],[490,24],[610,24],[730,48],[930,38],[1010,62],[1074,118],[1052,390],[1000,453],[820,477],[280,477],[99,453],[46,390]];
 x.beginPath();pts.forEach(([a,b],i)=>{const px=550+(a-550)*(1-inset/550),py=260+(b-260)*(1-inset/260);i?x.lineTo(px,py):x.moveTo(px,py);});x.closePath();
}
function linear(x,colors,ax=0,ay=0,bx=1100,by=520){const g=x.createLinearGradient(ax,ay,bx,by);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;}
function layer(scale,origin=true){const c=document.createElement('canvas');c.width=Math.round(WATER_W*scale);c.height=Math.round(WATER_H*scale);const x=c.getContext('2d');x.scale(scale,scale);if(origin)x.translate(110,130);return [c,x];}
function pond(x){
 rim(x);x.fillStyle=linear(x,['#effdff','#518aab','#eaffff','#236284','#b9ebff']);x.fill();
 rim(x,8);x.fillStyle='#031523';x.fill();rim(x,16);x.strokeStyle='#b5f7ff';x.lineWidth=2;x.stroke();
 rim(x,22);x.fillStyle=linear(x,['#075b78','#052d53','#031627','#06485e']);x.fill();x.save();x.clip();
 // Faint seigaiha engraving on the pond floor gives the refraction real structure to bend.
 for(let row=0;row<24;row++)for(let col=-1;col<14;col++){
   const cx=col*84+(row%2?42:0),cy=row*24-10;
   x.beginPath();x.arc(cx,cy,42,0,Math.PI*2);x.fillStyle=row%3?'#05304b':'#062f49';x.fill();
   for(const r of [40,30,20,10]){x.beginPath();x.arc(cx,cy,r,Math.PI,Math.PI*2);x.strokeStyle=r===40?'#8eeeff2e':'#8eeeff16';x.lineWidth=r===40?1.6:1;x.stroke();}
 }
 const glow=x.createRadialGradient(280,70,5,280,70,660);glow.addColorStop(0,'#52e6f945');glow.addColorStop(1,'#52e6f900');x.fillStyle=glow;x.fillRect(0,0,1100,520);
 const calm=x.createRadialGradient(550,262,40,550,262,430);calm.addColorStop(0,'#02121ff2');calm.addColorStop(.55,'#03192bb0');calm.addColorStop(1,'#03192b00');x.fillStyle=calm;x.fillRect(0,0,1100,520);
 for(let i=0;i<5;i++){
   const g=x.createRadialGradient(170+i*195,85+i%2*300,0,170+i*195,85+i%2*300,180);g.addColorStop(0,i%2?'#ecbd6b1c':'#c7f9ff26');g.addColorStop(1,'#c7f9ff00');x.fillStyle=g;x.fillRect(0,0,1100,520);
 }
 x.restore();
}
function lettering(x,o){
 x.shadowColor='#000d17';x.shadowBlur=10;
 function text(value,cy,size,color,maxWidth=640){if(!value)return;x.textAlign='center';x.textBaseline='middle';do{x.font='700 '+size+'px "Be Vietnam Pro", sans-serif';if(x.measureText(String(value)).width<=maxWidth)break;size--;}while(size>1);x.fillStyle=color;x.fillText(String(value),550,cy);}
 text(o.name,218,69,'#efffff');text(o.vietnameseName,287,32,'#8fe9f2');
 const value=String(o.description||'').trim();let size=24,lines=[];
 if(value){do{lines=[];let line='';x.font='700 '+size+'px "Be Vietnam Pro", sans-serif';for(const word of value.split(/\s+/)){const next=line?line+' '+word:word;if(line&&x.measureText(next).width>600){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);if(lines.length<=2&&lines.every(v=>x.measureText(v).width<=600))break;size--;}while(size>1);lines.forEach((v,i)=>text(v,346+(i-(lines.length-1)/2)*29,size,'#dbf8ff',600));}
 text(o.info,411,28,'#c8edfa');
}
/** @returns {{canvas: HTMLCanvasElement, w: number, h: number, layers: object}} */
export function waterWinnerCard(o,scale=1){
 const [bg,bx]=layer(scale);pond(bx);
 // live: the show's reveal raises the names out of the water, so they get a layer of their own
 const [text,tx]=layer(scale);lettering(tx,o.live?{...o,name:'',vietnameseName:''}:o);
 let name=null;if(o.live){const [nc,nx]=layer(scale);lettering(nx,{name:o.name,vietnameseName:o.vietnameseName});name=nc;}
 // Red: water surface extent. Green: softened copy that raises a meniscus against the rail.
 const [mask,mx]=layer(scale);mx.fillStyle='#000';mx.fillRect(-110,-130,WATER_W,WATER_H);rim(mx,22);mx.fillStyle='#f00';mx.fill();
 mx.globalCompositeOperation='lighter';mx.filter='blur(16px)';rim(mx,30);mx.fillStyle='#0f0';mx.fill();mx.filter='none';
 const [orn,ox]=layer(scale,false);if(ornament)ox.drawImage(ornament,8,8,1304,688);
 const [canvas,x]=layer(scale,false);x.drawImage(bg,0,0,WATER_W,WATER_H);x.drawImage(text,0,0,WATER_W,WATER_H);
 layers={bg,text,mask,orn,scale,name};
 return {canvas,w:WATER_W,h:WATER_H,layers};
}
// Small articulated koi, drawn into their own layer and refracted beneath the surface.
function koi(ctx,cx,cy,angle,size,time,variant){
 ctx.save();ctx.translate(cx,cy);ctx.rotate(angle);ctx.scale(size,size);
 const beat=Math.sin(time*6+variant*2)*.35;
 ctx.fillStyle='#fff8df99';ctx.beginPath();ctx.ellipse(-3,-8,12,5,-.6+beat*.3,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.ellipse(-3,8,12,5,.6-beat*.3,0,Math.PI*2);ctx.fill();
 ctx.save();ctx.translate(-24,0);ctx.rotate(beat);ctx.beginPath();ctx.moveTo(5,0);ctx.bezierCurveTo(-7,-4,-15,-15,-22,-13);ctx.quadraticCurveTo(-15,0,-22,13);ctx.bezierCurveTo(-12,15,-6,3,5,0);ctx.fillStyle=variant%2?'#ff9149cc':'#e8faffcc';ctx.fill();ctx.restore();
 const body=linear(ctx,['#c0d9de','#fff9e5','#c6dbe5'],0,-10,0,10);
 ctx.beginPath();ctx.moveTo(25,0);ctx.bezierCurveTo(23,-11,-2,-14,-26,0);ctx.bezierCurveTo(-2,14,23,11,25,0);ctx.fillStyle=body;ctx.fill();
 ctx.save();ctx.clip();ctx.fillStyle=variant%2?'#f6a424':'#f54d2b';
 for(const [px,py,rx,ry] of [[13,-3,9,7],[-6,4,8,6],[-17,-4,5,4]]){ctx.beginPath();ctx.ellipse(px,py,rx,ry,.4,0,Math.PI*2);ctx.fill();}
 if(variant%3===0){ctx.fillStyle='#18334b';ctx.beginPath();ctx.ellipse(0,-4,5,4,-.3,0,Math.PI*2);ctx.fill();}ctx.restore();
 ctx.fillStyle='#142634';ctx.beginPath();ctx.arc(19,-4,1.3,0,Math.PI*2);ctx.fill();
 ctx.beginPath();ctx.moveTo(-14,0);ctx.quadraticCurveTo(1,-3,17,0);ctx.strokeStyle='#fffdf477';ctx.lineWidth=1;ctx.stroke();ctx.restore();
}
function school(x,time){
 x.setTransform(.5,0,0,.5,0,0);x.clearRect(0,0,WATER_W,WATER_H);x.translate(110,130);
 for(const i of [0,2,5]){
   const t=time*(.19+i%3*.025)+i*1.13,rx=i%2?392:360,ry=i%2?158:182;
   x.globalAlpha=.75+(i%3)*.1;koi(x,550+Math.cos(t)*rx,260+Math.sin(t)*ry,Math.atan2(Math.cos(t)*ry,-Math.sin(t)*rx),.72+(i%3)*.16,time,i);
 }
 x.globalAlpha=1;
}
// Lens droplets: splash arcs off the plume and horn, bubbles rising along the sides, resting dew.
function droplets(time){
 const out=new Float32Array(DROPS*4);let n=0;const put=(px,py,r,a)=>{out.set([px,py,r,a],n*4);n++;};
 for(let i=0;i<10;i++){
   const f=(time*(.15+i%3*.025)+i*.137)%1,right=i%3!==0,s=Math.sin(f*Math.PI);
   put((right?1140+(i*29)%110:120+(i*23)%90)+s*(right?24:-18),560-f*440+f*f*190,2.6+(i%3)*1.7,s);
 }
 for(let i=0;i<5;i++){
   const f=(time*(.045+i%2*.02)+i*.23)%1;
   put((i%2?1060+(i*37)%90:170+(i*41)%90)+Math.sin(time*1.3+i*2)*5,590-f*400,3.5+(i%3)*1.8,Math.min(1,f*6,(1-f)*5)*.85);
 }
 [[1222,196,15],[1270,474,10],[112,604,12]].forEach(([px,py,r],i)=>put(px+Math.sin(time*.5+i)*2,py+Math.sin(time*.8+i*2)*4,r,1));
 return out;
}
const DROPS=18;
const VERT='attribute vec2 a;varying vec2 vUv;void main(){vUv=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
const FRAG=`precision highp float;
varying vec2 vUv;
uniform sampler2D uBg,uText,uKoi,uOrn,uMask,uName;
uniform float uTime,uFlow,uFreeze,uCrack,uShatter,uRise,uGlint,uGlow,uLive,uDeptY,uDeptS,uDeptFlash;
// where the department sits, and so where it strikes the ice
const vec2 HIT=vec2(660.,541.);
uniform vec4 uDrops[${DROPS}];
const vec2 SIZE=vec2(${WATER_W}.,${WATER_H}.);
const vec3 V=vec3(0.,0.,1.);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<3;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
vec4 tex(sampler2D s,vec2 p){return texture2D(s,p/SIZE);}
// Height in card pixels: domain-warped swell plus a meniscus climbing the rail.
float height(vec2 p){
 vec2 q=p/210.;float t=uFlow;
 vec2 w=vec2(fbm(q+vec2(0.,t*.13)),fbm(q+vec2(5.2,1.3)-vec2(t*.11,0.)));
 return fbm(q*1.3+w*1.9+vec2(t*.05,-t*.08))*46.+(1.-tex(uMask,p).g)*30.;
}
vec2 cell(vec2 p){float n=hash(p);return vec2(n,hash(p+n+17.));}
float voronoi(vec2 p,float t){vec2 i=floor(p),f=fract(p);float d1=8.,d2=8.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=.5+.42*sin(t+6.2831*cell(i+g));float d=length(g+o-f);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
 return d2-d1;}
// Ice shards: the edge distance, a random number, and the centre of the shard p falls in (in cell units).
vec4 iceVor(vec2 x){vec2 i=floor(x),f=fract(x);float d1=8.,d2=8.;vec2 id=vec2(0.),c=vec2(0.);
 for(int y=-1;y<=1;y++)for(int k=-1;k<=1;k++){vec2 g=vec2(float(k),float(y));vec2 o=.15+.7*cell(i+g);float d=length(g+o-f);if(d<d1){d2=d1;d1=d;id=i+g;c=i+g+o;}else if(d<d2)d2=d;}
 return vec4(d2-d1,hash(id+3.7),c);}
void main(){
 vec2 p=vUv*SIZE;
 float inside=tex(uMask,p).r;
 float zone=1.-smoothstep(.78,1.08,length((p-vec2(660.,392.))/vec2(385.,182.)));
 float h=height(p),e=2.;
 vec3 N=normalize(vec3(-(height(p+vec2(e,0.))-h)/e,-(height(p+vec2(0.,e))-h)/e,1.));
 vec2 off=N.xy*48.*mix(1.,.25,zone)*inside;
 // Chromatic refraction of the pond floor.
 vec4 col=tex(uBg,p+off*1.1);col.r=tex(uBg,p+off).r;col.b=tex(uBg,p+off*1.2).b;
 float slope=length(N.xy);
 // Volume shading: faces turned toward the key light brighten, the rest sink darker.
 vec3 L1=normalize(vec3(-.28,-.38,1.)),L2=normalize(vec3(.45,.3,1.));
 col.rgb*=1.+inside*clamp((dot(N,L1)-L1.z)*2.2,-.4,.4);
 vec2 cq=p/88.+N.xy*1.4;
 float c=pow(1.-smoothstep(0.,.16,voronoi(cq,uFlow*.8)),3.)+.6*pow(1.-smoothstep(0.,.14,voronoi(cq*1.7+3.1,-uFlow*.6)),3.);
 col.rgb+=c*vec3(.5,.92,1.)*.2*inside*(1.-.75*zone)*col.a;
 vec4 k=tex(uKoi,p+off*1.6);
 float shadow=tex(uKoi,p+off*1.3+vec2(-9.,15.)).a;
 col.rgb*=1.-.45*shadow*inside;
 k*=inside;k.rgb=mix(k.rgb,k.a*vec3(.15,.42,.52),.3);
 col=k+(1.-k.a)*col;
 // a live card's department is drawn later, over the ice
 if(uLive<.5){vec4 t=tex(uText,p+N.xy*3.*inside);col=t+(1.-t.a)*col;}
 // the names rise out of the deep: lower, bent by the water and tinted by it, until they reach the surface
 float rk=uRise;
 vec4 nm=tex(uName,p+vec2(0.,(1.-rk)*170.)+N.xy*(3.+26.*(1.-rk))*inside);
 nm.rgb=mix(nm.rgb,nm.a*vec3(.12,.4,.55),(1.-rk)*.75);
 nm*=smoothstep(0.,.45,rk);
 col=nm+(1.-nm.a)*col;
 // Surface: hard key glints, a warm gold rim light, and white crests on the steepest faces.
 float s1=max(dot(N,normalize(L1+V)),0.),s2=max(dot(N,normalize(L2+V)),0.);
 vec3 light=vec3(1.)*(pow(s1,520.)*1.6+pow(s1,70.)*.14)+vec3(1.,.82,.5)*pow(s2,260.)*.6+vec3(.78,.96,1.)*smoothstep(.26,.55,slope)*.28;
 col.rgb+=light*inside*mix(1.,.4,zone)*col.a;
 // Ice: frost creeps in from the rim, cracks spread from the centre, then the shards fall away one by one.
 if(uFreeze>0.){
  float ell=length((p-vec2(660.,392.))/vec2(470.,215.)),fr=fbm(p/55.);
  float cover=smoothstep(-.05,.03,uFreeze*1.4-((1.-ell)+fr*.4))*inside;
  vec4 iv=iceVor(p/105.);
  float order=length((iv.zw*105.-HIT)*vec2(1.,1.4))/720.*.65+iv.y*.35;
  cover*=1.-smoothstep(order,order+.1,uShatter);
  if(cover>0.){
   float frost=fbm(p/16.+7.)*.6+fbm(p/5.)*.4;
   vec3 ice=mix(col.rgb,vec3(.72,.9,1.),.5+.25*frost)+vec3(.9,.97,1.)*pow(frost,4.)*.6;
   ice+=vec3(.8,.95,1.)*smoothstep(.55,.9,fbm(p/9.+fr*3.))*.25*smoothstep(.5,1.,ell);
   vec2 sp=floor(p/3.);
   ice+=pow(hash(sp),40.)*(.5+.5*sin(uTime*6.+hash(sp+1.)*30.))*1.5;
   ice+=vec3(.9,.97,1.)*exp(-pow((p.x+p.y*.5-uGlint)/60.,2.))*.45;
   float reach=uCrack*900.*(.75+.5*fr);
   float vis=smoothstep(reach,reach-60.,length((p-HIT)*vec2(1.,1.5)));
   // a shard about to go loosens first: the cracks round it open wider
   float loosen=smoothstep(order-.22,order,uShatter);
   float line=(1.-smoothstep(0.,.05+.07*loosen,iv.x))*max(vis,loosen);
   float fine=(1.-smoothstep(0.,.04,iceVor(p/38.+3.3).x))*vis*smoothstep(.3,1.,fr+.3)*.55;
   ice=mix(ice,vec3(.02,.1,.16),line*.5);
   ice+=vec3(.75,.95,1.)*(line*.9+fine*.5)*(1.+.4*sin(uTime*9.)+uGlow*1.6);
   // light welling up from below through the cracks, brightest at the centre where the name waits
   float halo=(1.-smoothstep(0.,.2,iv.x))*vis*uGlow*(1.-smoothstep(.2,1.1,length((p-vec2(660.,380.))/vec2(420.,190.))));
   ice+=vec3(.55,.9,1.)*halo*.9;
   ice+=vec3(.6,.9,1.)*smoothstep(order-.12,order,uShatter)*.5;
   col.rgb=mix(col.rgb,ice*col.a,cover*.88);
  }
 }
 // Ornament: liquid parts shimmer and pick up a slowly orbiting light from their own relief.
 float v=(p.y-8.)/688.,u=(p.x-8.)/1304.;
 vec2 op=p+vec2(uTime>0.?sin(uTime*1.7-v*7.)*3.5*sin(clamp(v,0.,1.)*3.1416)*smoothstep(.69,.74,u):0.,0.);
 // the department, riding over the ice: lifted, slammed down, squashed by the blow and lit by it
 if(uLive>.5){
  vec4 t=tex(uText,HIT+(p-HIT-vec2(0.,uDeptY))/uDeptS);
  t.rgb+=t.a*vec3(.7,.95,1.)*uDeptFlash;
  col=t+(1.-t.a)*col;
 }
 vec4 o0=tex(uOrn,op);
 op+=N.xy*3.*smoothstep(.02,.2,o0.b-o0.r);
 vec4 o=tex(uOrn,op);
 vec3 W=vec3(.3,.5,.2);
 vec2 g=vec2(dot(tex(uOrn,op+vec2(1.5,0.)).rgb-tex(uOrn,op-vec2(1.5,0.)).rgb,W),dot(tex(uOrn,op+vec2(0.,1.5)).rgb-tex(uOrn,op-vec2(0.,1.5)).rgb,W));
 vec3 On=normalize(vec3(-g*3.2,1.));
 vec3 Lm=normalize(vec3(cos(uTime*.45)*.55,-.3+sin(uTime*.37)*.4,1.));
 float lum=dot(o.rgb,W);
 float band=exp(-pow((p.x+p.y*.6-mod(uTime*360.,2800.)+300.)/70.,2.));
 o.rgb+=(pow(max(dot(On,normalize(Lm+V)),0.),80.)*.9+band*.4*smoothstep(.35,.8,lum))*o.a*vec3(.92,.98,1.);
 col=o+(1.-o.a)*col;
 for(int i=0;i<${DROPS};i++){
  vec4 d=uDrops[i];
  vec2 dv=(p-d.xy)/d.z;float r=length(dv);
  if(d.w<=0.||r>1.)continue;
  vec3 dn=vec3(dv,sqrt(1.-r*r));
  vec2 sp=d.xy-dv*d.z*.85;
  vec4 b=tex(uBg,sp),ob=tex(uOrn,sp);b=ob+(1.-ob.a)*b;
  float edge=smoothstep(.62,1.,r),glint=pow(max(dot(dn,normalize(L1+V)),0.),90.),under=pow(max(dot(dn,normalize(vec3(.3,.45,1.))),0.),12.)*smoothstep(.4,.9,r);
  vec4 drop=vec4(b.rgb*.85*(1.-.35*edge)+vec3(.6,.9,1.)*edge*.45+vec3(.55,.85,1.)*under*.35+glint*1.4,0.);
  drop.a=clamp(b.a*.85+.2+edge*.5+glint,0.,1.);
  col=mix(col,drop,d.w*(1.-smoothstep(.9,1.,r)));
 }
 col.rgb=min(col.rgb,vec3(col.a));
 gl_FragColor=col;
}`;
function createRenderer(){
 const canvas=document.createElement('canvas');
 const g=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true});
 if(!g)return null;
 const shader=(type,src)=>{const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(s));return s;};
 const prog=g.createProgram();g.attachShader(prog,shader(g.VERTEX_SHADER,VERT));g.attachShader(prog,shader(g.FRAGMENT_SHADER,FRAG));g.linkProgram(prog);
 if(!g.getProgramParameter(prog,g.LINK_STATUS))throw new Error(g.getProgramInfoLog(prog));
 g.useProgram(prog);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),g.STATIC_DRAW);
 const a=g.getAttribLocation(prog,'a');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,2,g.FLOAT,false,0,0);
 g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
 const units={};['uBg','uText','uKoi','uOrn','uMask','uName'].forEach((name,i)=>{
   const t=g.createTexture();g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t);
   for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
   g.uniform1i(g.getUniformLocation(prog,name),i);units[name]=i;
 });
 const koiCanvas=document.createElement('canvas');koiCanvas.width=WATER_W/2;koiCanvas.height=WATER_H/2;
 const r={canvas,g,units,koi:koiCanvas.getContext('2d'),uTime:g.getUniformLocation(prog,'uTime'),uDrops:g.getUniformLocation(prog,'uDrops'),layers:null};
 for(const u of ['uFlow','uFreeze','uCrack','uShatter','uRise','uGlint','uGlow','uLive','uDeptY','uDeptS','uDeptFlash'])r[u]=g.getUniformLocation(prog,u);
 canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();renderer=undefined;});
 return r;
}
function upload(r,name,source){const g=r.g;g.activeTexture(g.TEXTURE0+r.units[name]);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,source);}
function flatOrnament(ctx,time,width,height){
 if(!ornament)return;ctx.save();ctx.scale(width/WATER_W,height/WATER_H);
 const sw=ornament.naturalWidth,sh=ornament.naturalHeight,split=Math.floor(sw*.71),dx=8,dy=8,dw=1304,dh=688;
 ctx.drawImage(ornament,0,0,split,sh,dx,dy,dw*split/sw,dh);
 for(let i=0;i<40;i++){
   const sy=sh*i/40,eh=Math.min(sh-sy,sh/40+1),f=i/40;
   const sway=time===0?0:Math.sin(time*1.7-f*7)*3.5*Math.sin(f*Math.PI);
   ctx.drawImage(ornament,split,sy,sw-split,eh,dx+dw*split/sw+sway,dy+dh*f,dw*(sw-split)/sw,dh*eh/sh);
 }ctx.restore();
}
/* ---------- the reveal: the pond freezes over under the department; the department slams down on the ice, again
   and again, cracking it wider each time, until the last blow breaks it and the name rises up out of the water ---------- */
// Seconds after the card arrives. freeze→frozen: frost creeps in from the rim and the water stops; hits: the
// department's blows, each harder; hold: it rises high for the last blow (light now glows up through the cracks);
// shatter: the last blow, and the ice gives way shard by shard; rise: the name starts up from below; name: it is at
// the surface; calm: the water flows freely again.
export const WATER_REVEAL={freeze:1.3,frozen:2.7,hits:[2.9,3.6,4.3,4.8],hold:5.0,shatter:5.5,rise:7.0,name:8.0,calm:8.6};
// Each blow: [when, how high the department lifts before it (px), how long it takes to lift, how hard, crack after it].
const HITS=[[2.9,14,.3,.35,.15],[3.6,22,.3,.55,.3],[4.3,28,.25,.7,.5],[4.8,34,.25,.85,.72],[5.5,60,.5,1.2,1]];
// the ice comes away slowly, a piece at a time, over this many seconds
const SHATTER_FOR=3.0;
const WR=WATER_REVEAL,clamp01=v=>v<0?0:v>1?1:v,easeOut=k=>1-(1-clamp01(k))**3,smooth=k=>{k=clamp01(k);return k*k*(3-2*k);};
const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
// How fast the water moves: it slows to a stop as it freezes and starts again once the ice is gone.
const flowSpeed=age=>age===undefined?1:age<WR.shatter?1-smooth((age-WR.freeze)/(WR.frozen-WR.freeze)):smooth((age-WR.shatter)/(WR.calm-WR.shatter));
// The department's pose: it lifts before each blow, slams down, is squashed by the impact and flashes with it.
function deptPose(age){
 let y=0,s=1,flash=0;
 for(const [t,lift,wind,hard] of HITS){
  if(age>=t-wind&&age<t){const k=easeInOutQ((age-t+wind)/wind);y=-lift*k;s=1+.002*lift*k;if(t===WR.shatter)y+=Math.sin(age*45)*1.6*k;}
  else if(age>=t&&age<t+.06){const k=(age-t)/.06;y=-lift*(1-k*k);s=1+.002*lift*(1-k);}
  if(age>=t){const a=age-t;flash=Math.max(flash,Math.exp(-a*7)*hard);if(a>=.06)s*=1-.07*hard*Math.exp(-(a-.06)*12);}
 }
 return {y,s,flash};
}
function reveal(age,live){
 if(age===undefined)return {freeze:0,crack:0,shatter:0,rise:1,glint:-9999,glow:0,live,dept:{y:0,s:1,flash:0}};
 // each blow cracks the ice further; between the last two the cracks keep creeping
 let crack=0,prev=0;for(const h of HITS){crack+=(h[4]-prev)*easeOut((age-h[0])/.12);prev=h[4];}
 crack+=.08*smooth((age-WR.hits[3])/(WR.shatter-WR.hits[3]))*(1-smooth((age-WR.shatter)/.1));
 // light from below, swelling through the cracks until the ice breaks
 const glow=smooth((age-WR.hits[1])/(WR.shatter-WR.hits[1]))*(1-smooth((age-WR.shatter)/.7));
 return {freeze:smooth((age-WR.freeze)/(WR.frozen-WR.freeze)),crack,shatter:Math.min(1.2,Math.max(0,(age-WR.shatter)/SHATTER_FOR*1.2)),rise:easeOut((age-WR.rise)/(WR.name-WR.rise)),glint:(age-WR.frozen+.1)/.8*1800-300,glow,live,dept:deptPose(age)};
}
// The camera: it creeps in on the department as the ice takes the pond, jolts with every blow, holds still while the
// department rises for the last one, then is punched back when the ice gives way and drifts out again.
export function waterCamera(age){
 let z=1+.1*easeInOutQ((age-WR.freeze)/(WR.shatter-WR.freeze));
 if(age>=WR.shatter){const hit=clamp01((age-WR.shatter)/.12),out=easeInOutQ((age-WR.shatter-.12)/1.4);z=1+.1*(1-hit)-.03*hit*(1-out);}
 let shake=0;for(const [t,,,hard] of HITS)if(age>=t)shake=Math.max(shake,Math.exp(-(age-t)*(t===WR.shatter?4:9))*hard*.8);
 return {z,fx:.5,fy:.64,shake};
}
function easeInOutQ(k){k=clamp01(k);return k<.5?4*k*k*k:1-(-2*k+2)**3/2;}
// Shards of ice tumbling off the card as the pond breaks up, in the same order as the shader clears them.
function shards(ctx,age){
 if(age===undefined||age<WR.shatter||age>WR.shatter+SHATTER_FOR+2.2)return;
 ctx.save();
 for(let i=0;i<46;i++){
  const a=hash(i*3.7)*Math.PI*2,d=Math.sqrt(hash(i*5.1)),x0=660+Math.cos(a)*d*430,y0=380+Math.sin(a)*d*190;
  const order=Math.hypot(x0-660,(y0-541)*1.4)/720*.65+hash(i*9.3)*.35,t0=WR.shatter+order*SHATTER_FOR/1.2,t=age-t0,life=2.0;
  if(t<0||t>life)continue;
  // each piece hangs a moment, tips, then sinks away slowly
  const fall=Math.max(0,t-.2),q=t/life,x=x0+(x0-660)*.08*fall+Math.sin(i)*12*fall,y=y0+10*fall+150*fall*fall,r=10+hash(i*2.9)*22;
  ctx.save();ctx.globalAlpha=Math.min(1,t*5)*(1-q)*.9;ctx.translate(x,y);ctx.rotate(hash(i)*6+(hash(i*4.4)-.5)*(.3*Math.min(1,t*5)+fall*3));
  ctx.beginPath();ctx.moveTo(-r,-r*.3);ctx.lineTo(r*.2,-r*.8);ctx.lineTo(r,r*.1);ctx.lineTo(-r*.1,r*.7);ctx.closePath();
  const g=ctx.createLinearGradient(-r,-r,r,r);g.addColorStop(0,'rgba(240,252,255,.95)');g.addColorStop(.5,'rgba(150,215,240,.75)');g.addColorStop(1,'rgba(90,170,215,.6)');
  ctx.fillStyle=g;ctx.fill();ctx.strokeStyle='rgba(255,255,255,.9)';ctx.lineWidth=1.2;ctx.stroke();
  ctx.restore();
 }
 ctx.restore();
}
let flow={time:null,value:0},emptyName;
// Draws the whole animated water card (surface, koi, ornament, droplets) over the static base.
// age: seconds since the card arrived, for the show's reveal; card: the card whose layers to show.
export function waterForeground(ctx,time,width,height,age,card){
 if(renderer===undefined){try{renderer=createRenderer();}catch(error){console.warn('Water card shader unavailable',error);renderer=null;}}
 const L=card?.layers||layers;
 if(!renderer||!L)return flatOrnament(ctx,time,width,height);
 const r=renderer,g=r.g,m=ctx.getTransform();
 // the water's own clock, which the frost slows to a stop
 if(age===undefined||flow.time===null||time<flow.time||time-flow.time>.5)flow.value=age===undefined?time:flow.value||time;
 else flow.value+=(time-flow.time)*flowSpeed(age);
 flow.time=time;
 // Render at roughly the on-screen resolution, stepped so the intro zoom rarely reallocates.
 const scale=Math.min(L.scale,Math.max(.4,Math.ceil(Math.hypot(m.a,m.b)*width/WATER_W*5)/5));
 const cw=Math.round(WATER_W*scale),ch=Math.round(WATER_H*scale);
 if(r.canvas.width!==cw||r.canvas.height!==ch){r.canvas.width=cw;r.canvas.height=ch;}
 g.viewport(0,0,cw,ch);
 if(r.layers!==L){
   for(const name of ['bg','text','orn','mask'])upload(r,'u'+name[0].toUpperCase()+name.slice(1),L[name]);
   if(!emptyName){emptyName=document.createElement('canvas');emptyName.width=emptyName.height=1;}
   upload(r,'uName',L.name||emptyName);r.layers=L;
 }
 school(r.koi,flow.value);upload(r,'uKoi',r.koi.canvas);
 const v=reveal(age,L.name?1:0);
 g.uniform1f(r.uTime,time);g.uniform1f(r.uFlow,flow.value);g.uniform4fv(r.uDrops,droplets(time));
 g.uniform1f(r.uFreeze,v.freeze);g.uniform1f(r.uCrack,v.crack);g.uniform1f(r.uShatter,v.shatter);g.uniform1f(r.uRise,v.rise);g.uniform1f(r.uGlint,v.glint);g.uniform1f(r.uGlow,v.glow);
 g.uniform1f(r.uLive,v.live);g.uniform1f(r.uDeptY,v.dept.y);g.uniform1f(r.uDeptS,v.dept.s);g.uniform1f(r.uDeptFlash,v.dept.flash);
 g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLE_STRIP,0,4);
 ctx.drawImage(r.canvas,0,0,width,height);
 ctx.save();ctx.scale(width/WATER_W,height/WATER_H);shards(ctx,age);ctx.restore();
}


// Reuse the goat surface's noise and moving Voronoi caustics on a spherical water volume.
let orbRenderer;
// Noise, fbm and moving Voronoi shared with the orb and the frost hound card.
export const LIQUID_VERT=VERT,LIQUID_GLSL=FRAG.slice(FRAG.indexOf('float hash('),FRAG.indexOf('vec4 tex('))+FRAG.slice(FRAG.indexOf('vec2 cell('),FRAG.indexOf('void main()'));
const ORB_FRAG='precision highp float;varying vec2 vUv;uniform float uTime;'+LIQUID_GLSL+`float ripple(vec2 p){return fbm(p*3.4+vec2(uTime*.12,-uTime*.17))*.11+sin(p.x*19.+p.y*12.-uTime*2.)*.009;}
 void main(){
 vec2 p=(vUv-.5)*2.25;float rr=dot(p,p);if(rr>.99){gl_FragColor=vec4(0.);return;}
 float z=sqrt(1.-rr),h=ripple(p);vec2 grad=vec2(ripple(p+vec2(.009,0.))-h,ripple(p+vec2(0.,.009))-h)/.009;
 vec3 N=normalize(vec3(p+grad*.32,z)),V=vec3(0.,0.,1.),L=normalize(vec3(-.35,-.5,1.));
 vec2 refr=p+N.xy*.3;float wave=fbm(refr*5.+vec2(uTime*.1,-uTime*.15));
 // Sapphire body with a pale turquoise core; deep tones stay at the outer edge.
 vec3 col=mix(vec3(.045,.24,.66),vec3(.16,.64,.88),smoothstep(.15,.8,wave));
 float core=pow(z,2.)*.52;col=mix(col,vec3(.49,.91,.9),core);
 col*=1.-smoothstep(.7,.98,sqrt(rr))*.22;
 float c=pow(1.-smoothstep(0.,.16,voronoi(refr*5.+N.xy*.7,uTime*.8)),3.);
 c+=.6*pow(1.-smoothstep(0.,.14,voronoi(refr*8.5+3.1,-uTime*.6)),3.);
 col+=vec3(.42,.85,1.)*c*.22;
 float spec=pow(max(dot(N,normalize(L+V)),0.),190.);
 float crest=pow(max(dot(N,normalize(vec3(.45,.3,1.)+V)),0.),180.);
 float fres=pow(1.-z,2.4);
 col+=vec3(.96,.99,1.)*spec*1.1+vec3(.82,.94,1.)*crest*.65+vec3(.15,.42,.84)*fres*.32;
 float rim=smoothstep(.86,.985,sqrt(rr));col=mix(col,vec3(.86,.94,.99),rim*.9);
 float alpha=(1.-smoothstep(.965,.995,rr))*.97;gl_FragColor=vec4(col*alpha,alpha);
 }`;
function waterOrbRenderer(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
 const g=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true});if(!g)return null;
 const shader=(type,source)=>{const sh=g.createShader(type);g.shaderSource(sh,source);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));return sh;};
 const prog=g.createProgram();g.attachShader(prog,shader(g.VERTEX_SHADER,VERT));g.attachShader(prog,shader(g.FRAGMENT_SHADER,ORB_FRAG));g.linkProgram(prog);if(!g.getProgramParameter(prog,g.LINK_STATUS))throw Error(g.getProgramInfoLog(prog));g.useProgram(prog);
 g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),g.STATIC_DRAW);const a=g.getAttribLocation(prog,'a');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,2,g.FLOAT,false,0,0);g.viewport(0,0,192,192);
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();orbRenderer=undefined;});
 const snap=document.createElement('canvas');snap.width=snap.height=192;
 return {canvas,g,snap:snap.getContext('2d'),time:g.getUniformLocation(prog,'uTime'),lastTime:null};
}
export function waterOrb(ctx,time,x,y,r,alpha=1){
 if(orbRenderer===undefined){try{orbRenderer=waterOrbRenderer();}catch(error){console.warn('Water orb shader unavailable',error);orbRenderer=null;}}
 ctx.save();ctx.globalAlpha*=alpha;
 // The sphere is rendered once per frame and copied to a 2D canvas, so the many orbs drawn from it skip WebGL readbacks.
 if(orbRenderer){const o=orbRenderer;if(o.lastTime!==time){o.g.uniform1f(o.time,time);o.g.clearColor(0,0,0,0);o.g.clear(o.g.COLOR_BUFFER_BIT);o.g.drawArrays(o.g.TRIANGLE_STRIP,0,4);o.snap.clearRect(0,0,192,192);o.snap.drawImage(o.canvas,0,0);o.lastTime=time;}ctx.drawImage(o.snap.canvas,x-r*1.125,y-r*1.125,r*2.25,r*2.25);}
 else{const g=ctx.createRadialGradient(x-r*.35,y-r*.4,1,x,y,r);g.addColorStop(0,'#d0fff5');g.addColorStop(.25,'#70dbdf');g.addColorStop(.62,'#358fdb');g.addColorStop(.9,'#1855a8');g.addColorStop(1,'#dbefff');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}
