import {battleWeaponSlots,nearestChoice,MENU_REACH} from './choice-layout.mjs';
import {RandomThrowDuel,firstZoneHit} from './random-throw-duel.mjs?v=20261107-hands2';
import {firstShieldHit} from './shield-collision.mjs';
import {ThrowGestures} from './throw-gestures.mjs';
import {Campaign,weaponDamage} from './shop.mjs';
import {LEVELS,TROLL_TIERS,HALLOWEEN_LEVELS,HALLOWEEN_TIERS,trollDamage} from './game-levels.mjs';

/** Strict turn lifecycle: player pickup/flight -> one surviving troll pickup/wind-up,
 * enemy projectile flight and recovery -> fresh player pickup. Misses consume a turn too.
 * Lethal player hits skip retaliation and run a one-second fall/fade before
 * advancing the level roster or declaring victory. Camera resets only clear
 * pending pickup; they never skip turns, heal fighters or revive a result.
 */
export const GAME_CONFIG=Object.freeze({heroHealth:100,stonePickupOffset:1.3,pickupSeconds:.7,windupSeconds:1.9,
  recoverySeconds:.65,deathSeconds:1,gravity:5.5,mudSpeed:6.5,mudRadius:.20,weaponPickupRadiusX:.65,weaponPickupRadiusY:.19});
