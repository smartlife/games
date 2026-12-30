import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Model in the troll's bind pose (+Z forward). Batch all facets of each
// rigid body part into one vertex-colored mesh on its animation joint.
function buildTier(bones,tier){
  const king=tier===5, bulk=king?1.16:1;
  const skin=king?0x994e89:0x428c74, shade=king?0x66355f:0x265948;
  const cloth=king?0xb42026:0x864424, leather=0x48281d, gold=0xffb32c;
  const ivory=0xffe4ac, hair=0x261c22, red=0xcf2623, black=0x1a1016;
  const parts=new Map(), up=new T.Vector3(0,1,0);
  let joint;
  function add(shape,color,center){
    const g=shape.index?shape.toNonIndexed():shape;
    g.deleteAttribute('uv');
    g.translate(...center);
    const rgb=new T.Color(color), colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    if(!parts.has(joint))parts.set(joint,[]);
    parts.get(joint).push(g);
  }
  function oval(color,x,y,z,w,h,d,tilt=0,detail=1){
    add(new T.IcosahedronGeometry(1,detail).scale(w,h,d).rotateZ(tilt),color,[x,y,z]);
  }
  function rod(color,a,b,r,end=r,n=9){
    const v=new T.Vector3(...b).sub(new T.Vector3(...a));
    const g=new T.CylinderGeometry(end,r,v.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize()));
    add(g,color,a.map((x,i)=>(x+b[i])/2));
  }
  function band(color,y,r,h,depth=1){
    add(new T.CylinderGeometry(r,r,h,16).scale(1,1,depth),color,[0,y,0]);
  }
  function fang(a,b,r,bend){
    // Offset successive rings of a single taper to curve the tooth.
    const start=new T.Vector3(...a),axis=new T.Vector3(...b).sub(start);
    const g=new T.CylinderGeometry(.002,r,axis.length(),9,5);
    const positions=g.attributes.position;
    const offsets=[];
    for(let i=0;i<positions.count;i++){
      const t=positions.getY(i)/axis.length()+.5;
      offsets.push(4*t*(1-t));
    }
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.clone().normalize()));
    for(let i=0;i<positions.count;i++){
      positions.setX(i,positions.getX(i)+bend*offsets[i]);
      positions.setZ(i,positions.getZ(i)+.024*offsets[i]);
    }
    add(g,ivory,start.addScaledVector(axis,.5).toArray());
    rod(gold,a,[a[0]+axis.x*.22+bend*.68,a[1]+axis.y*.22,a[2]+axis.z*.22+.016],r*1.12,r*1.04);
  }

  joint='Spine';
  oval(skin,0,.33,0,.5*bulk,.58,.34);
  for(const s of [-1,1])for(const y of [.17,.36])oval(skin,s*.12,y,.29,.16,.15,.09);
  band(king?red:leather,-.035,.5,.17,.82);
  oval(king?gold:0xbea37e,0,-.035,.42,.14,.11,.048,0,0);
  joint='Hips';
  band(cloth,-.085,.47,.39,.83);
  for(let i=-2;i<=2;i++){
    const x=i*.175,z=.36-.028*i*i;
    rod(cloth,[x,-.12,z],[x*1.35,-.57+.055*Math.abs(i),z+.05],.15,.01,5);
  }
  if(king)for(const s of [-1,1])rod(gold,[s*.14,.06,.45],[s*.17,-.46,.44],.022);

  joint='Chest';
  oval(skin,0,.16,0,.71*bulk,.4,.35);
  for(const s of [-1,1]){
    oval(skin,s*.29,.12,.235,.37*bulk,.23,.19,s*.16);
    const cord=[[s*.49,.37,.19],[s*.46,.2,.44],[s*.31,-.015,.48],[0,-.14,.45]];
    for(let i=1;i<cord.length;i++)rod(king?gold:leather,cord[i-1],cord[i],.037);
    fang([s*.235,-.045,.5],[s*.31,-.33,.53],.066,s*.024);
    if(king)for(const [x,y] of [[.44,.19],[.38,.065]])
      fang([s*x,y,.48],[s*(x+.16),y-.215,.5],.069,s*.04);
  }
  if(king){
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      rod(gold,[0,-.155,.51],[.24*Math.cos(a),-.155+.24*Math.sin(a),.51],.082,0,5);
    }
    oval(gold,0,-.155,.54,.15,.15,.07);
    oval(0xffcf4d,0,-.155,.595,.1,.1,.05,0,0);
  }else fang([0,-.14,.49],[0,-.43,.52],.078,0);

  joint='Head';
  oval(skin,0,-.015,0,.55,.46,.42,0,2);
  oval(skin,0,-.21,.275,.44,.235,.24);
  oval(black,0,-.193,.506,.31,.023,.014);
  oval(0xc96c66,0,-.055,.444,.154,.093,.101);
  for(const s of [-1,1]){
    rod(skin,[s*.43,0,0],[s*.86,.235,0],.18,.004);
    rod(0xb55c64,[s*.49,.01,.085],[s*.81,.21,.025],.103,0);
    oval(shade,s*.19,.06,.374,.155,.089,.058,s*.22);
    oval(0xffbc39,s*.19,.056,.422,.099,.055,.031,s*.22);
    oval(black,s*.175,.056,.45,.029,.047,.015);
    oval(king?hair:shade,s*.19,.127,.425,.205,.065,.06,s*.32);
    rod(ivory,[s*.265,-.205,.46],[s*.29,-.05,.485],.055,0);
    if(king){
      fang([s*.37,-.24,.4],[s*.44,.067,.43],.094,s*.05);
      oval(hair,s*.417,-.2,.23,.118,.27,.12,s*.36);
    }
  }
  if(king){
    for(let i=-3;i<=3;i++){
      const x=i*.108;
      rod(hair,[x,-.277,.38-x*x],[x*1.18,-.7+Math.abs(x)*.64,.36],.133,.006,7);
    }
    band(gold,.256,.515,.115,.84);
    for(let i=-2;i<=2;i++){
      const x=.46*Math.sin(i*.62),z=.36*Math.cos(i*.62);
      fang([x,.297,z],[x*1.17,.688-.075*Math.abs(i),z],.109,-x*.14);
    }
    oval(gold,0,.29,.451,.122,.159,.047,0,0);
    oval(red,0,.29,.49,.072,.1,.036,0,0);
  }else{
    for(let i=-2;i<=2;i++)rod(hair,[0,.325,i*.115],[-.095,.653-i*i*.04,i*.14-.07],.155,.001,6);
    band(red,.249,.51,.145,.85);
    oval(red,-.485,.235,-.07,.11,.105,.12);
    for(const t of [-1,1]){
      const knot=[-.76,.24+t*.114,-.154];
      rod(red,[-.48,.24,-.07],knot,.048,.072,5);
      rod(red,knot,[-1.04,.155+t*.16,-.2],.072,.012,5);
    }
  }
  for(const s of [-1,1]){
    const side=s<0?'.L':'.R';
    joint='UpperArm'+side;
    oval(skin,s*.052,0,0,.325*bulk,.319*bulk,.32*bulk);
    oval(skin,s*.08,-.316,.027,.241*bulk,.365,.24*bulk,-s*.13);
    joint='Forearm'+side;
    oval(skin,s*.042,-.168,.04,.24*bulk,.337,.235*bulk,-s*.16);
    for(let i=0;i<3;i++){
      const y=-.269-i*.083;
      rod(king?gold:ivory,[s*.05,y,.063],[s*.067,y-.088,.088],(.239-.014*i)*bulk,(.224-.014*i)*bulk,12);
    }
    if(king)oval(0xffcf4d,s*.06,-.396,.336,.092,.094,.052,0,0);
    joint='Hand'+side;
    oval(skin,0,-.112,.015,.215*bulk,.207,.182*bulk);
    for(let i=-1;i<=1;i++)oval(skin,i*.1,-.18,.119,.082,.133,.087);
    oval(skin,-s*.156,-.087,.133,.088,.145,.09,-s*.52);
    joint='UpperLeg'+side;
    oval(skin,0,-.237,0,.234,.39,.236);
    joint='LowerLeg'+side;
    rod(skin,[0,0,0],[s*.02,-.56,.03],.186,.128);
    oval(skin,0,0,.036,.183,.174,.182);
    joint='Foot'+side;
    oval(skin,0,-.095,.12,.245,.151,.32);
    for(let i=-1;i<=1;i++){
      oval(skin,i*.137,-.144,.308,.096,.097,.14);
      oval(0xc7a486,i*.137,-.159,.426,.063,.063,.041,0,0);
    }
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,transparent:true});
  for(const [name,shapes] of parts){
    const mesh=new T.Mesh(mergeGeometries(shapes),material);
    mesh.userData.trollTier=tier;
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.visible=false;
    bones[name].add(mesh);
  }
}

export function addEliteTrolls(bones){
  for(const tier of [4,5])buildTier(bones,tier);
}
