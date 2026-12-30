import { SteeringSlew } from '../../engine/steering.js';
import { clamp } from './course.js';

export const STEP = 1 / 120;
export const TOP_SPEED = 250 / 3.6;
const WIDTH = 2.2, LENGTH = 4.64;

// Easy reduces player soil drag and rail braking. The navigator copies this factor with the car.
export function createRace(course, rivals, difficulty = 0) {
  const cars = (rivals ? [0, 1, 2, 3] : [0]).map(id => ({
    id, easy: !id && difficulty===0, s: id * 7, x: id ? (id % 2 ? -2.4 : 2.4) : 0,
    lane: id % 2 ? -1 : 1, speed: 0, side: 0, steer: 0, pedal: 0,
    angle:0, heading:0, yawRate:0, lock:0, roll: 0, pitch: 0, lift: 0, vertical: 0, impact: 0, time: null
  }));
  return { course, difficulty, cars, player: cars[0], wheel: new SteeringSlew(), elapsed: 0 };
}

// A driver looks ahead through the braking distance and changes lanes
// only if there's a slower car ahead and a clear passing corridor.
function drive(car, race, road) {
  let target = 47 + car.id;
  for (let d = 0; d <= 180; d += 10) {
    const turn = Math.abs(race.course.at(car.s + d).curve);
    target = Math.min(target, Math.sqrt(10 / Math.max(turn, 0.001) + 16 * d));
  }
  const obstacle = race.cars.find(other => other !== car && other.s > car.s &&
    other.s - car.s < 19 && Math.abs(other.x - car.x) < WIDTH + 0.45 && other.speed < car.speed);
  if (obstacle) {
    const lane = obstacle.x > 0 ? -1 : 1;
    const blocked = race.cars.some(other => other !== car && other !== obstacle &&
      Math.abs(other.s - car.s) < 11 && other.x * lane > -0.4);
    if (!blocked) car.lane = lane;
    if (blocked || obstacle.s - car.s < 8) target = Math.min(target, obstacle.speed);
  }
  const dest = car.lane * road.half * 0.38;
  car.pedal = clamp((target - car.speed) / 3, -1, 1);
  car.steer = follow(car,race.course,dest);
}

const BASE=2.8, TRACK=1.8, G=9.81;
const radians=Math.PI/180;

// Smoothly subtracts up to two degrees above 80 km/h. The navigator inverts the same rack.
export function steeringLimit(speed) {
  const u=clamp(speed/TOP_SPEED,0,1);
  const t=clamp((u-0.32)/0.68,0,1);
  return (4+24*(1-u)**4-2*t*t*(3-2*t))*radians;
}

// Feed forward road curvature and correct lateral and heading errors.
// The road is only a steering target for the AI and the navigator.
export function follow(car,course,dest=0) {
  const v=Math.max(car.speed,8);
  const curve=course.at(car.s+v*0.16).curve;
  const demand=curve*v*v+3.2*(dest-car.x)-3.5*car.side;
  return clamp(Math.atan(BASE*demand/(v*v))/steeringLimit(v),-1,1);
}

// Resolve contact with equal and opposite spring and damping forces.
// Force is expressed per unit mass throughout (m/s²).
export function collide(a,b) {
  const dx=b.x-a.x, ds=b.s-a.s;
  const across=WIDTH-Math.abs(dx), along=LENGTH-Math.abs(ds);
  if (across<=0 || along<=0) return;
  const side=across<along, sign=Math.sign(side?dx:ds)||1;
  const closing=sign*(side?a.side-b.side:a.speed-b.speed);
  const force=clamp(260*Math.min(across,along)+18*closing,0,100);
  const key=side?'push':'bumpForce';
  a[key]=(a[key]||0)-sign*force;
  b[key]=(b[key]||0)+sign*force;
  a.impact=b.impact=Math.max(a.impact,b.impact,force/100);
}

