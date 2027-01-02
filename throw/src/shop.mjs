/** Prices are per projectile; stones are unlimited. A miss always deals zero. */
export const WEAPONS=Object.freeze({stone:{name:'Stone',price:0},spear:{name:'Spear',price:2},mace:{name:'Spiked ball',price:3}});
/** Spiked balls deal 100/70/40 HP to head/torso/legs; misses deal zero. */
export function weaponDamage(weapon,zone){
 if(weapon==='spikedOrb')return {head:150,torso:140,legs:60}[zone]??0;
 if(weapon==='mace'||weapon==='orb')return {head:100,torso:70,legs:40}[zone]??0;
 const base={head:5,torso:3,legs:1,miss:0}[zone]??0;
 return 10*(!base?0:weapon==='spear'?Math.ceil(base*1.5):base);
}
export function quantities(coins,price){
 const max=Math.floor(coins/price);
 return [...new Set([1,3,10,...(max>0?[max]:[])])].sort((a,b)=>a-b).filter(count=>count<=max).map(count=>({count,all:count===max,affordable:true}));
}
export const MAX_HEALTH=100;
const VICTORY_HEAL=30;
export const WARRIOR_PRICE=40;
export const WARRIOR_HEALTH=Object.freeze({1:100,2:200,3:400,4:800});
export const HARD_WARRIOR_HEALTH=Object.freeze({1:100,2:150,3:200,4:250});
export const MEDKIT=Object.freeze({price:1,healing:10});
/** Spend 1, 3, 5 coins or the wallet/health-limited maximum, sorted without duplicates.
 * The last coin may restore fewer than 10 HP; no purchase exceeds full health. */
export function medkitQuantities(coins,health,maxHealth=MAX_HEALTH){
 const max=Math.min(Math.floor(coins/MEDKIT.price),Math.ceil(Math.max(0,maxHealth-health)/MEDKIT.healing));
 return [...new Set([1,3,5,max])].filter(count=>count>0&&count<=max).sort((a,b)=>a-b)
  .map(count=>({count,price:count*MEDKIT.price,healing:Math.min(count*MEDKIT.healing,maxHealth-health)}));
}
export const SHIELD=Object.freeze({price:15,rx:.12,ry:.32});
export const ARMOR=Object.freeze({head:{price:10,reduction:10},torso:{price:20,reduction:10},legs:{price:10,reduction:5}});
export const MAGIC={
 tome:{name:'Spellbook',cost:3,effect:'+15% damage'},
 ward:{name:'Moon Ward',cost:4,effect:'Half damage · 4 hits'},
 ruby:{name:'Life Ruby',cost:5,effect:'+10 HP per hit'}
};

/** Armor is permanent, bought once per zone, and leaves at least one HP of damage on a hit.
 * Medkits heal immediately, capped at the active warrior’s maximum; full health cannot spend coins. */
export const SHADOW_YOGI_COST=5;