export class TurnGame {
  constructor({random=Math.random,levels=LEVELS,tiers=TROLL_TIERS,heroSide=null}={}){
    this.random=random;this.baseLevels=levels;this.baseTiers=tiers;
    this.levels=levels;this.tiers=tiers;this.world='kingdom';this.worldsUnlocked=false;
    this.playerShot=new RandomThrowDuel({random,config:{
      aimHeight:1.65,heightSpread:3,uniformHeight:true,rockRadius:.15,originInfluence:.1,maxOriginOffset:.15}});
    const pickupArea={rectangularPickup:true,grabRadiusX:GAME_CONFIG.weaponPickupRadiusX,grabRadiusY:GAME_CONFIG.weaponPickupRadiusY};
    Object.assign(this.playerShot.gestures.config,pickupArea);
    this.weaponPickup=new ThrowGestures(pickupArea);this.pickupFocus=null;this.pickupBlocked=false;this.pendingWeapon=null;this.previousWeaponInput=null;
    this.campaign=new Campaign();this.prepareLevelSide(heroSide);this.heroHealth=GAME_CONFIG.heroHealth;this.phase='menu';this.elapsed=0;this.phaseElapsed=0;this.trackingPaused=false;
    this.enemyStarted=0;this.enemyIndex=0;this.events=[];this.eventId=0;this.paused=false;
    this.mud={active:false,position:{x:0,y:0},velocity:{x:0,y:0},age:0};
  }
  // Roll once before Start or the inter-level shop. Entering battle, browsing
  // submenus and advancing to another troll all keep the prepared side.
  prepareLevelSide(side=null){
    this.heroSide=side??(this.random()<.5?'left':'right');
    if(!['left','right'].includes(this.heroSide))throw Error('Unknown side');
    this.direction=this.heroSide==='left'?1:-1;
    this.heroX=-2.6*this.direction;
    this.enemyX=-this.heroX;
    this.throwingSide=this.direction===1?'L':'R';
    this.shieldSide=this.direction===1?'R':'L';
    const shot=this.playerShot;
    shot.config.targetX=this.enemyX;
    shot.config.direction=this.direction;
    shot.gestures.config.direction=this.weaponPickup.config.direction=this.direction;
    this.setMode(this.mode??'turns');

    this.resetInput();
    shot.reset();
  }
  get heroHealth(){return this.campaign.activeWarrior.health;}
  set heroHealth(value){this.campaign.activeWarrior.health=value;}
  get heroMaxHealth(){return this.campaign.maxHealth;}
  // Only a final kingdom victory carries this run into the town portal.
  get clearedKingdom(){
    return this.world==='kingdom'&&this.phase==='victory'&&this.level===this.baseLevels.at(-1);
  }
  newCampaign(mode='turns'){
    this.world='kingdom';this.worldsUnlocked=false;
    this.levels=this.baseLevels;this.tiers=this.baseTiers;
    this.campaign=new Campaign();this.setMode(mode);
  }
  returnToTown(){
    if(this.clearedKingdom){
      // The last boss bypasses the ordinary reward shop.
      this.campaign.recoverFallen();
      this.worldsUnlocked=true;
    }
    else{this.newCampaign();this.startLevel(1);}
    this.showLevels();
  }
  enterHalloween(){
    if(!this.worldsUnlocked||this.phase!=='menu')throw Error('Halloween is locked');
    this.selectWorld('halloween');
  }
  selectWorld(world){
    const halloween=world==='halloween';
    this.worldsUnlocked=false;this.world=world;
    this.levels=halloween?HALLOWEEN_LEVELS:this.baseLevels;
    this.tiers=halloween?HALLOWEEN_TIERS:this.baseTiers;
    this.level=null;this.campaign.halloween=halloween;
  }
  // Debug bypasses the portal and market, keeping combat rules and the army.
  get debugWorlds(){return {kingdom:this.baseLevels,halloween:HALLOWEEN_LEVELS};}
  startDebugLevel(world,id){
    const worlds=this.debugWorlds;
    if(!Object.hasOwn(worlds,world)||!worlds[world].some(level=>level.id===id))throw Error('Unknown debug level');
    if(!this.campaign.livingWarriors.length)this.newCampaign(this.mode);
    this.selectWorld(world);
    this.startLevel(id);
    this.configurePickup();
  }
  get equipmentSelectionAvailable(){
    return this.phase==='player'&&(this.realTime||['waiting','held'].includes(this.playerShot.state));
  }
  get hasSwitchableReserve(){
    return this.campaign.usesHardRules&&this.campaign.livingWarriors.length>1;
  }
  switchWarrior(id){
    if(!this.equipmentSelectionAvailable||!this.hasSwitchableReserve)return false;
    if(id===this.campaign.activeWarriorId||!this.campaign.livingWarriors.some(w=>w.id===id))return false;
    this.campaign.activeWarriorId=id;
    this.configurePickup(this.playerShot.state==='flying');
    this.resetInput();
    return true;
  }
  configurePickup(keepFlight=false){
    const magic=this.campaign.yogi;
    const {x,y}=magic?{x:this.heroX-this.direction*1.45,y:2.35}
      :this.weaponSlots().find(item=>item.weapon===this.campaign.peek());
    this.playerShot.spawn={x,y};
    Object.assign(this.playerShot.gestures.config,magic
      ?{grabRadiusX:.45,grabRadiusY:.85,grabHoldMs:150,grabDelayUntil:0}
      :{grabRadiusX:GAME_CONFIG.weaponPickupRadiusX,grabRadiusY:GAME_CONFIG.weaponPickupRadiusY,grabHoldMs:350,grabDelayUntil:0});
    if(!keepFlight)this.playerShot.reset();
  }
  // A world changes the opponents, never the selected combat rules.
  setMode(mode){
    if(!['turns','hard','speed','normal-speed'].includes(mode))throw Error('Unknown game mode');
    this.mode=mode;
    this.configurePickup();
    this.campaign.usesHardRules=mode==='hard'||mode==='speed';
    this.playerShot.config.gestureWeight=this.realTime?.8:0;
    this.playerShot.config.immediatePickup=this.realTime;
    this.playerShot.config.respawnMs=this.realTime?800:700;
    this.playerShot.config.launchOrigin=this.realTime?null:{x:this.heroX+.8*this.direction,y:2.25};
  }
  get realTime(){return this.mode==='speed'||this.mode==='normal-speed';}
  get enemyPhase(){return this.realTime?this.speedEnemyPhase:this.phase;}
  get enemyPhaseElapsed(){return this.realTime?this.speedEnemyElapsed:this.phaseElapsed;}
  get terminal(){return ['victory','defeat'].includes(this.phase);}
  // Tracking recovery is independent of camera-off/manual pause: clearing one
  // reason must never resume a game that is still paused for another reason.
  get isPaused(){return this.paused||this.trackingPaused;}
  get enemyAnimationTime(){return ['enemy-windup','enemy-flight','enemy-recovery'].includes(this.enemyPhase)?this.elapsed-this.enemyStarted:0;}
  get deathProgress(){return this.phase==='enemy-dying'?Math.min(1,this.phaseElapsed/GAME_CONFIG.deathSeconds):this.phase==='victory'?1:0;}
  changePhase(phase){
    if(this.realTime){
      if(['enemy-pickup','enemy-windup','enemy-flight','enemy-recovery'].includes(phase)){
        this.speedEnemyPhase=phase;this.speedEnemyElapsed=0;return;
      }
      if(phase==='player-flight')return;
      if(['defeat','victory','menu'].includes(phase))this.mud.active=false;
    }
    this.clearWeaponPickup();this.pickupFocus=null;this.pickupBlocked=false;this.previousWeaponInput=null;this.phase=phase;this.phaseElapsed=0;this.playerShot.gestures.reset();}
  loadEnemy(){
    this.tier=this.tiers[this.level.trolls[this.enemyIndex]];
    this.enemyThrows=0;this.enemyStock={...(this.tier.stock??{})};this.mud.weapon=undefined;
    this.playerShot.config.health=this.tier.health;this.playerShot.restart();this.mud.active=false;this.speedEnemyPhase='enemy-pickup';this.speedEnemyElapsed=0;
  }
  get nextLevel(){return this.levels[this.levels.indexOf(this.level)+1];}
  startLevel(id){
    const level=this.levels.find(l=>l.id===id);
    if(!level||!level.trolls.length||level.trolls.some(t=>!this.tiers[t]))throw Error('Unknown level or troll tier');
    this.level=level;this.enemyIndex=0;
    this.spell=this.world==='halloween'?this.campaign.nextSpell:null;
    this.campaign.nextSpell=null;
    this.wardHits=this.spell==='ward'?4:0;
    if(this.world==='kingdom'){
      const first=this.campaign.livingWarriors[0];if(first)this.campaign.activeWarriorId=first.id;
    }
    if(this.world==='halloween')this.configurePickup();
    if(!this.campaign.usesHardRules)this.playerShot.config.gestureInfluence=Math.min(.5,Math.max(1,level.id)*.1);
    this.elapsed=0;this.events=[];this.paused=false;this.loadEnemy();this.changePhase('player');
  }
  showLevels(){this.mud.active=false;this.playerShot.gestures.reset();this.events=[];this.changePhase('menu');}
  weaponSlots(){return this.campaign.yogi?[]:battleWeaponSlots(this.campaign.stock,this.heroX-GAME_CONFIG.stonePickupOffset*this.direction);}
  weaponChoices(){return this.weaponSlots().filter(item=>!item.disabled);}

