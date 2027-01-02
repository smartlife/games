import * as T from 'three';

const ball=new T.SphereGeometry(1,20,14);
const paint=color=>new T.MeshStandardMaterial({color,roughness:.62});
const glow=color=>new T.MeshBasicMaterial({color});
function part(parent,geometry,material,x,y,z){
  const mesh=new T.Mesh(geometry,material);
  parent.add(mesh);mesh.position.set(x,y,z);
  return mesh;
}
function oval(parent,m,x,y,z,w,h,d){
  const mesh=part(parent,ball,m,x,y,z);mesh.scale.set(w,h,d);return mesh;
}
// A violet crescent on each side frames the warden's glowing green eye.
export function createTrap(){
  const trap=new T.Group();
  trap.name='MoonTrap';
  const iron=paint(0x332451),rim=paint(0xaea7df),eye=glow(0x72ffba);
  oval(trap,iron,0,0,0,.145,.11,.065);
  oval(trap,eye,0,0,.061,.091,.056,.022);
  oval(trap,iron,0,0,.083,.018,.05,.008);
  for(const side of [-1,1]){
    const jaw=new T.Group();
    trap.add(jaw);jaw.rotation.z=side===1?0:Math.PI;
    const arc=part(jaw,new T.TorusGeometry(.31,.047,8,32,Math.PI),iron,0,0,0);
    arc.scale.y=.66;
    const trim=part(jaw,new T.TorusGeometry(.31,.014,6,32,Math.PI),rim,0,0,.043);
    trim.scale.y=.66;
    for(let i=-2;i<=2;i++){
      const x=i*.104;
      const fang=part(jaw,new T.ConeGeometry(.052,.102,4),rim,x,.204*Math.sqrt(1-(x/.31)**2)-.06,.009);
      fang.rotation.z=Math.PI-x*2;
    }
    oval(jaw,eye,.31,0,.054,.036,.036,.02);
  }
  return trap;
}
export function createBone(){
  const bone=new T.Group(),ivory=paint(0xffefce);
  oval(bone,ivory,0,0,0,.31,.06,.06);
  for(const sign of [-1,1])for(const y of [-.055,.055])
    oval(bone,ivory,sign*.26,y,0,.082,.081,.08);
  return bone;
}

