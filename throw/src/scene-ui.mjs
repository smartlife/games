/** Shared layout contract for every object-adjacent price/count label.
 * Labels go away from the hero, with a gap based on real visual extents.
 * Images and sprites always contain-fit their source aspect, including UV crops.
 */
export function containSize(width,height,maxWidth,maxHeight){
 if(!(width>0&&height>0&&maxWidth>0&&maxHeight>0))throw Error('Invalid UI dimensions');
 const scale=Math.min(maxWidth/width,maxHeight/height);return {width:width*scale,height:height*scale};
}
export function drawContained(ctx,image,source,box){
 const size=containSize(source.width,source.height,box.width,box.height);
 ctx.drawImage(image,source.x,source.y,source.width,source.height,box.x+(box.width-size.width)/2,box.y+(box.height-size.height)/2,size.width,size.height);
 return size;
}
export class SceneUI {
 constructor(heroX,outwardFallback){this.heroX=heroX;this.outwardFallback=outwardFallback;}
 fitSprite(sprite,maxWidth,maxHeight,multiplier=1){
  const map=sprite.material.map,image=map.image;
  const size=containSize(image.width*Math.abs(map.repeat.x),image.height*Math.abs(map.repeat.y),maxWidth,maxHeight);
  sprite.scale.set(size.width*multiplier,size.height*multiplier,1);return size;
 }
 placeBeside(label,anchor,objectWidth,{gap=.13,z=anchor.z??1.7}={}){
  const hero=typeof this.heroX==='function'?this.heroX():this.heroX;
  const outward=Math.sign(anchor.x-hero)||this.outwardFallback;
  label.position.set(anchor.x+outward*(objectWidth/2+gap+Math.abs(label.scale.x)/2),anchor.y,z);
  return outward;
 }
}

/** Crop sprite UVs to the painted pixels so layout gaps exclude transparent padding. */
export function trimSprite(sprite,canvas,padding=3){
 const {width,height}=canvas,pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
 let left=width,top=height,right=-1,bottom=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(pixels[(y*width+x)*4+3]>8){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 if(right<left)return;
 left=Math.max(0,left-padding);top=Math.max(0,top-padding);right=Math.min(width-1,right+padding);bottom=Math.min(height-1,bottom+padding);
 const map=sprite.material.map;map.repeat.set((right-left+1)/width,(bottom-top+1)/height);map.offset.set(left/width,1-(bottom+1)/height);
}