export class Campaign {
 orbs=0;
 nextSpell=null;
 get shadowUpgradeTarget(){return this.halloween?this.livingWarriors.find(w=>w.level===5):undefined;}
 upgradeShadowYogi(){
  const warrior=this.shadowUpgradeTarget;
  if(!warrior||this.orbs<SHADOW_YOGI_COST)return false;
  this.orbs-=SHADOW_YOGI_COST;
  warrior.level=6;
  warrior.health=this.warriorHealth[6];
  return true;
 }
 buyMagic(id){
  if(!this.halloween||this.nextSpell||!Object.hasOwn(MAGIC,id)||this.orbs<MAGIC[id].cost)return false;
  this.orbs-=MAGIC[id].cost;this.nextSpell=id;return true;
 }
 constructor(){this.halloween=false;this.usesHardRules=false;this.shield=false;this.armor={head:false,torso:false,legs:false};this.coins=0;this.stock={spear:0,mace:0};this.equipped='stone';this.completed=new Set();this.warriors=[{id:1,level:1,health:100,primary:true}];this.activeWarriorId=1;this.nextWarriorId=2;}
 get activeWarrior(){return this.warriors.find(w=>w.id===this.activeWarriorId);}
 /** Purchased warriors fight in purchase order, then the primary warrior. */
 get livingWarriors(){return this.warriors.filter(w=>w.health>0).sort((a,b)=>Number(Boolean(a.primary))-Number(Boolean(b.primary)));}
 get yogi(){return this.activeWarrior.level>=5;}
 get warriorHealth(){
  const base=this.usesHardRules?HARD_WARRIOR_HEALTH:WARRIOR_HEALTH;
  return this.halloween||this.warriors.some(w=>w.level>=5)?{...base,5:900,6:1800}:base;
 }
 get maxHealth(){return this.warriorHealth[this.activeWarrior.level];}
 buyWarrior(){if(this.coins<WARRIOR_PRICE)return false;this.coins-=WARRIOR_PRICE;const warrior={id:this.nextWarriorId++,level:1,health:100,primary:false};this.warriors.push(warrior);return warrior;}
 /** Hard and Speed add the two levels, up to level 4. Turns advances
  * equal-level pairs by one. Every successful merge restores full health. */
 mergeLevel(target,donor){
  if(!target||!donor||target.id===donor.id||target.health<=0||donor.health<=0)return null;
  // Halloween upgrades use equal pairs even in additive modes.
  if(this.halloween&&target.level===5&&donor.level===5)return 6;
  if(this.halloween&&target.level===4&&donor.level===4)return 5;
  if(this.usesHardRules){
   const level=target.level+donor.level;
   return HARD_WARRIOR_HEALTH[level]!==undefined?level:null;
  }
  return [1,2,3].includes(target.level)&&target.level===donor.level?target.level+1:null;
 }
 /** The target keeps its ID and inherits the donor's active or primary role. */
 mergeWarriors(targetId,donorId){
  const target=this.warriors.find(w=>w.id===targetId),donor=this.warriors.find(w=>w.id===donorId);
  const level=this.mergeLevel(target,donor);
  if(level===null)return false;
  target.level=level;target.health=this.warriorHealth[level];target.primary=Boolean(target.primary||donor.primary);this.warriors=this.warriors.filter(w=>w!==donor);
  if(this.activeWarriorId===donorId)this.activeWarriorId=targetId;return true;
 }
 // A knockout lasts for the entire level. Only a victory restores the
 // fallen roster, keeping IDs, levels, primary status and purchase order.
 recoverFallen(){
  if(this.usesHardRules)return;
  for(const warrior of this.warriors){
   if(warrior.health===0)warrior.health=Math.min(VICTORY_HEAL,this.warriorHealth[warrior.level]);
  }
 }
 reward(level,health){
  const key=this.halloween?'halloween-'+level:level;
  if(this.completed.has(key))return health;
  this.completed.add(key);
  this.coins+=(level===1?30:level===2?50:level===3?100:[6,7,8].includes(level)?200:level===4||level===5?120:6);
  this.recoverFallen();
  return Math.min(this.maxHealth,health+VICTORY_HEAL);
 }
 armorOffer(zone){const item=ARMOR[zone],tier=Number(this.armor[zone]||0)+1;return item&&tier<=2?{tier,price:item.price*tier,reduction:item.reduction}:null;}
 /** Upgrade each zone in order: wood at base price, then metal at twice base price. */
 buyArmor(zone,tier=1){const offer=this.armorOffer(zone);if(!offer||offer.tier!==tier||this.coins<offer.price)return false;this.coins-=offer.price;this.armor[zone]=tier===1?true:2;return true;}
 buyShield(){if(this.shield||this.coins<SHIELD.price)return false;this.coins-=SHIELD.price;this.shield=true;return true;}
 damageAfterArmor(zone,damage,shielded=false){
  if(damage<=0)return 0;
  if(shielded&&this.shield)damage=Math.ceil(damage/2);
  const remaining=Math.max(1,damage-(this.armor[zone]?ARMOR[zone].reduction:0));
  // Metal keeps the wood subtraction, then halves the remainder, rounding damage up.
  return this.armor[zone]===2?Math.ceil(remaining/2):remaining;
 }
 buyMedkit(health,count=1){if(!Number.isInteger(count)||!medkitQuantities(this.coins,health,this.maxHealth).some(q=>q.count===count))return health;this.coins-=count*MEDKIT.price;return Math.min(this.maxHealth,health+count*MEDKIT.healing);}
 buy(weapon,count){if(this.halloween)return false;const item=WEAPONS[weapon];if(!item?.price||!Number.isInteger(count)||count<=0||item.price*count>this.coins)return false;
  this.coins-=item.price*count;this.stock[weapon]+=count;this.equipped=weapon;return true;}
 select(weapon){if(weapon==='stone'||this.stock[weapon]>0){this.equipped=weapon;return true;}return false;}
 peek(){if(this.yogi)return this.activeWarrior.level===6?'spikedOrb':'orb';if(this.equipped==='stone')return 'stone';return this.stock[this.equipped]>0?this.equipped:'stone';}
 use(){const weapon=this.peek();if(weapon!=='stone'&&weapon!=='orb'&&weapon!=='spikedOrb')this.stock[weapon]--;return weapon;}
}