// Use the same tier visibility switch as the other troll costumes.
export function addPumpkinWarden(trollBones,tier='warden'){
    const crowned=tier==='crowned';
    const mount=bone=>{
      const g=new T.Group();bone.add(g);g.userData.trollTier=tier;g.visible=false;return g;
    };
    const dark=paint(0x201639);
    const mask=mount(trollBones.Head),ember=glow(crowned?0x84ffbb:0xffed71),rind=paint(crowned?0x732ebb:0xe64c08);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      oval(mask,rind,.377*Math.sin(a),0,.34*Math.cos(a),.264,.553,.251);
    }
    if(crowned){
      const gold=paint(0xffb526);
      hoop(mask,gold,.48,.37,.052);
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4,x=Math.sin(angle),z=Math.cos(angle);
        const peak=part(mask,new T.ConeGeometry(.143,i%2?.21:.31,4),gold,x*.38,.59,z*.38);
        peak.rotation.y=angle;
        oval(mask,ember,x*.413,.485,z*.413,.04,.053,.04);
      }
      for(const side of ['L','R']){
        const shoulder=mount(trollBones['UpperArm.'+side]);
        oval(shoulder,dark,0,-.026,0,.37,.24,.37);
        hoop(shoulder,gold,-.105,.35,.031);
        oval(shoulder,ember,0,-.015,.36,.055,.073,.028);
      }
    }else oval(mask,paint(0x586029),0,.554,0,.083,.16,.083).rotation.z=-.31;
    const collar=mount(trollBones.Chest);
    oval(collar,dark,0,.29,0,.72,.181,.475);
    for(const s of [-1,1]){
      oval(collar,dark,s*.53,.408,-.09,.17,.34,.18).rotation.z=s*.53;
      oval(mask,dark,s*.234,.059,.548,.194,.117,.072).rotation.z=s*.46;
      oval(mask,ember,s*.234,.059,.605,.146,.065,.039).rotation.z=s*.46;
    }
    for(let i=-4;i<=4;i++){
      const y=-.226+i*i*.006,z=.595-i*i*.005;
      oval(mask,dark,i*.08,y,z,.077,.093,.043);
      oval(mask,ember,i*.08,y,z+.041,.046,i%2?.034:.062,.014);
    }
}
function hoop(parent,m,y,r,t){
  const mesh=part(parent,new T.TorusGeometry(r,t,8,40),m,0,y,0);
  mesh.rotation.x=Math.PI/2;return mesh;
}
export function createOrb(spiked=false){
  const orb=new T.Group();
  const steel=new T.MeshPhongMaterial({color:spiked?0x57535e:0x839bbd,specular:0xffffff,shininess:18});
  oval(orb,steel,0,0,0,.155,.155,.155);
  hoop(orb,glow(spiked?0xe70000:0x69fff8),0,.155,.009).rotation.y=.45;
  oval(orb,glow(0xffffff),-.056,.08,.117,.033,.023,.018);
  if(spiked){
    const thorn=new T.ConeGeometry(.047,.135,5);
    const up=new T.Vector3(0,1,0);
    for(const [x,y,z] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
      [1,1,1],[-1,1,1],[1,-1,-1],[-1,-1,-1]]){
      const direction=new T.Vector3(x,y,z).normalize();
      const spike=part(orb,thorn,steel,0,0,0);
      spike.position.copy(direction).multiplyScalar(.177);
      spike.quaternion.setFromUnitVectors(up,direction);
    }
  }
  return orb;
}
// The costume follows the live camera skeleton. The same folded joints
// supply collision ellipses, leaving open air below the floating feet.
export class Yogi {
  constructor(root,bones,shadow=false){
    this.shadow=shadow;
    const rest=Object.fromEntries(Object.entries(bones).map(([name,bone])=>[name,bone.quaternion.clone()]));
    this.rig={root,bones,rest};this.groups=[];
    const mount=bone=>{
      const g=new T.Group();bone.add(g);this.groups.push(g);g.visible=false;return g;
    };
    const skin=paint(shadow?0x252329:0xb85e39),hair=paint(shadow?0x100e13:0x251632),robe=paint(shadow?0x17151b:0xff7022),silk=paint(shadow?0x25212a:0x70258f);
    const gold=paint(shadow?0x48404b:0xffc04b),light=glow(shadow?0xff0000:0x91fffb);
    const b=bones,head=mount(b.Head),body=mount(b.Spine),hips=mount(b.Hips);
    oval(body,skin,0,.8,0,.19,.25,.18);
    oval(body,robe,0,.34,0,.48,.58,.33);
    oval(hips,silk,0,0,0,.47,.23,.35);
    oval(hips,gold,0,.12,0,.44,.055,.34);
    oval(body,silk,0,.39,.27,.135,.55,.08).rotation.z=-.79;
    for(let i=-6;i<=6;i++)oval(body,gold,i*.055,.44+i*i*.007,.36-i*i*.003,.04,.04,.04);
    oval(body,light,0,.39,.375,.065,.088,.05);
    oval(head,skin,0,0,0,.412,.46,.397);
    oval(head,hair,0,-.27,.16,.345,.29,.258);
    oval(head,hair,0,.26,-.04,.44,.26,.44);
    oval(head,hair,0,.49,-.04,.225,.18,.21);
    hoop(head,gold,.405,.206,.026);
    oval(head,skin,0,-.065,.39,.068,.08,.06);
    oval(head,light,0,.127,.388,.037,.077,.022);
    for(const side of ['L','R']){
      const s=side==='L'?-1:1;
      oval(head,skin,s*.411,-.04,0,.07,.113,.075);
      oval(head,gold,s*.418,-.16,.04,.038,.07,.036);
      oval(head,hair,s*.157,.05,.367,.117,.029,.025).rotation.z=s*.15;
      oval(head,light,s*.16,-.016,.37,.085,.017,.024);
      oval(head,hair,s*.106,-.155,.405,.142,.043,.043).rotation.z=-s*.22;
      const arm=mount(b['UpperArm.'+side]),fore=mount(b['Forearm.'+side]),hand=mount(b['Hand.'+side]);
      oval(arm,skin,s*.055,-.29,0,.152,.379,.151);
      oval(body,robe,s*.413,.663,0,.221,.147,.168);
      oval(arm,robe,0,-.077,0,.217,.215,.229);
      oval(fore,skin,s*.036,-.22,.04,.126,.314,.125);
      for(const y of [-.32,-.39])hoop(fore,gold,y,.117,.024).position.set(s*.05,y,.077);
      oval(hand,skin,0,-.07,0,.119,.17,.088);
      oval(hand,skin,-s*.093,-.047,.058,.05,.09,.048);
      oval(mount(b['UpperLeg.'+side]),silk,0,-.27,0,.226,.452,.216);
      const shin=mount(b['LowerLeg.'+side]);
      oval(shin,silk,0,-.23,0,.18,.387,.185);
      hoop(shin,gold,-.45,.14,.022);
      oval(mount(b['Foot.'+side]),skin,0,-.05,.14,.127,.114,.248);
    }
    if(shadow){
      const cone=new T.ConeGeometry(.09,.29,5);
      for(const side of [-1,1]){
        part(body,cone,gold,side*.48,.77,0).rotation.z=-side*.47;
        part(head,cone,gold,side*.28,.34,-.08).rotation.z=-side*.34;
      }
      const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
      const c=canvas.getContext('2d'),gradient=c.createRadialGradient(32,32,3,32,32,31);
      gradient.addColorStop(0,'#100c17bb');gradient.addColorStop(.52,'#16111c77');gradient.addColorStop(1,'#16111c00');
      c.fillStyle=gradient;c.fillRect(0,0,64,64);
      const texture=new T.CanvasTexture(canvas);
      const smoke=mount(root);
      this.puffs=Array.from({length:13},()=>{
        const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false}));
        smoke.add(sprite);
        return sprite;
      });
    }
    this.aura=mount(root);
    this.orbs=Array.from({length:5},()=>{const orb=createOrb(shadow);this.aura.add(orb);return orb;});
    this.seal=mount(root);
    for(const r of [.75,.89])hoop(this.seal,light,0,r,.009);
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8;
      oval(this.seal,light,.81*Math.cos(a),0,.81*Math.sin(a),.023,.021,.023);
    }
    this.seal.rotation.x=.32;
  }
  pose(active,t){
    const b=this.rig.bones;
    if(!active&&!this.active)return;
    this.active=active;
    for(const g of this.groups)g.visible=active;
    for(const side of ['L','R']){
      const thigh=b['UpperLeg.'+side],shin=b['LowerLeg.'+side],foot=b['Foot.'+side];
      if(!active){
        for(const name of ['UpperLeg.','LowerLeg.','Foot.'])b[name+side].quaternion.copy(this.rig.rest[name+side]);
        continue;
      }
      const sign=side==='L'?-1:1,down=new T.Vector3(0,-1,0);
      thigh.quaternion.setFromUnitVectors(down,new T.Vector3(sign*.42,-.26,.86).normalize());
      shin.quaternion.setFromUnitVectors(down,new T.Vector3(-sign,.12*sign,.28).normalize()).premultiply(thigh.quaternion.clone().invert());
      foot.quaternion.copy(thigh.quaternion).multiply(shin.quaternion).invert();
      foot.rotateY(-sign*1.35);
    }
    this.rig.root.position.y=active?.065*Math.sin(t*2):0;
    this.rig.root.updateMatrixWorld(true);
  }
  update(active,t,game){
    this.pose(active,t);
    if(!active)return;
    this.puffs?.forEach((puff,i)=>{
      const life=(t*.55+i/13)%1,angle=i*2.4+t*.8;
      const radius=.60+life*.48;
      puff.position.set(Math.cos(angle)*radius,.42+life*2.48,Math.sin(angle)*radius);
      puff.scale.setScalar(.38+life*.75);
      puff.material.opacity=Math.sin(life*Math.PI)*.88;
    });
    this.aura.position.set(0,1.89,0);
    this.aura.scale.x=game?.phase==='menu'?.74:1;
    this.seal.position.set(0,.32,0);this.seal.rotation.y=t*.45;
    const casting=game&&['held','flying'].includes(game.playerShot.state);
    this.orbs.forEach((orb,i)=>{
      const a=t*1.45+i*Math.PI*2/5;
      orb.position.set(Math.cos(a)*1.39,Math.sin(a)*.32+Math.cos(a)*.18,Math.sin(a)*.97);
      orb.rotation.z=a;
    });
    for(const orb of this.orbs)orb.visible=true;
    if(!game)return;
    const progress=game.playerShot.gestures.progress;
    if(!casting&&(!progress||!this.chosen))this.chosen=this.orbs.reduce((best,o)=>game.direction*(o.position.x-best.position.x)<0?o:best);
    if(!casting&&progress&&this.chosen){
      const palm=this.rig.bones['Hand.'+game.throwingSide].localToWorld(new T.Vector3(-.025,-.045,.025));
      this.chosen.position.lerp(this.aura.worldToLocal(palm),progress);
    }
    for(const orb of this.orbs)orb.visible=!casting||orb!==this.chosen;
  }
}