// Sample each tire footprint across the painted edge. Soil drag is symmetric
// about the chassis so a single wheel in gravel cannot torque the car outward.
export function surface(car,course) {
  let load=0, offset=0, count=0;
  const sin=Math.sin(car.heading), cos=Math.cos(car.heading);
  for (const axle of [-BASE/2,BASE/2]) {
    const road=course.at(car.s+axle*cos);
    for (const wheel of [-TRACK/2,TRACK/2]) {
      const x=car.x+axle*sin+wheel*cos;
      const fraction=clamp((Math.abs(x)-road.half+0.15)/0.3,0,1);
      if (fraction>0) count++;
      load+=fraction;
      offset+=Math.sign(x)*fraction;
    }
  }
  return {q:load/4,offset:offset/4,count};
}

// Integrate a bicycle in world heading. Project displacement onto the local
// road tangent and normal (Frenet coordinates). Only changes of road bearing
// affect the relative heading, so a centered wheel continues straight.
function move(car,course) {
  const road=course.at(car.s), v=car.speed, pedal=car.pedal;
  const {q,offset,count}=surface(car,course);
  const sign=Math.sign(car.x);
  const edge=Math.abs(car.x)-road.half;
  const depth=clamp((edge+1.05)/(course.shoulder+1.05),0,1);
  const compression=Math.max(0,edge-course.shoulder+WIDTH/2+0.22);
  const contact=clamp(compression/0.22,0,1);
  const normal=clamp(compression*200+contact*38*sign*car.side,0,200);
  const help=clamp(Math.abs(offset)*0.55+depth*0.65+contact,0,1);
  const limit=steeringLimit(v);
  const target=limit*(car.steer*(1-help)-sign*help);
  car.angle+=clamp(target-car.angle,-STEP*1.7,STEP*1.7);

  // Combined tire demand is limited by an ellipse. Extra soil resistance
  // acts longitudinally and is independent of the lateral grip budget.
  const drag=205/TOP_SPEED**3*v*v;
  const thrust=Math.min(10,205/Math.max(1,v));
  const brakeLimit=G*(1.2+0.15*q);
  const drive=pedal>=0?drag+pedal*(thrust-drag):pedal*brakeLimit;
  const grip=G*(1.2-0.55*q);
  // When steering back from soil, reserve tire force for the requested turn.
  // Otherwise full engine torque on two gravel tires can leave zero lateral grip.
  const demand=v*v*Math.tan(car.angle)/BASE;
  const reserve=clamp(-sign*demand/grip,0,0.95)*clamp(2*q,0,1);
  const traction=Math.min(drive,grip*Math.sqrt(1-reserve*reserve));
  const usage=drive<0 ? pedal*clamp(1-Math.abs(car.steer*limit)*18,0.62,1) : traction/grip;
  const available=grip*Math.sqrt(Math.max(0,1-usage*usage));
  const lateral=clamp(demand,-available,available);
  car.lock=Math.abs(car.steer)>0.001 && Math.sign(car.steer)===Math.sign(car.angle) &&
    (Math.abs(demand)>=available-1e-6 || Math.abs(car.angle)>=limit-1e-6)
    ?Math.sign(car.steer):0;
  const soil=(car.easy?0.55:1)*q*(0.5*v+0.016*v*v);
  const wallDrag=(car.easy?0.6:1)*contact*Math.min(v*8,110+0.52*normal);
  const acceleration=(drive<0 ? usage*brakeLimit : traction)-drag-soil-wallDrag+(car.bumpForce||0);
  const external=(car.push||0)-sign*normal;
  car.push=car.bumpForce=0;
  car.speed=Math.max(0,v+acceleration*STEP);
  const yaw=lateral/Math.max(v,1);
  car.yawRate+=clamp(yaw-car.yawRate,-4*STEP,4*STEP);
  const turn=car.yawRate+external/Math.max(8,v);
  const heading=car.heading+turn*STEP;
  const distance=car.speed*STEP;
  car.x+=distance*Math.sin(heading);
  car.s+=distance*Math.cos(heading)/Math.max(0.5,1-road.curve*car.x);
  const next=course.at(car.s);
  // Constrain geometry only. The contact spring changes velocity over time.
  const boundary=next.half+course.shoulder-WIDTH/2;
  car.x=clamp(car.x,-boundary,boundary);
  car.heading=heading-((next.yaw||0)-(road.yaw||0));
  car.side=car.speed*Math.sin(car.heading);
  car.impact=Math.max(car.impact,normal/200);
  car.wheelsOff=count;
  car.dirt=q;
  car.assist=-sign*help;
  car.rail=contact;
  car.acceleration=acceleration;
  car.lateral=lateral;
  const shoulder=q>0, speed=v;
  // Damped suspension responds to rumble strips, impacts and weight transfer.
  const bump = shoulder ? 0.045 * Math.sin(car.s * 3) : 0.004 * Math.sin(car.s * 1.4);
  car.vertical += (180 * (bump + car.impact * 0.07 - car.lift) - 12 * car.vertical) * STEP;
  car.lift += car.vertical * STEP;
  car.roll += (clamp((lateral + external) * 0.004, -0.1, 0.1) - car.roll) * STEP * 7;
  car.pitch += (clamp((car.speed - speed) / STEP * 0.004, -0.07, 0.05) - car.pitch) * STEP * 8;
  car.impact = Math.max(0, car.impact - STEP * 3);
}

