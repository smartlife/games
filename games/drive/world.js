import * as T from './vendor/three.module.min.js';
import { makeCar, poseCar, texture } from './models.js';
import { scenery } from './scenery.js';

// Road, paint, kerbs, steel rail and cliff faces share exact cross-sections.
// Texture coordinates are in meters so stripes stay crisp through width changes.
function road(scene, course) {
  const xyz = [], colors = [], uv = [], indices = [];
  const c = new T.Color();
  const starts = [];
  for (let s = -24; s < course.length + 55; s += 2) {
    starts.push(indices.length);
    const p = course.at(s), q = course.at(s+2);
    const bridge = course.objects.some(o => o.kind === 'bridge' && s >= o.from && s <= o.to);
    function strip(color, a, y, b, h, side = 1, relative = true) {
      const index = xyz.length / 3;
      c.setHex(color);
      for (const point of [p,q]) {
        for (const [x, height] of [[a,y],[b,h]]) {
          const d = side * (x === null ? 0 : x + (relative ? point.half : 0));
          xyz.push(point.x + Math.cos(point.yaw)*d, point.y + height, point.z + Math.sin(point.yaw)*d);
          uv.push(d / 6, (s + (point === p ? 0 : 2)) / 6);
          colors.push(c.r,c.g,c.b);
        }
      }
      indices.push(index,index+1,index+2,index+2,index+1,index+3);
    }
    const edge = course.shoulder;
    for (const k of [-1,1]) {
      strip(0x454456, null,0,0,0,k);
      strip(0xfff9da,-0.7,0.013,-0.55,0.013,k);
      strip(s%6 === 0 ? 0xfff8e4 : 0xed3e28,-0.4,0.01,0.16,0.02,k);
      strip(0xb69976,0.16,0.01,edge,0,k);
      strip(0x66708a,edge,0.2,edge,0.64,k);
      strip(0xe9e7db,edge,0.64,edge+0.18,0.64,k);
      strip(0xf7f7ed,edge-0.02,0.45,edge-0.02,0.5,k);
      if (s%8 === 0) strip(0x35334a,edge+0.05,0,edge+0.05,0.25,k);
      const bank = bridge ? 0.8 : k === -1 ? 5 : 21;
      strip(bridge ? 0x938d87 : k === 1 ? 0x83ab47 : 0xb0be50,edge,0,edge+bank,-0.38,k);
      strip(0xa56751,edge+bank,-0.38,edge+bank,bridge ? -1 : (course.golden?-85:-50),k);
    }
    if (s%10 === 0 || s%10 === 2) strip(0xfff8e2,-0.095,0.015,0.095,0.015,1,false);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const grain = texture(256,256,ctx => {
    const data = ctx.createImageData(256,256);
    for (let i = 0; i < data.data.length; i+=4) {
      const v = 226 + 29 * Math.sin(i * 1.78 + Math.sin(i*0.0401)*74);
      data.data.set([v,v,v,255],i);
    }
    ctx.putImageData(data,0,0);
  });
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.anisotropy = 4;
  const path = new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:grain}));
  path.receiveShadow = true;
  scene.add(path);
  // Restrict the road mesh to the visible stretch behind and ahead of the car.
  return s => {
    const first = starts[Math.max(0, Math.floor((s-6)/2))];
    const end = starts[Math.floor((s+480)/2)] ?? indices.length;
    geo.setDrawRange(first, end-first);
  };
}

