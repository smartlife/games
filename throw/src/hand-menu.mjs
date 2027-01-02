import {layoutChoices,nearestChoice,MENU_REACH} from './choice-layout.mjs';
import * as THREE from 'three';
import {drawContained,SceneUI,trimSprite} from './scene-ui.mjs';
import {drawMenuArt} from './menu-art.mjs';
import {SelectionDisplay} from './selection-display.mjs';
import {ThrowGestures} from './throw-gestures.mjs';
/** Hold near a world-space choice, then throw inward to activate it once.
 * Moving onto another enabled choice returns the held item and starts a fresh hold.
 * Every screen rebuild requires a fresh hold; missing tracking cancels normally.
 * Priced rows share weapon, coin and numeral columns, sized from the widest row. */
export class HandMenu {
 constructor(scene,direction,layout=new SceneUI(0,-direction)){this.layout=layout;this.scene=scene;this.direction=direction;this.gesture=new ThrowGestures({direction,grabRadius:.34});this.items=[];this.selected=null;this.selectionDisplay=new SelectionDisplay(scene,direction);this.arrow=this.selectionDisplay.arrow;}
 setDirection(direction){
  this.direction=direction;
  this.gesture.config.direction=direction;
  this.layout.outwardFallback=-direction;
  this.selectionDisplay.setDirection(direction);
  this.resetInput();
 }
 // Cancel selection without activating a choice or rebuilding the screen.
 resetInput(){
  this.selected=null;this.hover=null;this.gesture.reset();this.selectionDisplay.reset();
  for(const i of this.items){i.paint();i.map.needsUpdate=true;this.layout.fitSprite(i.sprite,1.25,i.choiceHeight);i.sprite.position.set(i.target.x,i.target.y,1.7);}
 }
 clear(){this.selectionDisplay.reset();for(const i of this.items){this.scene.remove(i.sprite);i.sprite.material.map.dispose();i.sprite.material.dispose();for(const extra of [i.priceSprite,i.frame])if(extra){this.scene.remove(extra);extra.material.map.dispose();extra.material.dispose();}}this.items=[];this.selected=null;this.hover=null;this.gesture.reset();}
 show(items,x,onSelect){this.clear();this.onSelect=onSelect;
  const choices=layoutChoices(items,x,MENU_REACH);
  for(const [index,item] of choices.entries()){
   const c=document.createElement('canvas');c.width=384;c.height=192;const ctx=c.getContext('2d');
   const art=document.createElement('canvas');art.width=768;art.height=160;
   drawMenuArt(art.getContext('2d'),{...item,price:undefined,count:undefined});
   const icon=item.icon??item.id;
   const crop=(icon==='start'||icon==='planet'||icon==='halloween'||icon==='hard'||icon==='speed'||icon==='next'||icon==='back')?[255,250]:icon==='spear'?[35,300]:icon==='mace'?[85,180]:[290,190];
   const paint=(held=false,progress=0)=>{
     ctx.clearRect(0,0,384,192);ctx.save();ctx.globalAlpha=item.disabled?.3:1;
     const glowing=held||item.highlighted;
     if(glowing){ctx.shadowColor=held?'#eaff81':'#ffc94d';ctx.shadowBlur=18;}
     drawContained(ctx,art,{x:crop[0],y:0,width:crop[1],height:160},{x:35,y:16,width:314,height:160});
     if(glowing)drawContained(ctx,art,{x:crop[0],y:0,width:crop[1],height:160},{x:35,y:16,width:314,height:160});
     ctx.restore();
     if(progress>0&&!held){ctx.strokeStyle='#eaff81';ctx.lineWidth=4;ctx.beginPath();ctx.arc(192,96,87,-Math.PI/2,-Math.PI/2+progress*Math.PI*2);ctx.stroke();}
   };paint();
   const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
   const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false}));sprite.position.set(x,item.y,1.7);trimSprite(sprite,c,12);this.layout.fitSprite(sprite,1.25,item.choiceHeight);sprite.renderOrder=25;this.scene.add(sprite);
   let priceSprite=null;
   if(item.price!==undefined||item.detail){
     const price=document.createElement('canvas');price.width=768;price.height=160;drawMenuArt(price.getContext('2d'),{...item,priceOnly:true});
     const priceMap=new THREE.CanvasTexture(price);priceMap.colorSpace=THREE.SRGBColorSpace;
     priceSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:priceMap,depthTest:false,opacity:item.disabled&&!item.magic?.3:1}));trimSprite(priceSprite,price);this.layout.fitSprite(priceSprite,item.count!==undefined?1.5:1.0,item.choiceHeight);this.layout.placeBeside(priceSprite,sprite.position,Math.abs(sprite.scale.x),{gap:.07});priceSprite.renderOrder=25;this.scene.add(priceSprite);
   }
   this.items.push({...item,sprite,paint,map,priceSprite,target:{x,y:sprite.position.y}});
  }
  const priced=this.items.filter(i=>i.priceSprite);
  if(priced.length){
   // Use one UV crop and scale for all prices so coins and digits line up exactly.
   const maps=priced.map(i=>i.priceSprite.material.map);
   const left=Math.min(...maps.map(m=>m.offset.x)),bottom=Math.min(...maps.map(m=>m.offset.y));
   const right=Math.max(...maps.map(m=>m.offset.x+m.repeat.x)),top=Math.max(...maps.map(m=>m.offset.y+m.repeat.y));
   const columnWidth=Math.max(...priced.map(i=>Math.abs(i.sprite.scale.x)));
   for(const i of priced){
    const price=i.priceSprite,map=price.material.map;map.offset.set(left,bottom);map.repeat.set(right-left,top-bottom);
    this.layout.fitSprite(price,items.some(item=>item.price===undefined&&item.detail)?1.8:items.some(item=>item.count!==undefined)?1.5:1.0,Math.min(...priced.map(i=>i.choiceHeight)));
    this.layout.placeBeside(price,i.sprite.position,columnWidth,{gap:.07});
    if(i.highlighted){
     const parts=[i.sprite,price];
     const left=Math.min(...parts.map(s=>s.position.x-Math.abs(s.scale.x)/2))-.10;
     const right=Math.max(...parts.map(s=>s.position.x+Math.abs(s.scale.x)/2))+.10;
     const height=i.cellHeight*.98;
     const panel=document.createElement('canvas');
     panel.height=160;panel.width=Math.round(160*(right-left)/height);
     const ctx=panel.getContext('2d');
     const gold=ctx.createLinearGradient(0,0,0,160);
     gold.addColorStop(0,'#fffbd3');gold.addColorStop(1,'#ffcf42');
     ctx.beginPath();ctx.roundRect(9,9,panel.width-18,142,28);
     ctx.fillStyle=gold;ctx.fill();
     ctx.lineWidth=17;ctx.strokeStyle='#56300b';ctx.stroke();
     ctx.lineWidth=8;ctx.strokeStyle='#ffed51';ctx.stroke();
     const map=new THREE.CanvasTexture(panel);map.colorSpace=THREE.SRGBColorSpace;
     const frame=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false}));
     frame.scale.set(right-left,height,1);frame.position.set((left+right)/2,i.target.y,1.6);
     frame.renderOrder=24;this.scene.add(frame);i.frame=frame;
    }
   }
  }
 }
 update(now){
  const describe=item=>item?{id:item.id,...item.target,clearance:Math.abs(item.sprite.scale.x)/2+.12}:null;
  this.selectionDisplay.update(now,{target:describe(this.selected?null:this.hover),progress:this.gesture.progress,selected:describe(this.selected)});
 }
 input(raw,now,grip){
  if(!this.items.length)return;
  const replacement=nearestChoice(this.items,grip,i=>i.target);
  if(this.selected&&replacement&&replacement!==this.selected){this.selected=null;this.hover=null;this.gesture.reset();}
  let item=this.selected??replacement;
  if(!item){this.hover=null;this.selectionDisplay.reset();this.gesture.update(null,now,{});for(const i of this.items){i.paint();i.map.needsUpdate=true;}return;}
  Object.assign(this.gesture.config,{grabRadiusX:item.pickup.radiusX,grabRadiusY:item.pickup.radiusY,rectangularPickup:true});
  if(!this.selected&&this.hover!==item){this.gesture.reset();this.hover=item;}
  const event=this.gesture.update(raw,now,item.target,grip);
  if(event?.type==='grab')this.selected=item;
  if(event?.type==='cancel'){this.selected=null;this.hover=null;this.selectionDisplay.reset();}
  for(const i of this.items){const held=i===this.selected;i.paint(held,i===item?this.gesture.progress:0);i.map.needsUpdate=true;this.layout.fitSprite(i.sprite,1.25,i.choiceHeight,held?1.12:1);i.sprite.position.set(held?grip.x:i.target.x,held?grip.y:i.target.y,held?1.9:1.7);}
  this.update(now);
  if(event?.type==='cancel'){this.selected=null;this.arrow.visible=false;}
  if(event?.type==='throw'){const id=item.id;this.gesture.reset();this.selected=null;this.hover=null;this.selectionDisplay.reset();this.onSelect(id);}
 }
}