// Fixed steps keep contact resolution and AI independent of inference cadence.
export function step(race, input) {
  if (race.player.time !== null) return;
  race.elapsed += STEP;
  race.player.steer = race.wheel.update(input.steering, STEP);
  race.player.pedal = input.pedal;
  for (const car of race.cars) {
    if (car.time !== null) continue;
    const road = race.course.at(car.s);
    if (car.id) drive(car, race, road);
  }
  for (let i = 0; i < race.cars.length; i++) {
    const car = race.cars[i];
    if (car.time !== null) continue;
    for (const other of race.cars.slice(i + 1)) {
      if (other.time === null && Math.abs(other.s - car.s) < LENGTH) collide(car, other);
    }
    move(car,race.course);
    if (car.s >= race.course.length) car.time = race.elapsed;
  }
}

export function position(race) {
  return 1 + race.cars.slice(1).filter(c =>
    c.time !== null ? race.player.time === null || c.time <= race.player.time : c.s > race.player.s
  ).length;
}

// Project the actual road-frame motion with competent steering. A short kink
// can exceed static grip without using up the lane. Only a predicted crossing
// of the asphalt edge warrants red. Other cars are deliberately excluded.
export function paceNote({course,player},braking=false) {
  if (player.speed<5) return null;
  const car={...player};
  const wheel=new SteeringSlew();
  wheel.value=car.steer;
  // Once red, clear only when easing off the brake and reapplying power is safe.
  car.pedal=Math.max(0,car.pedal);
  const horizon=(braking?2.6:2.1)+Math.max(0,player.speed-42)*0.04;
  let first=0, strongest=0, peak=0;
  for (let i=0;i<4*120 && car.s<course.length;i++) {
    if (braking && i===12) car.pedal=1;
    const road=course.at(car.s);
    const curve=course.at(car.s+4).curve;
    const demand=Math.abs(curve)*car.speed**2;
    if (Math.abs(curve)>0.004 && demand>3) {
      first ||= Math.sign(curve);
      if (demand>peak) {
        peak=demand;
        strongest=Math.sign(curve);
      }
    }
    if (Math.abs(car.x)>road.half-1.35) {
      if (i>0 && strongest && i<horizon*120) return {direction:strongest,brake:true};
      break;
    }
    car.steer=wheel.update(follow(car,course),STEP);
    move(car,course);
  }
  return first ? {direction:first,brake:false} : null;
}
