import { loadRoosterCardAssets, roosterWinnerCard, roosterForeground, roosterBackground, ROOSTER_REVEAL, roosterCamera, roosterFront, roosterNameSweep, ROOSTER_PEEK, ROOSTER_SUNRISE } from './rooster-card';
export { ROOSTER_REVEAL } from './rooster-card';
import { createRevealSound, SHOTS } from './reveal-sound';
export { createRevealSound };
import { loadTigerCardAssets, tigerWinnerCard, tigerEffect, TIGER_REVEAL, tigerFront, tigerCamera, TIGER_FIRE_FADE } from './tiger-card';
import { makeWarp } from './timing';
export { TIGER_REVEAL, tigerFront, tigerFlame, tigerMouth, tigerRoarStrength, tigerCamera } from './tiger-card';
export { WATER_REVEAL, waterCamera } from './water-card';
import { loadWaterCardAssets, waterWinnerCard, waterForeground, WATER_REVEAL, waterCamera, waterReveal } from './water-card';
// Shared collectible-card artwork for the projector and preview.
export const CARD_STYLES = {
  rooster: { label: 'Ngọc Kê', edition: 'DAWN ROOSTER', rarity: 'CELESTIAL', base: '#f5f0df', edge: '#78c5bb', light: '#ffffff', rank: 9 },
  tiger: { label: 'Hỏa Hổ', edition: 'CRIMSON TIGER', rarity: 'SOVEREIGN', base: '#3d0b0d', edge: '#f2c46b', light: '#fff3d6', rank: 8 },
  water: { label: 'Thủy dương', edition: 'TIDAL GOAT', rarity: 'MYTHIC', base: '#04314b', edge: '#80e8f5', light: '#edffff', rank: 5 },
};
// The card a draw saved with a card that was since removed is shown with.
export const FALLBACK_TIER = 'tiger';
// Cards whose name reveal in the show is played on the card itself (built with `live: true`):
// name: when the name has landed; end: when the reveal is over; front: how much of the name (0..1 of the card's width,
// from the left) the card under the effect shows; camera: the show's zoom and shake over the reveal.
export const LIVE_REVEALS = {
  tiger: { name: TIGER_REVEAL.name, end: TIGER_REVEAL.cooled, front: tigerFront, camera: tigerCamera },
  water: { name: WATER_REVEAL.name, end: WATER_REVEAL.calm + .5, front: age => age >= WATER_REVEAL.name ? 1 : 0, camera: waterCamera },
  rooster: { name: ROOSTER_REVEAL.name, end: ROOSTER_REVEAL.calm + .6, front: roosterFront, camera: roosterCamera },
};
// The stretches of each card's reveal the admin can retime (Settings.revealTiming): [from, to] on the card's clock.
// The water's ends where its name has landed, which depends on the name (null: taken from the card as built).
export const TIMING_STRETCHES = {
  'water.name': { tier: 'water', from: WATER_REVEAL.rise, to: null },
  'tiger.fire': { tier: 'tiger', ...TIGER_FIRE_FADE },
  'rooster.peek': { tier: 'rooster', ...ROOSTER_PEEK },
  'rooster.sun': { tier: 'rooster', ...ROOSTER_SUNRISE },
};
// A LIVE_REVEALS entry for the card as built (`card`: its full render, with the name): the water spells the first
// name out, so its timing depends on the name. sound(): the reveal's sound, with the card's own shots.
// timing: Settings.revealTiming. When it retimes a stretch of this card, clock(real) turns seconds since the card
// arrived into the card's own clock and speed(real) says how fast that runs; name and end stay on the card's clock,
// realName and realEnd are the same moments in real seconds.
export function liveReveal(tier,card,timing){
 const live=LIVE_REVEALS[tier];
 if(!live)return null;
 const water=tier==='water'?waterReveal(card):null;
 const name=water?water.name:live.name,end=water?water.calm+.5:live.end;
 const segments=[];
 for(const [key,st] of Object.entries(TIMING_STRETCHES)){
   const set=timing?.[key];
   if(st.tier!==tier||!set)continue;
   const a=st.from,b=st.to??name;
   segments.push({a,b,d:set.seconds??b-a,curve:set.curve});
 }
 const warp=makeWarp(segments);
 const toReal=e=>warp?warp.toReal(e):e;
 const timed={...live,name,end,realName:toReal(name),realEnd:toReal(end),
   clock:r=>warp?warp.toEngine(r):r,speed:r=>warp?warp.speed(r):1};
 if(!water)return {...timed,sound:()=>createRevealSound(tier)};
 // a plink as each letter surfaces; in a quick ripple only every so often, or they pile up (in real seconds, so a
 // retimed name keeps its plinks on its letters)
 const plinks=[];for(const at of water.letters.map(toReal))if(!plinks.length||at-plinks[plinks.length-1]>=.3)plinks.push(at);
 // each plink a step higher up a pentatonic scale, so the letters climb into the name's chime
 const scale=[0,2,4,7,9,12,14];
 const shots=[...plinks.map((at,i)=>({src:SHOTS.waterLetter,at:at+.1,rate:2**(scale[Math.min(i,scale.length-1)]/12)})),{src:SHOTS.waterName,at:timed.realName-1.3}];
 return {...timed,front:age=>age>=name?1:0,sound:()=>createRevealSound(tier,shots)};
}
let assetPromise;
export function loadWinnerCardAssets() {
 if(!assetPromise) assetPromise=Promise.all([loadRoosterCardAssets(), loadWaterCardAssets(), loadTigerCardAssets()]);
 return assetPromise;
}
/** @returns {{canvas: HTMLCanvasElement, w: number, h: number}} */
export function winnerCard(o,scale=1){
 // the card shows only the English name, the Vietnamese name and the department: no title, edition or description
 o={...o,description:'',tier:CARD_STYLES[o.tier]?o.tier:FALLBACK_TIER};
 if(o.tier==='rooster')return roosterWinnerCard(o,scale);
 if(o.tier==='water')return waterWinnerCard(o,scale);
 return tigerWinnerCard(o,scale);
}
// Foreground is separate from the cached card so parts of the artwork can move.
// age, card: as for drawWinnerCardEffect (the water card shows `card`'s own layers)
export function drawWinnerCardForeground(ctx,tier,time,width,height,age,card){
 if(tier==='rooster')return roosterForeground(ctx,time,width,height,age,card);
 if(tier==='water')return waterForeground(ctx,time,width,height,age,card);
}
// The cloud artwork occludes the rising sun in this pass.
export function drawWinnerCardBackground(ctx,tier,time,width,height,age){
 if(tier==='rooster')roosterBackground(ctx,time,width,height,age);
}
// age: seconds since the card arrived in the show, for the LIVE_REVEALS cards;
// card: that reveal's full card (with the name)
export function drawWinnerCardEffect(ctx,tier,time,width,height,age,card){
 if(tier==='rooster'||tier==='water')return; // these cards animate only in their foreground pass
 return tigerEffect(ctx,time,width,height,age,card);
}
// The name uncovered up to `front` (0..1 of the card's width, from the left), with a soft edge behind it:
// `full` (the card with its name) is drawn over the card without it at x, y, size w × h.
export function drawNameSweep(ctx,full,front,x,y,w,h){
 if(front<=0)return;
 const src=full.canvas;
 if(front>=1){ctx.drawImage(src,x,y,w,h);return;}
 if(full.lettering){roosterNameSweep(ctx,full,front,x,y,w,h);return;}
 const a0=Math.max(0,front-.05),wx=(front-a0)/6,alpha=ctx.globalAlpha;
 if(a0>0)ctx.drawImage(src,0,0,src.width*a0,src.height,x,y,w*a0,h);
 for(let k=0;k<6&&wx>0;k++){const x0=a0+wx*k;ctx.globalAlpha=alpha*(1-(k+.5)/6);ctx.drawImage(src,src.width*x0,0,src.width*wx,src.height,x+w*x0,y,w*wx,h);}
 ctx.globalAlpha=alpha;
}
