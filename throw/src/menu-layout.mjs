/** Rookie bind-pose dimensions (arena units). Reach is a vertical arm arc at
 * modest outward displacement, not a band inferred from one cropped webcam pose. */
export const MENU_ANATOMY=Object.freeze({shoulderY:2.38,upperArm:.578,forearm:.494,palmOutward:.35,waistY:1.35});
const arm=MENU_ANATOMY.upperArm+MENU_ANATOMY.forearm;
const vertical=Math.sqrt(arm*arm-MENU_ANATOMY.palmOutward**2);
export const MENU_REACH=Object.freeze({bottom:Math.max(MENU_ANATOMY.waistY,MENU_ANATOMY.shoulderY-vertical),top:MENU_ANATOMY.shoulderY+vertical});
/** Safe plaster/cloth bounds measured in the two 1536x1024 menu paintings.
 * Map this wall into the viewport, then fit the entire arm arc inside it.
 * The hero is deliberately a little smaller than the old 2.8-unit close-up. */
export const MENU_SCENE=Object.freeze({imageWidth:1536,imageHeight:1024,wallTop:.25,wallBottom:.68,
 screenWallTop:.18,screenWallBottom:.88,minViewHeight:3.3,minViewWidth:3.2,horizontalPadding:.3});
export function menuFrame(width,height,left,right,market=false){
 const c=MENU_SCENE,aspect=width/height;
 const viewHeight=Math.max(c.minViewHeight,(right-left+c.horizontalPadding)/aspect,c.minViewWidth/aspect);
 const wallCenter=(c.screenWallTop+c.screenWallBottom)/2;
 const centerY=(MENU_REACH.bottom+MENU_REACH.top)/2+(wallCenter-.5)*viewHeight;
 // Keep the Halloween lanterns in frame without changing hand targets.
 const zoom=market?1.22:(c.screenWallBottom-c.screenWallTop)/(c.wallBottom-c.wallTop);
 const imageHeight=Math.max(height*zoom,width*c.imageHeight/c.imageWidth);
 const imageWidth=imageHeight*c.imageWidth/c.imageHeight;
 const imageTop=height*wallCenter-imageHeight*(c.wallTop+c.wallBottom)/2;
 return {height:viewHeight,width:viewHeight*aspect,y:centerY,x:(left+right)/2,
  painting:{width:imageWidth,height:imageHeight,left:(width-imageWidth)/2,top:imageTop},
  wall:{top:imageTop+c.wallTop*imageHeight,bottom:imageTop+c.wallBottom*imageHeight}};
}