  // Keep the old weapon and its throw evidence until a full fresh pickup completes.
  // Throw detection wins over replacement; inward motion clears pickup evidence.
  clearWeaponPickup(){this.weaponPickup.reset();this.pendingWeapon=null;}
  chooseWeapon(grip,point,now){
    const shot=this.playerShot,previous=this.previousWeaponInput;
    this.previousWeaponInput=point?{...point,time:now}:null;
    this.pickupFocus=null;this.pickupBlocked=false;
    if(!grip||!point){this.clearWeaponPickup();return;}
    const c=shot.gestures.config;
    c.grabDelayUntil=this.realTime?shot.pickupReadyAt??0:0;
    const movingInward=previous&&now>previous.time&&now-previous.time<=c.maxGapMs&&
      (point.x-previous.x)*this.direction>.005;
    const item=nearestChoice(this.weaponChoices(),grip);
    if(item){const area={grabRadiusX:item.pickup.radiusX,grabRadiusY:item.pickup.radiusY};Object.assign(shot.gestures.config,area);Object.assign(this.weaponPickup.config,area);}

    this.pickupFocus=item?.weapon??null;
    if(shot.state==='held'&&movingInward){this.pickupBlocked=Boolean(item&&item.weapon!==this.campaign.equipped);this.clearWeaponPickup();return;}
    if(shot.state==='waiting'){
      this.clearWeaponPickup();
      if(item&&this.campaign.equipped!==item.weapon){this.campaign.select(item.weapon);shot.spawn={x:item.x,y:item.y};shot.reset();}
      if(item)shot.spawn={x:item.x,y:item.y};
      return;
    }
    if(shot.state!=='held'||!item||item.weapon===this.campaign.equipped){this.clearWeaponPickup();return;}
    if(this.pendingWeapon!==item.weapon){this.clearWeaponPickup();this.pendingWeapon=item.weapon;}
    const event=this.weaponPickup.update(point,now,item,grip);
    if(event?.type==='grab'){
      this.campaign.select(item.weapon);shot.spawn={x:item.x,y:item.y};shot.reset();
      shot.state='held';shot.gestures.held=true;shot.gestures.point={...point};shot.gestures.lastTime=now;
      shot.gestures.samples=[{...point,time:now}];shot.position={...grip};this.clearWeaponPickup();
    }
  }
  resetInput(){this.clearWeaponPickup();this.pickupFocus=null;this.pickupBlocked=false;this.previousWeaponInput=null;if(this.phase==='player'&&this.playerShot.state!=='flying')this.playerShot.reset();else this.playerShot.gestures.reset();}
  input(point,now,grip){
    if(this.isPaused||this.phase!=='player'||this.playerShot.state==='flying')return;
    const wasHeld=this.playerShot.state==='held';
    if(this.campaign.yogi)this.playerShot.gestures.config.grabDelayUntil=this.realTime?this.playerShot.pickupReadyAt??0:0;
    else if(!wasHeld)this.chooseWeapon(grip,point,now);
    // Read the active hero before each release so a reserve uses its own accuracy.
    if(this.campaign.usesHardRules)this.playerShot.config.gestureInfluence=this.campaign.activeWarrior.level/10;
    this.playerShot.input(point,now,grip);
    if(this.playerShot.state==='flying'&&wasHeld){
      this.clearWeaponPickup();
      this.activeWeapon=this.campaign.use();this.playerShot.config.damage=Object.fromEntries(['head','torso','legs','miss'].map(z=>[z,this.attackDamage(z)]));
      this.changePhase('player-flight');
    }else if(wasHeld&&!this.campaign.yogi)this.chooseWeapon(grip,point,now);
  }
  attackDamage(zone){
    const base=weaponDamage(this.activeWeapon,zone);
    return this.spell==='tome'?Math.round(base*115/100):base;
  }
  // Both combat clocks resolve each shot exactly once, including overkill.
  resolvePlayerImpact(now){
    const hit=this.playerShot.lastImpact;
    let orb=0;
    if(hit.health===0){
      const level=this.tier.level??this.level.trolls[this.enemyIndex];
      for(let i=0;i<level;i++)if(this.random()<.30)orb++;
    }
    this.campaign.orbs+=orb;
    if(this.spell==='ruby'&&hit.damage>0&&this.heroHealth>0)this.heroHealth=Math.min(this.heroMaxHealth,this.heroHealth+10);
    this.emit(orb?{...hit,orb}:hit,'troll',now);
  }
  emit(impact,target,now){
    this.events.push({...impact,id:++this.eventId,target,time:now});
  }
  takeEvents(){return this.events.splice(0);}
  // Only release advances a cycle or spends stock, even when the shot misses.
  get enemyWeapon(){
    const tier=this.tier;
    if(tier?.cycle)return tier.cycle[this.enemyThrows%tier.cycle.length];
    if(this.enemyStock?.shuriken>0)return 'shuriken';
    if(this.enemyStock?.branch>0)return 'branch';
    if(this.enemyStock?.stone>0)return 'stone';
    return tier?.fallback??tier?.weapon??'mud';
  }
  launchMud(grip){
    const weapon=this.enemyWeapon;
    this.enemyThrows++;
    if(this.enemyStock[weapon]>0)this.enemyStock[weapon]--;

    const start={x:grip.x,y:grip.y},speed=GAME_CONFIG.mudSpeed*(1+(this.random()*2-1)*.09);
    const aimY=1.65+(this.random()*2-1)*3;
    const time=Math.max(.3,Math.abs(start.x-this.heroX)/GAME_CONFIG.mudSpeed);
    this.mud={active:true,weapon,position:start,velocity:{x:-this.direction*speed,y:(aimY-start.y+.5*GAME_CONFIG.gravity*time*time)/time},age:0};
    this.changePhase('enemy-flight');
  }
  resolveMud(zone,point,now){
    const weapon=this.mud.weapon??this.enemyWeapon;
    const rawDamage=trollDamage(weapon,zone,this.tier,this.campaign.armor[zone]);
    let damage=this.campaign.damageAfterArmor(zone,rawDamage,this.mud.shielded);
    if(damage>0&&this.wardHits>0){damage=Math.ceil(damage/2);this.wardHits--;}
    this.heroHealth=Math.max(0,this.heroHealth-damage);this.mud.active=false;
    this.emit({zone:this.mud.shielded?'shield':zone,...(this.mud.shielded?{damageZone:zone}:{}),damage,point:{...point},direction:-this.direction,health:this.heroHealth,shielded:Boolean(this.mud.shielded)},'hero',now);
    // Living reserves take over on a lethal hit; the current troll keeps its HP.
    if(this.heroHealth<=0){
      const reserve=this.campaign.livingWarriors.find(w=>w.id!==this.campaign.activeWarriorId);
      if(reserve){
        if(this.campaign.usesHardRules)this.campaign.warriors=this.campaign.warriors.filter(w=>w.id!==this.campaign.activeWarriorId);
        this.campaign.activeWarriorId=reserve.id;this.configurePickup(this.realTime&&this.playerShot.state==='flying');this.changePhase('enemy-recovery');return;}
    }
    if(this.heroHealth>0)this.changePhase('enemy-recovery');
    else this.changePhase(this.realTime&&this.playerShot.state==='flying'?'hero-dying':'defeat');
  }
  stepMud(dt,now,zones,shieldZone=null){
    let remaining=dt;
    while(remaining>1e-9&&this.mud.active){
      const h=Math.min(remaining,1/120),a=this.mud.position,v=this.mud.velocity;
      const b={x:a.x+v.x*h,y:a.y+v.y*h-.5*GAME_CONFIG.gravity*h*h};
      const radius=(this.mud.weapon??this.enemyWeapon)==='mud'?GAME_CONFIG.mudRadius:.15;
      const hit=firstZoneHit(a,b,zones,radius);
      // Interception must precede body and ground contact; retain it for this shot.
      const block=this.campaign.shield&&!this.mud.shielded&&shieldZone?firstShieldHit(a,b,shieldZone,radius):null;
      const ground=b.y<=.13?(a.y<=.13?0:(a.y-.13)/(a.y-b.y)):Infinity;
      if(block&&block.t<=ground&&(!hit||block.t<=hit.t)){
        this.mud.shielded=true;this.mud.position=block.position;
        const zone=zones.reduce((nearest,z)=>!nearest||Math.abs(z.y-block.point.y)<Math.abs(nearest.y-block.point.y)?z:nearest,null)?.zone??'torso';
        this.resolveMud(zone,block.point,now);
      }else if(hit&&hit.t<=ground){
        this.mud.shielded=Boolean(this.campaign.shield&&hit.shielded);
        this.mud.position=hit.position;this.resolveMud(hit.zone,hit.point,now);
      }
      else if(ground<=1){this.mud.position={x:a.x+(b.x-a.x)*ground,y:.13};this.resolveMud('miss',this.mud.position,now);}
      else{this.mud.position=b;this.mud.velocity.y-=GAME_CONFIG.gravity*h;}
      this.mud.age+=h;remaining-=h;
      if(this.mud.active&&(this.mud.age>=5||(this.mud.position.x-this.heroX)*-this.direction>3))this.resolveMud('miss',this.mud.position,now);
    }
  }
  step(dt,now,{trollZones=[],heroZones=[],shieldZone=null,enemyGrip=()=>({x:2.6,y:2})}={}){
    if(this.isPaused||this.phase==='menu'||this.terminal||!Number.isFinite(dt)||dt<=0)return;
    dt=Math.min(dt,.1);this.elapsed+=dt;this.phaseElapsed+=dt;
    if(this.phase==='hero-dying'){
      const previous=this.playerShot.lastImpact;
      this.playerShot.step(dt,now,trollZones);
      if(this.playerShot.lastImpact!==previous)this.resolvePlayerImpact(now);
      if(this.playerShot.state!=='flying')this.changePhase('defeat');
      return;
    }
    if(this.realTime&&this.phase==='player'){
      const previous=this.playerShot.lastImpact;
      this.playerShot.step(dt,now,trollZones);
      if(this.playerShot.lastImpact!==previous){
        this.resolvePlayerImpact(now);
        if(this.playerShot.health<=0){this.changePhase('enemy-dying');return;}
      }
      this.speedEnemyElapsed+=dt;
      const phase=this.enemyPhase,t=this.enemyPhaseElapsed;
      if(phase==='enemy-pickup'&&t>=GAME_CONFIG.pickupSeconds){this.enemyStarted=this.elapsed;this.changePhase('enemy-windup');}
      else if(phase==='enemy-windup'&&t>=GAME_CONFIG.windupSeconds)this.launchMud(enemyGrip());
      else if(phase==='enemy-flight')this.stepMud(dt,now,heroZones,shieldZone);
      else if(phase==='enemy-recovery'&&t>=GAME_CONFIG.recoverySeconds)this.changePhase('enemy-pickup');
    }else if(this.phase==='player-flight'){
      const previous=this.playerShot.lastImpact;
      this.playerShot.step(dt,now,trollZones);
      if(this.playerShot.lastImpact!==previous){
        this.resolvePlayerImpact(now);
        if(this.playerShot.health<=0)this.changePhase('enemy-dying');
        else this.changePhase('enemy-pickup');
      }
    }else if(this.phase==='enemy-pickup'&&this.phaseElapsed>=GAME_CONFIG.pickupSeconds){this.enemyStarted=this.elapsed;this.changePhase('enemy-windup');}
    else if(this.phase==='enemy-windup'&&this.phaseElapsed>=GAME_CONFIG.windupSeconds)this.launchMud(enemyGrip());
    else if(this.phase==='enemy-flight')this.stepMud(dt,now,heroZones,shieldZone);
    else if(this.phase==='enemy-recovery'&&this.phaseElapsed>=GAME_CONFIG.recoverySeconds){
      this.playerShot.reset();this.changePhase('player');
    }else if(this.phase==='enemy-dying'){
      if(this.realTime&&this.mud.active)this.stepMud(dt,now,heroZones,shieldZone);
      if(this.phase!=='enemy-dying'||(this.realTime&&this.mud.active)||this.phaseElapsed<GAME_CONFIG.deathSeconds)return;
      if(this.enemyIndex+1<this.level.trolls.length){this.enemyIndex++;this.loadEnemy();this.changePhase('player');}
      else this.changePhase('victory');
    }
  }
}
