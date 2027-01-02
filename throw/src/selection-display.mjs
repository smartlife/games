import * as THREE from 'three';

/** Universal hold feedback for menus and weapons. The arrow grows outside the
 * target, then sweeps inward and fades over 300 ms when selection changes.
 * Call update every rendered frame; reset on screen/input cancellation.
 */
export class SelectionDisplay {
 constructor(scene,direction){
  this.scene=scene;
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
  const c=canvas.getContext('2d');c.fillStyle='#f4ff9b';c.strokeStyle='#24434b';c.lineWidth=8;c.lineJoin='round';
  c.beginPath();c.moveTo(12,43);c.lineTo(158,43);c.lineTo(158,12);c.lineTo(244,64);c.lineTo(158,116);c.lineTo(158,85);c.lineTo(12,85);c.closePath();c.fill();c.stroke();
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  this.arrow=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  this.arrow.renderOrder=30;scene.add(this.arrow);this.setDirection(direction);
 }
 setDirection(direction){
  this.direction=direction;
  const map=this.arrow.material.map;
  map.repeat.x=direction;map.offset.x=direction<0?1:0;
  this.reset();
 }
 reset(){this.selectedId=null;this.completedAt=-Infinity;this.arrow.visible=false;}
 update(now,{target=null,progress=0,selected=null,blocked=false}={}){
  if(selected?.id!==this.selectedId){this.selectedId=selected?.id??null;this.completedAt=selected?now:-Infinity;}
  const completed=selected&&(!target||target.id===selected.id)&&now-this.completedAt<300;
  const item=completed?selected:target;
  const arrow=this.arrow;arrow.visible=Boolean(item&&(completed||item.id!==selected?.id));
  if(!arrow.visible)return;
  const width=.18+.65*(completed?1:Math.max(0,Math.min(1,progress)));
  const clearance=item.clearance??.36,t=completed?Math.max(0,(now-this.completedAt)/300):0;
  arrow.scale.set(width,width*.5,1);
  arrow.position.set(item.x-this.direction*(clearance+width/2)+this.direction*1.8*t,item.y,item.z??1.8);
  arrow.material.opacity=completed?1-.8*t:.65+.35*progress;
  arrow.material.color.set(blocked&&!completed?'#ffb85c':'#ffffff');
 }
 dispose(){this.scene.remove(this.arrow);this.arrow.material.map.dispose();this.arrow.material.dispose();}
}

/** Generated linen pennant on a wooden rod, stationary behind battle choices. */
const bannerMap=await new THREE.TextureLoader().loadAsync(new URL('../assets/ui/equipment-banner.webp',import.meta.url).href);
bannerMap.colorSpace=THREE.SRGBColorSpace;
export class EquipmentBanner {
 constructor(scene){
  this.group=new THREE.Group();
  scene.add(this.group);
  this.overlay=document.createElement('div');
  this.overlay.hidden=true;
  document.body.append(this.overlay);
  this.sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:bannerMap,depthTest:false,depthWrite:false,toneMapped:false}));
  // Draw before opaque weapons without writing depth, preserving their contrast.
  this.sprite.material.transparent=false;this.sprite.material.blending=THREE.CustomBlending;
  this.sprite.material.blendSrc=THREE.SrcAlphaFactor;this.sprite.material.blendDst=THREE.OneMinusSrcAlphaFactor;
  this.sprite.renderOrder=-1;this.group.visible=false;this.group.add(this.sprite);
 }
 setOpen(open){
  this.group.visible=open;
  this.overlay.hidden=!open;
 }
 fit(boxes,{reach=null}={}){
  this.setOpen(boxes.length>0);
  if(!boxes.length)return;
  const left=Math.min(...boxes.map(b=>b.x-b.width/2)),right=Math.max(...boxes.map(b=>b.x+b.width/2));
  const bottom=reach?.bottom??Math.min(...boxes.map(b=>b.y-b.height/2)),top=reach?.top??Math.max(...boxes.map(b=>b.y+b.height/2));
  const aspect=bannerMap.image.width/bannerMap.image.height;
  const width=Math.max((right-left+.15)/.76,(top-bottom+(reach?0:.22))/(reach?.fabricFraction??.56)*aspect,1.15),height=width/aspect;
  // Content is centered in the quiet fabric below the rod and above the point.
  this.sprite.position.set((left+right)/2,(bottom+top)/2+height*.02,.05);this.sprite.scale.set(width,height,1);
 }
}
