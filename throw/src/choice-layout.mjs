import {MENU_REACH} from './menu-layout.mjs';
export {MENU_REACH} from './menu-layout.mjs';
/** Shared hand-choice contract in arena units, independent of camera zoom.
 * The rookie's constrained palm can traverse this conservative vertical band.
 * One empty row is reserved at BOTH ends, including the object's half-height.
 * Compact long lists rather than extending them below the arm. Horizontal
 * pickup is deliberately generous; vertical cells never overlap. */
export const CHOICE_REACH=Object.freeze({...MENU_REACH,radiusX:.65});
export function layoutChoices(items,x,{bottom=CHOICE_REACH.bottom,top=CHOICE_REACH.top}={}){
 if(!Number.isFinite(x)||!(top>bottom))throw Error('Invalid hand choice bounds');
 // Optional empty space between choices stays inside the reachable band and
 // has no pickup target. Ordinary menus retain their equal cell spacing.
 const gaps=items.map((item,index)=>index<items.length-1?Math.max(0,item.gapAfter??0):0);
 const rows=items.length+gaps.reduce((sum,gap)=>sum+gap,0);
 const pitch=(top-bottom)/(rows+2);
 let row=0;
 return items.map((item,index)=>{
  const y=top-(1.5+row)*pitch;row+=1+gaps[index];
  return {...item,x,y,
   choiceHeight:pitch*(['start','hard','speed','planet','halloween','next'].includes(item.icon??item.id)?.92:.84),
   cellHeight:pitch,pickup:{radiusX:CHOICE_REACH.radiusX,radiusY:pitch*.46}};
 });
}
/** Rectangular horizontal tolerance preserves the full vertical cell width even
 * when the hand is off to one side. Resolve by vertical distance, never X. */
export function nearestChoice(items,point,target=item=>item){
 if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
 return items.filter(item=>!item.disabled).filter(item=>{
  const t=target(item),p=item.pickup;
  return Math.abs(point.x-t.x)<=p.radiusX&&Math.abs(point.y-t.y)<=p.radiusY;
 }).sort((a,b)=>Math.abs(point.y-target(a).y)-Math.abs(point.y-target(b).y))[0]??null;
}

/** Battle inventory reserves all three weapon rows in the same full arm arc.
 * Finite stock sorts ascending with stable ties; stones stay in the bottom
 * slot. Depleted rows hide their art without shrinking the scroll. */
export const BATTLE_EQUIPMENT=Object.freeze({objectWidth:1.15,countWidth:.45,countGap:.02,scrollWidth:1.8});
export function battleWeaponSlots(stock,x){
 const ordered=['spear','mace'].sort((a,b)=>(stock[a]>0?stock[a]:Infinity)-(stock[b]>0?stock[b]:Infinity));
 return layoutChoices([...ordered,'stone'].map(weapon=>({weapon,disabled:weapon!=='stone'&&stock[weapon]<=0})),x,MENU_REACH);
}
