/**
 * All paintings use one 1536 × 1024 master coordinate system. Cover cropping
 * and optional zoom apply to both the painting and its character anchors.
 * Characters stand at explicit ground anchors; no podium is painted or rendered.
 * The supported landscape range is 4:3 through 21:9, with up to 6% extra zoom.
 */
export const MASTER = Object.freeze({width:1536, height:1024});
export const BACKGROUNDS = Object.freeze({
  start: {name:'Town street', file:'town-start.webp', floor:.765, height:.40,
    anchors:[.37], facing:[.12], quiet:[.20,.25,.80,.69]},
  shop: {name:'Merchant stall', file:'market-shop.webp', floor:.765, height:.40,
    anchors:[.37], facing:[.12], quiet:[.20,.25,.80,.69]},
  halloweenShop: {name:'Moonlight Market',file:'halloween-market.webp',floor:.73,height:.40,
    anchors:[.37],facing:[.12],quiet:[.24,.23,.76,.66]},
  halloween: {name:'Moonlit chasm',file:'moonlit-chasm.webp',floor:.73,height:.40,
    anchors:[.30,.70],facing:[Math.PI/3,-Math.PI/3],quiet:[.20,.20,.80,.52]},
  battle: {name:'Castle and wilderness ravine', file:'moat-battle.webp', floor:.73, height:.40,
    anchors:[.30,.70], facing:[Math.PI/3,-Math.PI/3], quiet:[.20,.20,.80,.52]},
});

/** Fixed arena coordinates match TurnGame's ±2.6 combat origins. The image,
 * camera, feet, HUD and reserve gutter derive from this one contract. Mirror
 * the environment when direction=-1; text and character meshes keep normal UVs.
 * Reserve slots are outside the active troll's full arm silhouette, while rear silhouettes intentionally overlap
 * in the orthographic projection.
 */
export const ARENA = Object.freeze({
  width:13,height:13*MASTER.height/MASTER.width,floor:.73,
  fighterX:2.6,barY:4.05,valueY:4.38,barWidth:1.65,
  // Seven distant silhouettes form a compact staggered pack. Rear silhouettes
  // may overlap each other; the entire pack clears the active fighter's arms.
  reserves:Object.freeze(Array.from({length:7},(_,i)=>Object.freeze({
    x:4.48+i*.115,y:.72+i*.085+(i%2)*.035,z:-2-i*.12,scale:.25-i*.006,
  }))),
});

export function battlePlacement(direction=1){
  if(direction!==1&&direction!==-1)throw Error('Invalid arena direction');
  const fighter=x=>({feet:{x,y:0},bar:{x,y:ARENA.barY},value:{x,y:ARENA.valueY}});
  return {mirror:direction<0,hero:fighter(-ARENA.fighterX*direction),
    troll:fighter(ARENA.fighterX*direction),
    reserves:ARENA.reserves.map(p=>({...p,x:p.x*direction})),
    reserveLabel:{x:4.96*direction,y:3.24},
  };
}

export function battleFrame(width,height,zoom=1){
  // Cover within the supported landscape range. Narrow screens zoom out to
  // retain gameplay; the art's landscape composition is the supported target.
  const aspect=width/height;
  const viewHeight=aspect<4/3?ARENA.height*(4/3)/aspect:Math.min(ARENA.height,ARENA.width/aspect)/zoom;
  return {width:viewHeight*aspect,height:viewHeight,x:0,y:(ARENA.floor-.5)*ARENA.height};
}

export function coverLayout(width,height,zoom=1) {
  const scale=Math.max(width/MASTER.width,height/MASTER.height)*zoom;
  return {scale, width:MASTER.width*scale, height:MASTER.height*scale,
    left:(width-MASTER.width*scale)/2, top:(height-MASTER.height*scale)/2};
}

export function masterPoint(layout,x,y) {
  return {x:layout.left+x*layout.width,y:layout.top+y*layout.height};
}