// A directional gradient with a warm solar disc, distant streaks of cloud
// and a rippled specular path on the water. Keep the sky centered on the lens.
function atmosphere(scene) {
  const sun = new T.Vector3(-0.46,0.18,-1).normalize();
  const uniforms = { sun: {value:sun}, clock: {value:0}, dusk: {value:0} };
  const vertexShader = `
    varying vec3 world;
    void main(){
      vec4 p = modelMatrix * vec4(position,1.);
      world = p.xyz;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`;
  const fragmentShader = `
    varying vec3 world;
    uniform vec3 sun;
    uniform float clock;
    uniform float dusk;
    void main(){
      vec3 d = normalize(world-cameraPosition);
      float l = length(d-sun);
      vec3 color;
      #ifdef WATER
        vec2 p = world.xz;
        float wave = sin(p.y*3.+sin(p.x*0.7)+clock) + sin(p.y*6.1+sin(p.x*0.6+clock)*3.);
        float glow = exp(-18.*abs(d.x-sun.x));
        color = mix(vec3(.015,.39,.51),vec3(.09,.82,.78),clamp(-d.y*3.+wave*.08,0.,1.));
        color += smoothstep(1.4,1.85,wave)*.21;
        color = mix(color,vec3(1.,.88,.52),glow*smoothstep(-.5,1.,wave));
        color = mix(color,vec3(1.,.81,.64),smoothstep(120.,520.,length(world-cameraPosition)));
      #else
        float h = max(0.,d.y);
        color = mix(vec3(1.,.77,.60), vec3(.36,.78,.96),smoothstep(0.,.32,h));
        color = mix(color,vec3(.025,.275,.68),smoothstep(.25,.85,h));
        float w = d.x*7.+d.z*3.;
        float cloud = sin(h*84.+sin(w*2.)+sin(w*5.)*.3) + sin(w*3.+h*24.) + sin(h*130.+w*2.);
        color = mix(color,vec3(1.,.93,.87),smoothstep(1.4,2.8,cloud)*.66*smoothstep(.03,.24,h));
        color += vec3(.52,.25,.055)*exp(-l*4.);
        color = mix(color,vec3(1.,1.,.84),1.-smoothstep(.066,.069,l));
      #endif
      // Sapphire Strait has a warmer horizon and deeper violet water.
      color=mix(color,color*vec3(1.08,.74,.88)+vec3(.12,.015,.075),dusk);
      gl_FragColor=vec4(color,1.);
    }`;
  const sky = new T.Mesh(new T.SphereGeometry(720,32,24), new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side:T.BackSide, depthWrite:false
  }));
  const water = new T.Mesh(new T.PlaneGeometry(1500,1500),new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, defines:{ WATER:1 }
  }));
  water.rotation.x = -Math.PI/2;
  scene.add(sky,water);
  return { sky, water, uniforms };
}

