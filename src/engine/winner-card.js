import { loadRoosterCardAssets, roosterWinnerCard, roosterForeground, roosterBackground, ROOSTER_REVEAL, roosterCamera } from './rooster-card';
export { ROOSTER_REVEAL, roosterPoints } from './rooster-card';
import { snakeWinnerCard, snakeForeground, snakeEffect } from './snake-card';
import { loadTigerCardAssets, tigerWinnerCard, tigerEffect, tigerStill, TIGER_REVEAL, tigerFront, tigerCamera } from './tiger-card';
export { TIGER_REVEAL, tigerFront, tigerMouth, tigerRoarStrength, tigerCamera } from './tiger-card';
export { WATER_REVEAL, waterCamera } from './water-card';
import { loadWaterCardAssets, waterWinnerCard, waterForeground, WATER_REVEAL, waterCamera } from './water-card';
import { loadZodiacFrameAssets } from './zodiac-frame';
// Shared collectible-card artwork for the projector and preview.
export const CARD_STYLES = {
  rooster: { label: 'Ngọc Kê', edition: 'DAWN ROOSTER', rarity: 'CELESTIAL', base: '#f5f0df', edge: '#78c5bb', light: '#ffffff', rank: 9 },
  tiger: { label: 'Hỏa Hổ', edition: 'CRIMSON TIGER', rarity: 'SOVEREIGN', base: '#3d0b0d', edge: '#f2c46b', light: '#fff3d6', rank: 8 },
  snake: { label: 'Linh Xà', edition: 'CELESTIAL SERPENT', rarity: 'ZODIAC', base: '#170d68', edge: '#a9b6ff', light: '#f3f5ff', rank: 7 },
  water: { label: 'Thủy dương', edition: 'TIDAL GOAT', rarity: 'MYTHIC', base: '#04314b', edge: '#80e8f5', light: '#edffff', rank: 5 },
};
// The card a draw saved with a card that was since removed is shown with.
export const FALLBACK_TIER = 'tiger';
// Cards whose name reveal in the show is played on the card itself (built with `live: true`):
// name: when the name has landed; end: when the reveal is over; front: how much of the name (0..1 of the card's width,
// from the left) the card under the effect shows; camera: the show's zoom and shake over the reveal.
export const LIVE_REVEALS = {
  tiger: { name: TIGER_REVEAL.name, end: TIGER_REVEAL.calm + 1, front: tigerFront, camera: tigerCamera },
  water: { name: WATER_REVEAL.name, end: WATER_REVEAL.calm + .5, front: age => age >= WATER_REVEAL.name ? 1 : 0, camera: waterCamera },
  rooster: { name: ROOSTER_REVEAL.name, end: ROOSTER_REVEAL.calm + .6, front: age => age >= ROOSTER_REVEAL.blast ? 1 : 0, camera: roosterCamera },
};
let assetPromise;
export function loadWinnerCardAssets() {
 if(!assetPromise) assetPromise=Promise.all([loadRoosterCardAssets(), loadWaterCardAssets(), loadZodiacFrameAssets(), loadTigerCardAssets()]);
 return assetPromise;
}
/** @returns {{canvas: HTMLCanvasElement, w: number, h: number}} */
export function winnerCard(o,scale=1){
 // the card shows only the English name, the Vietnamese name and the department: no title, edition or description
 o={...o,description:'',tier:CARD_STYLES[o.tier]?o.tier:FALLBACK_TIER};
 if(o.tier==='rooster')return roosterWinnerCard(o,scale);
 if(o.tier==='snake')return snakeWinnerCard(o,scale);
 if(o.tier==='water')return waterWinnerCard(o,scale);
 return tigerWinnerCard(o,scale);
}
// Foreground is separate from the cached card so parts of the artwork can move.
// age, card: as for drawWinnerCardEffect (the water card shows `card`'s own layers)
export function drawWinnerCardForeground(ctx,tier,time,width,height,age,card){
 if(tier==='rooster')return roosterForeground(ctx,time,width,height,age);
 if(tier==='snake')return snakeForeground(ctx,time,width,height);
 if(tier==='water')return waterForeground(ctx,time,width,height,age,card);
 // the tiger frame is painted into the cached card (its live head, in the effect pass)
}
// Drawn before the card itself, for a live reveal that passes behind the card (the rooster's sun sets behind it).
export function drawWinnerCardBackground(ctx,tier,time,width,height,age){
 if(tier==='rooster')roosterBackground(ctx,time,width,height,age);
}
// age: seconds since the card arrived in the show, for the LIVE_REVEALS cards;
// card: that reveal's full card (with the name)
export function drawWinnerCardEffect(ctx,tier,time,width,height,age,card){
 if(tier==='snake')return snakeEffect(ctx,time,width,height);
 if(tier==='rooster'||tier==='water')return; // these cards animate only in their foreground pass
 return tigerEffect(ctx,time,width,height,age,card);
}
// Reduced motion skips the effect pass: a card drawn without its live head gets the head at rest here.
export function drawWinnerCardStill(ctx,tier,width,height){
 if(tier==='tiger')tigerStill(ctx,width,height);
}
// The name uncovered up to `front` (0..1 of the card's width, from the left), with a soft edge behind it:
// `full` (the card with its name) is drawn over the card without it at x, y, size w × h.
export function drawNameSweep(ctx,full,front,x,y,w,h){
 if(front<=0)return;
 const src=full.canvas;
 if(front>=1){ctx.drawImage(src,x,y,w,h);return;}
 const a0=Math.max(0,front-.05),wx=(front-a0)/6,alpha=ctx.globalAlpha;
 if(a0>0)ctx.drawImage(src,0,0,src.width*a0,src.height,x,y,w*a0,h);
 for(let k=0;k<6&&wx>0;k++){const x0=a0+wx*k;ctx.globalAlpha=alpha*(1-(k+.5)/6);ctx.drawImage(src,src.width*x0,0,src.width*wx,src.height,x+w*x0,y,w*wx,h);}
 ctx.globalAlpha=alpha;
}
