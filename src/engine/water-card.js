import { brandFile } from '../lib/brand';
import { WATER_REVEAL, waterCamera, prepareIce, drawIce, drawEyeDrop, departmentPose } from './water-ice.js';
export { WATER_REVEAL, waterCamera };
// Water-goat edition: static layers composited each frame through a WebGL liquid surface
// (refraction, caustics, specular crests, lens droplets). Falls back to plain 2D without WebGL.
export const WATER_W = 1320, WATER_H = 720;
let ornament, layers, renderer;
export function loadWaterCardAssets(){return new Promise(resolve=>{if(ornament)return resolve();const image=new Image();image.onload=()=>{ornament=image;resolve();};image.onerror=()=>resolve();brandFile('/brand/tidal-goat-abstract-v2.webp').then(src=>{image.src=src;});});}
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
const graphemes=value=>typeof Intl!=='undefined'&&Intl.Segmenter?Array.from(new Intl.Segmenter('vi',{granularity:'grapheme'}).segment(value),s=>s.segment):Array.from(value.normalize('NFC'));
// Each letter's column on the card (card pixels), from the advance of the text up to it, and which word of the row
// it is in; spaces get none.
function glyphRow(x,value,cx,cy,size){
 const left=cx-x.measureText(value).width/2,out=[];let prefix='',a=left,word=0,space=false;
 for(const ch of graphemes(value)){prefix+=ch;const b=left+x.measureText(prefix).width;if(ch.trim()){if(space&&out.length)word++;space=false;out.push({x0:a+110,x1:b+110,cy:cy+130,size,word});}else space=true;a=b;}
 return out;
}
// The stretch of each text row left clear by the ornament (pond pixels, its shadow included): the goat's plume reaches
// far into the pond on the left, less on the right, and a wave closes in under the department. Measured from
// tidal-goat-abstract-v2.webp over each row's full height; measure again if the ornament changes.
const CLEAR={name:[363,944],vietnameseName:[342,879],description:[338,770],info:[401,837]};
// only: which rows to draw (all when left out); the layout always counts every row, so rows drawn on separate layers
// still line up. glyphs: when given, collects the letters of the rows drawn (for the reveal, which raises them one by
// one). Returns the right end of the department (pond pixels), where the ice is struck.
function lettering(x,o,glyphs,only){
 x.shadowColor='#000d17';x.shadowBlur=10;x.textAlign='center';x.textBaseline='middle';
 const font=size=>{x.font='700 '+size+'px "Be Vietnam Pro", sans-serif';};
 // Each row shrinks until it fits its clear stretch.
 const rows=[];
 function text(key,value,cy,size,color){if(!value)return;value=String(value);const clear=CLEAR[key];let width;do{font(size);width=x.measureText(value).width;if(width<=clear[1]-clear[0])break;size--;}while(size>1);rows.push({key,value,cy,size,color,clear,width});}
 text('name',o.name,218,69,'#efffff');text('vietnameseName',o.vietnameseName,287,32,'#8fe9f2');
 const value=String(o.description||'').trim(),[dl,dr]=CLEAR.description,wrap=dr-dl;let size=24,lines=[];
 if(value){do{lines=[];let line='';font(size);for(const word of value.split(/\s+/)){const next=line?line+' '+word:word;if(line&&x.measureText(next).width>wrap){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);if(lines.length<=2&&lines.every(v=>x.measureText(v).width<=wrap))break;size--;}while(size>1);lines.forEach((v,i)=>text('description',v,346+(i-(lines.length-1)/2)*29,size,'#dbf8ff'));}
 text('info',o.info,411,28,'#c8edfa');
 // The rows share one centre line: the pond's, unless a row would reach into the plume; then they all slide right
 // together, as little as they must (a row that would then reach into the right side stops short of it).
 const cx=Math.max(550,...rows.map(r=>r.clear[0]+r.width/2));let end=550;
 for(const r of rows){
   const at=Math.min(cx,r.clear[1]-r.width/2);font(r.size);
   if(r.key==='info')end=at+x.measureText(r.value).actualBoundingBoxRight;
   if(only&&!only.includes(r.key))continue;
   x.fillStyle=r.color;x.fillText(r.value,at,r.cy);if(glyphs)glyphs.push(glyphRow(x,r.value,at,r.cy,r.size));
 }
 return end;
}
/** @returns {{canvas: HTMLCanvasElement, w: number, h: number, layers: object}} */
export function waterWinnerCard(o,scale=1){
 const [bg,bx]=layer(scale);pond(bx);
 // live: the show's reveal raises the names out of the water, so they get a layer of their own
 const [text,tx]=layer(scale);const right=lettering(tx,o,null,o.live?['description','info']:null);
 let name=null,glyphs=null,reveal=null;if(o.live){const [nc,nx]=layer(scale);const rows=[];lettering(nx,o,rows,['name','vietnameseName']);name=nc;({glyphs,reveal}=letterSchedule(rows));}
 // Red: water surface extent. Green: softened copy that raises a meniscus against the rail.
 const [mask,mx]=layer(scale);mx.fillStyle='#000';mx.fillRect(-110,-130,WATER_W,WATER_H);rim(mx,22);mx.fillStyle='#f00';mx.fill();
 mx.globalCompositeOperation='lighter';mx.filter='blur(16px)';rim(mx,30);mx.fillStyle='#0f0';mx.fill();mx.filter='none';
 const [orn,ox]=layer(scale,false);if(ornament)ox.drawImage(ornament,8,8,1304,688);
 const [canvas,x]=layer(scale,false);x.drawImage(bg,0,0,WATER_W,WATER_H);x.drawImage(text,0,0,WATER_W,WATER_H);
 layers={bg,text,mask,orn,scale,name,glyphs,reveal,hit:{x:110+right,y:551},ice:null,flowTime:null,flowValue:0};
 return {canvas,w:WATER_W,h:WATER_H,layers};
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
uniform sampler2D uBg,uText,uOrn,uMask,uName;
uniform float uTime,uFlow,uAnimating;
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
 if(uAnimating<.5){
  vec4 t=tex(uText,p+N.xy*3.*inside),name=tex(uName,p);
  col=t+(1.-t.a)*col;col=name+(1.-name.a)*col;
 }
 // Surface: hard key glints, a warm gold rim light, and white crests on the steepest faces.
 float s1=max(dot(N,normalize(L1+V)),0.),s2=max(dot(N,normalize(L2+V)),0.);
 vec3 light=vec3(1.)*(pow(s1,520.)*1.6+pow(s1,70.)*.14)+vec3(1.,.82,.5)*pow(s2,260.)*.6+vec3(.78,.96,1.)*smoothstep(.26,.55,slope)*.28;
 col.rgb+=light*inside*mix(1.,.4,zone)*col.a;
 if(uAnimating>.5){gl_FragColor=vec4(min(col.rgb,vec3(col.a)),col.a);return;}
 // Ornament: liquid parts shimmer and pick up a slowly orbiting light from their own relief.
 float v=(p.y-8.)/688.,u=(p.x-8.)/1304.;
 vec2 op=p+vec2(uTime>0.?sin(uTime*1.7-v*7.)*3.5*sin(clamp(v,0.,1.)*3.1416)*smoothstep(.69,.74,u):0.,0.);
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
 const units={};['uBg','uText','uOrn','uMask','uName'].forEach((name,i)=>{
   const t=g.createTexture();g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t);
   for(const [k,v] of [[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
   g.uniform1i(g.getUniformLocation(prog,name),i);units[name]=i;
 });
 const r={canvas,g,units,uTime:g.getUniformLocation(prog,'uTime'),uDrops:g.getUniformLocation(prog,'uDrops'),layers:null};
 for(const u of ['uFlow','uAnimating'])r[u]=g.getUniformLocation(prog,u);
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
function clipPond(ctx){
 ctx.translate(110,130);rim(ctx,22);ctx.clip();ctx.translate(-110,-130);
}
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp01(value); return t*t*(3-2*t); };
let emptyName;

// The first name is spelled out, one letter at a time. The suspense is in its first letters: the second waits FIRST
// seconds, the third SECOND; by then the name is guessed, so the rest of it ripples up quickly, each wait shorter
// than the last (the last about half the first), QUICK each on average and QUICK_TOTAL together at most, so a long
// name is no slower than a short one. A two-letter name waits TWO. A letter takes about its wait to come up (RISE_MIN..RISE_MAX). Right behind
// the last letter (AFTER) the rest of the name and the Vietnamese name surface together, in LETTER_RISE.
const FIRST=3,SECOND=1.2,TWO=2,QUICK=.45,QUICK_TOTAL=1,RISE_MIN=.4,RISE_MAX=1.1,AFTER=.4,LETTER_RISE=.6;
// The waits between the letters of a first name of n letters (n-1 of them).
export function spellGaps(n){
 if(n<2)return [];
 if(n===2)return [TWO];
 const m=n-3,total=Math.min(QUICK_TOTAL,m*QUICK),weights=Array.from({length:m},(_,i)=>2*m-i),sum=weights.reduce((a,b)=>a+b,0);
 return [FIRST,SECOND,...weights.map(w=>total*w/sum)];
}
// Each letter gets a strip of the name layer: its own column (a space goes to the letter before it, the row's ends
// get room for the shadow) and its own row's band.
// reveal: when the name has landed (name), when the reveal hands over to the still card (calm), and when each letter
// of the first name breaks the surface (letters), for the card's sound
function letterSchedule(rows){
 rows=rows.filter(row=>row.length);
 const W=WATER_REVEAL,out=[];
 rows.forEach((row,r)=>{
   const {cy,size}=row[0],above=rows[r-1]?.[0].cy,below=rows[r+1]?.[0].cy;
   const top=above===undefined?cy-size*.95-14:(above+cy)/2,bottom=below===undefined?cy+size*.8+14:(cy+below)/2;
   row.forEach((g,i)=>out.push({x0:i?g.x0:g.x0-18,x1:i<row.length-1?row[i+1].x0:g.x1+18,top,bottom,cy,size,spell:!r&&!g.word,t:0,d:LETTER_RISE}));
 });
 const first=out.filter(g=>g.spell),gaps=spellGaps(first.length);
 let at=W.rise;
 first.forEach((g,i)=>{g.t=at;g.d=Math.min(RISE_MAX,Math.max(RISE_MIN,(gaps[i]??RISE_MAX)+.1));at+=gaps[i]??0;});
 const rest=first.length?first[first.length-1].t+AFTER:W.rise;
 out.forEach(g=>{if(!g.spell)g.t=rest;});
 const name=Math.max(W.rise,...out.map(g=>g.t+g.d));
 return {glyphs:out,reveal:{name,calm:name+.3,letters:first.map(g=>g.t)}};
}
// The water card's reveal as built: its name time depends on the first name.
export function waterReveal(card){
 const r=card?.layers?.reveal;
 return r||{name:WATER_REVEAL.name,calm:WATER_REVEAL.calm,letters:[]};
}
const outBack=k=>{const c=1.9,u=k-1;return 1+(c+1)*u*u*u+c*u*u;};
function drawLetters(ctx,L,age){
 for(const g of L.glyphs){
   const k=clamp01((age-g.t)/g.d);if(k<=0)continue;
   ctx.save();ctx.globalAlpha*=smooth(k/.55);ctx.translate(0,46*(1-outBack(k)));
   ctx.beginPath();ctx.rect(g.x0,g.top,g.x1-g.x0,g.bottom-g.top);ctx.clip();
   ctx.drawImage(L.name,0,0,WATER_W,WATER_H);ctx.restore();
   // where the letter breaks the surface, a ring opens on the water
   if(k<1){
     const rx=(g.x1-g.x0)*(.45+1.2*k)+6;
     ctx.save();ctx.globalAlpha*=.6*(1-k)*smooth(k/.12);ctx.strokeStyle='#c8f6ff';ctx.lineWidth=1.6;
     ctx.beginPath();ctx.ellipse((g.x0+g.x1)/2,g.cy+g.size*.42,rx,rx*.24,0,0,Math.PI*2);ctx.stroke();ctx.restore();
   }
 }
}

function drawReveal(ctx,L,age){
 const W=WATER_REVEAL;
 if(!L.ice){
   const [ice,ix]=layer(L.scale,false);
   L.ice=prepareIce(ice,ix,clipPond,L.hit);
 }
 if(L.glyphs?.length)drawLetters(ctx,L,age);
 else{
   const rise=smooth((age-W.rise)/(W.name-W.rise));
   if(rise>0){
     ctx.save();ctx.globalAlpha*=rise;
     ctx.drawImage(L.name,0,42*(1-rise),WATER_W,WATER_H);ctx.restore();
   }
 }
 drawIce(ctx,age,L.ice,clipPond);
 const {lift,angle}=departmentPose(age);
 ctx.save();
 ctx.translate(L.hit.x,L.hit.y+lift);ctx.rotate(angle);ctx.translate(-L.hit.x,-L.hit.y);
 ctx.drawImage(L.text,0,0,WATER_W,WATER_H);ctx.restore();
 ctx.drawImage(L.orn,0,0,WATER_W,WATER_H);
 drawEyeDrop(ctx,age);
}

export function waterForeground(ctx,time,width,height,age,card){
 if(renderer===undefined){try{renderer=createRenderer();}catch(error){console.warn('Water card shader unavailable',error);renderer=null;}}
 const L=card?.layers||layers;
 if(!L)return flatOrnament(ctx,time,width,height);
 const animating=L.name && age!==undefined && age<(L.reveal?.calm??WATER_REVEAL.calm);
 ctx.save();ctx.scale(width/WATER_W,height/WATER_H);
 if(renderer){
   drawWater(ctx,time,age,L,animating);
 }else{
   ctx.drawImage(L.bg,0,0,WATER_W,WATER_H);
   if(!animating){
     ctx.drawImage(L.text,0,0,WATER_W,WATER_H);
     if(L.name)ctx.drawImage(L.name,0,0,WATER_W,WATER_H);
     flatOrnament(ctx,time,WATER_W,WATER_H);
   }
 }
 if(animating)drawReveal(ctx,L,age);
 ctx.restore();
}

function drawWater(ctx,time,age,L,animating){
 const r=renderer,g=r.g,m=ctx.getTransform(),W=WATER_REVEAL;
 const speed=age===undefined?1:1-smooth(age/W.frozen)+smooth((age-W.shatter)/(W.calm-W.shatter));
 if(L.flowTime===null || time<L.flowTime || time-L.flowTime>.5)L.flowValue=time;
 else L.flowValue+=(time-L.flowTime)*speed;
 L.flowTime=time;
 // Render at roughly the on-screen resolution, stepped so the intro zoom rarely reallocates.
 const scale=Math.min(L.scale,Math.max(.4,Math.ceil(Math.hypot(m.a,m.b)*5)/5));
 const cw=Math.round(WATER_W*scale),ch=Math.round(WATER_H*scale);
 if(r.canvas.width!==cw||r.canvas.height!==ch){r.canvas.width=cw;r.canvas.height=ch;}
 g.viewport(0,0,cw,ch);
 if(r.layers!==L){
   for(const name of ['bg','text','orn','mask'])upload(r,'u'+name[0].toUpperCase()+name.slice(1),L[name]);
   if(!emptyName){emptyName=document.createElement('canvas');emptyName.width=emptyName.height=1;}
   upload(r,'uName',L.name||emptyName);r.layers=L;
 }
 g.uniform1f(r.uTime,time);g.uniform1f(r.uFlow,L.flowValue);g.uniform1f(r.uAnimating,animating?1:0);
 if(!animating)g.uniform4fv(r.uDrops,droplets(time));
 g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLE_STRIP,0,4);
 ctx.drawImage(r.canvas,0,0,WATER_W,WATER_H);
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