// A small reflection panorama gives the glass and clear coat a bright horizon.
function reflection() {
  const map = texture(512,256,ctx => {
    const grad = ctx.createLinearGradient(0,0,0,256);
    for (const [t,color] of [[0,'#19558d'],[0.36,'#74cbfe'],[0.48,'#fffbd9'],[0.5,'#735365'],[0.55,'#191634'],[1,'#28233e']]) {
      grad.addColorStop(t,color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,512,256);
    ctx.fillStyle = '#fff9e6';
    for (let i=0;i<12;i++) ctx.fillRect(83*i%512,72+Math.sin(i)*26,41,4);
  });
  map.mapping = T.EquirectangularReflectionMapping;
  return map;
}

export function createWorld(canvas, course) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0xffcfac,0.0046);
  const camera = new T.PerspectiveCamera(55,1,0.1,900);
  const light = new T.DirectionalLight(0xffe1af,2.25);
  light.castShadow = true;
  Object.assign(light.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:1,far:180});
  light.shadow.mapSize.set(1024,1024);
  light.shadow.normalBias = 0.045;
  light.shadow.bias = -0.0003;
  scene.add(new T.HemisphereLight(0xfffaff,0xe8c0ee,1.74),light,light.target);
  const { sky,water,uniforms } = atmosphere(scene);
  // Cache only track geometry. Both routes share the renderer, light rig and cars.
  const tracks=new Map();
  let track;
  function selectTrack(next) {
    if (track && course===next) return;
    if (track) scene.remove(track.group);
    course=next;
    uniforms.dusk.value=course.golden?0.55:course.dusk?1:0;
    scene.fog.color.setHex(course.golden?0xffc887:course.dusk?0xffad99:0xffcfac);
    light.color.setHex(course.dusk?0xffaf85:0xffe1af);
    if (!tracks.has(next)) {
      const group=new T.Group();
      const updateRoad=road(group,next);
      scenery(group,next);
      group.traverse(o=>{ if (o.isMesh && !o.receiveShadow) o.castShadow=true; });
      tracks.set(next,{group,updateRoad});
    }
    track=tracks.get(next);
    scene.add(track.group);
  }
  selectTrack(course);
  // Split the grid into two marked lanes with a striped divider in menu mode.
  const fork = new T.Group();
  scene.add(fork);
  for (const k of [-1,1]) {
    for (let i=0;i<10;i++) {
      const stripe = new T.Mesh(new T.BoxGeometry(0.25,0.07,1.56),
        new T.MeshBasicMaterial({color:i%2 ? 0xff5729 : 0xfff6df}));
      stripe.position.set(k*(0.17+i*0.29),course.at(4+i*1.5).y+0.055,-4-i*1.5);
      stripe.rotation.y = -k*0.19;
      fork.add(stripe);
    }
  }
  const env = reflection();
  const models = Array.from({length:4},(_,id)=>makeCar(id,env));
  for (const m of models) scene.add(m.root);
  scene.traverse(o => {
    if (o.isInstancedMesh || (o.isMesh && !o.receiveShadow && o !== sky && o !== water && !o.material.transparent)) o.castShadow = true;
  });

  // Ease from the parked three-quarter view into the chase view. Look ahead
  // through the next bend, widening the field of view as speed rises.
  let cameraX=0,previousTime=0,previousRace;
  function render(race, intro, time, menu=false) {
    const { player } = race;
    const { s, x, speed } = player;
    fork.visible = menu;
    selectTrack(race.course);
    track.updateRoad(s);
    const aspect = innerWidth / innerHeight;
    // Leave GPU time for MoveNet on ultra-wide and high-resolution displays.
    const scale = Math.min(1, Math.sqrt(1920*1080/(innerWidth*innerHeight)));
    const w = Math.round(innerWidth*scale), h = Math.round(innerHeight*scale);
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w,h,false);
    models.forEach((model,i) => {
      const car = race.cars[i];
      model.root.visible = !!car && !car.time && car.s > s-18 && car.s < s+300;
      if (model.root.visible) poseCar(model, car, course);
    });
    if (menu) models[0].root.rotation.y -= x*0.12*(1-s/9)+player.steer*0.1;
    const here = course.at(s,x);
    const narrow = Math.max(0,1-aspect);
    // Damp only lateral chase motion. Keep forward travel synchronized.
    const dt=Math.max(0,time-previousTime);
    cameraX=previousRace===race && !menu ? cameraX+(x-cameraX)*(1-Math.exp(-dt*10)) : x;
    previousRace=race;
    previousTime=time;
    const back = course.at(s - 7.65 + intro*2.5 - narrow*3, cameraX + intro*3.75);
    const ahead = course.at(s + 11*(1-intro),cameraX - intro*1.26);
    camera.aspect = aspect;
    camera.fov = 53 + speed*0.19 - 7*intro + narrow*(42 + intro*23);
    camera.updateProjectionMatrix();
    camera.position.set(back.x,Math.max(back.y,here.y-0.35)+3.08-intro*1.25,back.z);
    camera.lookAt(ahead.x,ahead.y-0.33+intro*1.02,ahead.z);
    if (menu) {
      const start = course.at(s*0.55);
      camera.position.set(start.x,start.y+3.4,start.z+8.4+narrow*4);
      camera.lookAt(start.x,start.y+0.9,start.z-10);
    }
    light.target.position.set(here.x,here.y,here.z-14);
    light.position.copy(light.target.position).add(new T.Vector3(-65,48,-30));
    sky.position.copy(camera.position);
    water.position.set(here.x,0,here.z);
    uniforms.clock.value = time;
    renderer.render(scene,camera);
  }
  return render;
}
