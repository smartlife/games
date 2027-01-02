import {weaponDamage} from './shop.mjs';

const mudDamage=Object.freeze({head:30,torso:20,legs:10,miss:0});

export function trollDamage(weapon,zone,tier,armor=false){
  // Trap vulnerability is local to the struck zone, before shield and armor.
  if(weapon==='trap'){
    const multiplier=armor===2?1:armor?1.5:2;
    return multiplier*trollDamage('bone',zone,tier);
  }
  if(weapon==='mud')return tier.damage[zone]??0;
  if(weapon==='shuriken')return 1.5*weaponDamage('spear',zone);
  return weaponDamage(['branch','bone'].includes(weapon)?'spear':'stone',zone);
}

export const TROLL_TIERS=Object.freeze({
  1:Object.freeze({health:100,weapon:'mud',damage:mudDamage}),
  2:Object.freeze({health:200,weapon:'stone',damage:Object.freeze(Object.fromEntries(['head','torso','legs','miss'].map(zone=>[zone,weaponDamage('stone',zone)])))}),
  3:Object.freeze({health:400,weapon:'branch',stock:Object.freeze({branch:5,stone:5}),fallback:'mud',damage:mudDamage}),
  4:Object.freeze({health:800,weapon:'branch',cycle:Object.freeze(['branch','stone'])}),
  5:Object.freeze({health:1600,weapon:'shuriken',stock:Object.freeze({shuriken:5}),fallback:'branch'})
});
export const LEVELS=Object.freeze([
  Object.freeze({id:1,name:'Level 1',trolls:Object.freeze([1])}),
  Object.freeze({id:2,name:'Level 2',trolls:Object.freeze([1,1])}),
  Object.freeze({id:3,name:'Level 3',trolls:Object.freeze([1,1,1,1])}),
  Object.freeze({id:4,name:'Level 4',trolls:Object.freeze([1,1,1,1,1,1])}),
  Object.freeze({id:5,name:'Level 5',trolls:Object.freeze([2,1,1])}),
  Object.freeze({id:6,name:'Level 6',trolls:Object.freeze([3,2,1])}),
  Object.freeze({id:7,name:'Level 7',trolls:Object.freeze([3,3,3])}),
  Object.freeze({id:8,name:'Level 8',trolls:Object.freeze([1,2,3,4])}),
  Object.freeze({id:9,name:'Level 9',trolls:Object.freeze([5])})
]);

// The second night starts with the crowned warden and ends with a regular one.
export const HALLOWEEN_LEVELS=[
  {id:1,name:'Harvest Moon',trolls:['warden']},
  {id:2,name:'Midnight Crown',trolls:['crowned','warden']}
];
export const HALLOWEEN_TIERS={
  warden:{level:1,health:900,weapon:'bone'},
  crowned:{level:2,health:1800,weapon:'trap'}
};
