import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from './random.ts';
import { stepAside, type Danger, type Spot } from './stepAside.ts';

// Where a fan stands, and the way they face.
export type Seat = readonly [x: number, y: number, z: number, turn: number];

export interface Look {
  shirts: readonly number[];
  hats: readonly number[];
  // Colors of what they wave, and the share of them with each thing. The rest hold nothing.
  gears: readonly number[];
  holding: { flag: number; finger: number; towel: number };
  // Whether they are on benches, where they sit until something happens.
  seated: boolean;
  // Whether they fidget and pass a wave along, or keep still until something happens.
  restless: boolean;
  // What they stand around, the middle of a ballpark unless given. A wave passes around it.
  around?: Spot;
  // Whether they are near enough to the player for their shadows to show.
  shadows: boolean;
}
const skins = [0x8d5a3b, 0xc98e63, 0xe8b48c, 0x5f3b28, 0xf0c7a4];
// Parts of a fan that move on their own. A fan holds one of the last three, or nothing.
const still = 0,
  left = 1,
  right = 2,
  finger = 3,
  towel = 4,
  flag = 5;
// What colors a part: itself, or one of the fan's own colors.
const plain = 0,
  shirt = 1,
  skin = 2,
  hat = 3,
  gear = 4;
const shoulder = [0.27, 0.95] as const,
  arm = 0.56,
  // Radians to turn an arm so the hands meet over the head, and the top of the hat, where they
  // hold a ball.
  overhead = 3.3,
  hold = 1.66;
// Seconds between waves, and for one to cross all the seats.
const pause = 10,
  crossing = 4.4;
// How many cross when one is asked for, and the seconds of jumping about before the first.
const waves = 3,
  jumping = 2;
// Metres a second when getting out of the way, at most, and when strolling back.
const scurry = 3.2,
  sprint = 8,
  stroll = 1.3;
// Seconds to be clear before the danger comes.
const spare = 0.4;

// One toy figure about 1.7 m tall, holding everything a fan can. What a fan does not have
// is folded away in the shader.
function figure() {
  function part(geometry: T.BufferGeometry, move: number, paint: number, tone = 0xffffff) {
    const { count } = geometry.getAttribute('position'),
      { r, g, b } = new T.Color(tone);
    const fill = (...value: number[]) =>
      new T.Float32BufferAttribute(Array.from({ length: count }, () => value).flat(), value.length);
    geometry.setAttribute('color', fill(r, g, b));
    geometry.setAttribute('part', fill(move, paint));
    geometry.deleteAttribute('uv');
    return geometry;
  }
  const turned = (...outline: [number, number][]) =>
    new T.LatheGeometry(
      outline.map(([r, y]) => new T.Vector2(r, y)),
      9,
    );
  const arms = [-1, 1].flatMap((side) => {
    const move = side < 0 ? left : right;
    return [
      part(
        new T.CylinderGeometry(0.095, 0.075, arm, 6, 1, true).translate(
          side * shoulder[0],
          shoulder[1] - arm / 2,
          0,
        ),
        move,
        shirt,
      ),
      part(
        new T.SphereGeometry(0.11, 6, 4).translate(side * shoulder[0], shoulder[1] - arm, 0),
        move,
        skin,
      ),
      part(
        new T.CircleGeometry(0.04, 6).translate(side * 0.1, 1.36, 0.275),
        still,
        plain,
        0x1a1512,
      ),
    ];
  });
  return mergeGeometries([
    ...arms,
    part(turned([0.2, 0], [0.24, 0.42]), still, plain, 0x2b3346),
    part(turned([0.24, 0.42], [0.28, 0.6], [0.25, 0.95], [0.12, 1.1]), still, shirt),
    part(new T.SphereGeometry(0.28, 10, 7).translate(0, 1.33, 0), still, skin),
    part(
      new T.SphereGeometry(0.3, 10, 3, 0, 2 * Math.PI, 0, 1.4).translate(0, 1.36, 0),
      still,
      hat,
    ),
    part(new T.SphereGeometry(0.2, 8, 3).scale(1, 0.15, 1).translate(0, 1.43, 0.27), still, hat),
    // These point up from the hand.
    part(new T.BoxGeometry(0.34, 0.36, 0.12).translate(0, 0.16, 0), finger, gear),
    part(new T.BoxGeometry(0.14, 0.44, 0.12).translate(-0.06, 0.54, 0), finger, gear),
    part(new T.PlaneGeometry(0.44, 0.85, 1, 4).translate(0, 0.42, 0), towel, gear),
    part(new T.BoxGeometry(0.05, 2, 0.05).translate(0, 0.8, 0), flag, plain, 0xd8c7a0),
    part(new T.PlaneGeometry(1.5, 0.95, 5, 1).translate(0.77, 1.3, 0), flag, gear),
  ]);
}

const head = `
attribute vec2 part;
attribute vec4 fan,walkFrom,walkTo;
attribute vec3 shirt,skin,hat,gear;
uniform float fanTime,cheer,wave,slump,seated,restless,watching;
uniform vec2 gaze,shift;
uniform float catching,jump;
uniform vec3 caughtAt;
vec2 spin(vec2 p,float a){return mat2(cos(a),sin(a),-sin(a),cos(a))*p;}`;
// Only how far a fan moves follows the mood, never how fast. A speed that changed would
// multiply all the time so far, and throw them about.
const move = `
float own=fan.x,holds=fan.z,t=fanTime+60.*own;
// Walks are metres from home, with the times they start and end.
float going=smoothstep(walkFrom.w,walkTo.w,fanTime);
vec3 walked=mix(walkFrom.xyz,walkTo.xyz,going);
float pace=4.*going*(1.-going)*min(1.,distance(walkFrom.xz,walkTo.xz));
// Quick ones throw their arms up.
float hurry=pace*smoothstep(1.5,3.,distance(walkFrom.xz,walkTo.xz)/max(.01,walkTo.w-walkFrom.w));
// Some get going sooner than others.
float joy=smoothstep(.5*own,.5*own+.3,cheer);
// Whoever is about to catch something. Those around them stay down and look, so it can be seen.
vec3 off=caughtAt-instanceMatrix[3].xyz;
float apart=length(off),mine=apart<.1?catching:0.;
float awed=apart<.1?0.:catching*(1.-smoothstep(1.8,3.6,apart));
joy*=1.-awed;
float crest=(1.-awed)*exp(-pow2((fan.y-wave)/.075));
float up=max(joy,crest);
// Between times, about a quarter of them have something to wave about.
float live=max(max(up,.8*hurry),restless*(1.-awed)*.75*smoothstep(.6,.85,sin(t*.5)));
float hop=abs(sin(t*(2.8+own)));
float beat=sin(t*(5.5+2.*own)),slow=sin(t*(1.5+own));
vec3 pose=position;
if(part.x>.5){
  float way=part.x<1.5?-1.:1.;
  float raised=live;
  if(way>0.)raised=max(raised,holds==${flag}.?.7:0.);
  float lift=mix(way*mix(.3,2.7,raised)+.4*live*beat,way*${overhead},mine);
  vec2 pivot=vec2(way*${shoulder[0]},${shoulder[1]});
  if(part.x<2.5){
    pose.xy=pivot+spin(pose.xy-pivot,lift);
    objectNormal.xy=spin(objectNormal.xy,lift);
  }else{
    float tilt;
    // Out of sight until there is something to wave it for.
    if(holds!=${flag}.)pose*=smoothstep(.1,.5,live);
    if(holds==${finger}.)tilt=.12*slow+.45*live*beat;
    else if(holds==${towel}.){
      tilt=1.25*beat;
      pose.x+=.16*pose.y*sin(5.*pose.y-t*9.);
    }else{
      tilt=.3*slow+.35*live*sin(t*3.);
      pose.y+=.14*pose.x*sin(4.*pose.x-t*7.);
    }
    pose.xy=pivot+spin(vec2(0.,-${arm}),lift)+spin(pose.xy,tilt);
    objectNormal.xy=spin(objectNormal.xy,tilt);
    pose.z+=.1;
    if(part.x!=holds||mine>.5)pose=vec3(0.);
  }
}
// Stretch on the way up, and lean from the feet.
pose.y*=1.+.14*(1.-mine)*joy*(hop-.5);
float lean=(1.-mine)*(.09*slow+.1*joy*beat);
pose.xy=spin(pose.xy,lean);
objectNormal.xy=spin(objectNormal.xy,lean);
// Sink into the bench to sit.
pose.y+=mix(
  max(.8*joy*hop,.8*crest)-.42*seated*(1.-max(up,.5*live))+.07*hop*max(restless,live),
  jump,
  mine
);
// Waddle along.
pose.y+=.16*pace*abs(sin(t*11.));
pose.xy=spin(pose.xy,.16*pace*sin(t*11.));
// Hang their heads.
pose.yz=spin(pose.yz,.3*slump*smoothstep(.3,1.,position.y));
// Turn to what there is to watch. The matrix only places and scales.
vec2 toward=gaze-instanceMatrix[3].xz-walked.xz;
float turn=mix(fan.w,atan(toward.x,toward.y),watching);
// The catcher has no way to turn to themself.
if(awed>0.){
  // The short way around.
  float aside=atan(off.x,off.z)-turn;
  turn+=awed*atan(sin(aside),cos(aside));
}
pose.xz=spin(pose.xz,-turn);
objectNormal.xz=spin(objectNormal.xz,-turn);
pose+=(walked+mine*vec3(shift.x,0.,shift.y))/instanceMatrix[0].x;`;
const paint = `
vColor.rgb*=part.y<.5?vec3(1.):part.y<1.5?shirt:part.y<2.5?skin:part.y<3.5?hat:gear;`;

// Toy fans, dressed to suit the sport. They jump about when something good happens, and can be
// asked to make way. All of it is worked out in the vertex
// shader, so the whole crowd is one draw and nothing per fan. They are drawn large and move
// in big ways, since across a ballpark a metre is only 12 pixels.
export function crowd(scene: T.Scene, seats: readonly Seat[], look: Look) {
  const rand = random('fans'),
    uniforms = {
      fanTime: { value: 0 },
      cheer: { value: 0 },
      wave: { value: -1 },
      slump: { value: 0 },
      seated: { value: Number(look.seated) },
      restless: { value: Number(look.restless) },
      // Until told where to look, they face the way they were put.
      watching: { value: 0 },
      gaze: { value: new T.Vector2() },
      // How far along a catch is, from 0 to 1, how high they jump, how far they step, and whose
      // seat it is.
      catching: { value: 0 },
      jump: { value: 0 },
      shift: { value: new T.Vector2() },
      caughtAt: { value: new T.Vector3() },
    };
  const material = new T.MeshStandardMaterial({
    roughness: 0.9,
    vertexColors: true,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${head}`)
      .replace('#include <color_vertex>', `#include <color_vertex>${paint}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${move}`)
      .replace('#include <begin_vertex>', 'vec3 transformed=pose;');
  };
  const geometry = figure(),
    mesh = new T.InstancedMesh(geometry, material, seats.length);
  const [aroundX, aroundZ] = look.around ?? [0, 0];
  // A wave goes by order around the field, so it crosses a gap between stands at once.
  const order = new Float32Array(seats.length);
  seats
    .map(([x, , z], i) => [Math.atan2(x - aroundX, aroundZ - z), i])
    .sort(([a], [b]) => a - b)
    .forEach(([, i], rank) => (order[i] = rank / seats.length));
  const place = new T.Object3D(),
    color = new T.Color(),
    fans: number[] = [],
    sizes: number[] = [],
    flags = look.holding.flag,
    fingers = flags + look.holding.finger,
    towels = fingers + look.holding.towel;
  seats.forEach(([x, y, z, turn], i) => {
    place.position.set(x, y, z);
    const facing = turn + (rand() - 0.5) * 0.5;
    sizes.push(1.1 + 0.3 * rand());
    place.scale.setScalar(sizes[i]);
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
    const pick = rand();
    fans.push(
      rand(),
      order[i],
      pick < flags ? flag : pick < fingers ? finger : pick < towels ? towel : still,
      facing,
    );
  });
  geometry.setAttribute('fan', new T.InstancedBufferAttribute(new Float32Array(fans), 4));
  for (const [name, colors] of Object.entries({
    shirt: look.shirts,
    skin: skins,
    hat: look.hats,
    gear: look.gears,
  })) {
    const each = new T.InstancedBufferAttribute(new Float32Array(3 * seats.length), 3);
    for (let i = 0; i < seats.length; i++)
      color.set(colors[Math.floor(rand() * colors.length)]).toArray(each.array, 3 * i);
    geometry.setAttribute(name, each);
  }
  const walks = ['walkFrom', 'walkTo'].map((name) => {
    const walk = new T.InstancedBufferAttribute(new Float32Array(4 * seats.length), 4);
    geometry.setAttribute(name, walk);
    return walk;
  });
  const [walkFrom, walkTo] = walks;
  mesh.receiveShadow = true;
  if (look.shadows) {
    mesh.castShadow = true;
    const depth = new T.MeshDepthMaterial({ side: T.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${head}`)
        .replace(
          '#include <begin_vertex>',
          `vec3 objectNormal=vec3(0.);${move}\nvec3 transformed=pose;`,
        );
    };
    mesh.customDepthMaterial = depth;
  }
  // Leave room for walking about.
  mesh.computeBoundingSphere();
  mesh.boundingSphere!.radius += 20;
  scene.add(mesh);

  const homes = seats.map(([x, , z]): Spot => [x, z]);
  let spots: readonly Spot[] = homes;
  // Where a fan has got to, worked out as the shader does.
  const so = new T.Vector3(),
    end = new T.Vector3();
  function walked(i: number) {
    const going = T.MathUtils.smoothstep(uniforms.fanTime.value, walkFrom.getW(i), walkTo.getW(i));
    return so.fromBufferAttribute(walkFrom, i).lerp(end.fromBufferAttribute(walkTo, i), going);
  }

  let wanted = 0,
    sad = 0,
    reaching = false,
    // When a wave that was asked for sets off.
    waveFrom = -Infinity;
  return {
    show(on: boolean) {
      mesh.visible = on;
    },
    // Make way for what is coming. Without `back` everyone else stays where they are, and with
    // it those who had moved stroll home.
    clear(
      dangers: readonly Danger[],
      standable: (x: number, z: number) => boolean,
      height: (x: number, z: number) => number,
      back = false,
    ) {
      const now = uniforms.fanTime.value,
        places = homes.map(([x, z], i): Spot => {
          const { x: east, z: south } = walked(i);
          return [x + east, z + south];
        }),
        moves = stepAside(spots, dangers, standable, back ? homes : spots, places);
      moves.forEach(({ to: [x, z], by }, i) => {
        // Already there, or will be in time.
        const arrives = walkTo.getW(i) - now;
        if (x === spots[i][0] && z === spots[i][1] && arrives <= Math.max(0, by - spare) + 0.01)
          return;
        const [homeX, homeY, homeZ] = seats[i],
          // Someone on the move does not stop to think.
          own = arrives > 0 ? 0 : fans[4 * i];
        const { x: fromX, y: fromY, z: fromZ } = walked(i);
        const away = Math.hypot(x - homeX - fromX, z - homeZ - fromZ);
        let wait = 1.5 * own,
          take = away / stroll;
        if (by < Infinity) {
          // Leave it late, but not too late.
          take = Math.max(away / sprint, Math.min(away / scurry, by - spare));
          wait = Math.max(0, by - spare - take - 0.8 * own);
        }
        walkFrom.setXYZW(i, fromX, fromY, fromZ, now + wait);
        walkTo.setXYZW(i, x - homeX, height(x, z) - homeY, z - homeZ, now + wait + take);
        for (const walk of walks) walk.needsUpdate = true;
      });
      spots = moves.map(({ to }) => to);
    },
    spots: () => spots,
    // Turn to face this.
    watch(x: number, z: number) {
      uniforms.watching.value = 1;
      uniforms.gaze.value.set(x, z);
    },
    // Someone catches a ball this many seconds ago, or will if negative, then holds it up. Call
    // every frame. From the catch on, it moves the ball, which is drawn at this radius.
    reach(
      { seat, at: [x, y, z] }: { seat: number; at: readonly [number, number, number] },
      since: number,
      ball: T.Vector3,
      radius: number,
    ) {
      const { catching, jump, shift, caughtAt } = uniforms,
        [seatX, seatY, seatZ] = seats[seat],
        size = sizes[seat];
      reaching = true;
      catching.value = T.MathUtils.smoothstep(since, -0.7, -0.1);
      shift.value.set(x - seatX, z - seatZ);
      caughtAt.value.set(seatX, seatY, seatZ);
      // Up to meet it, then up and down with it.
      const meet = T.MathUtils.clamp((y - seatY) / size - hold, -0.42, 0.8),
        calm = 1 - Math.exp(-5 * Math.max(0, since));
      jump.value =
        meet * T.MathUtils.smoothstep(since, -0.35, 0) * (1 - calm) +
        0.5 * calm * Math.abs(Math.sin(5 * since));
      if (since < 0) return;
      so.set(x, seatY + size * (hold + jump.value) + radius, z);
      ball.lerp(so, T.MathUtils.smoothstep(since, 0, 0.3));
    },
    // Jump for joy, then pass a wave back and forth.
    celebrate(this: void, level: number) {
      wanted = Math.max(wanted, level);
      waveFrom = uniforms.fanTime.value + jumping;
    },
    // Calm down at once.
    hush(this: void) {
      wanted = sad = 0;
      waveFrom = -Infinity;
    },
    // Hang their heads for a moment.
    sigh(this: void) {
      sad = 1.8;
    },
    // From 0, waiting, to 1, all on their feet. Settles by itself, later from above 1. It
    // lasts long enough to still be going as the camera comes back from a home run.
    cheer(this: void, level: number) {
      wanted = Math.max(wanted, level);
    },
    update(seconds: number) {
      const { fanTime, cheer, wave, slump } = uniforms;
      fanTime.value += seconds;
      if (!reaching)
        uniforms.catching.value = T.MathUtils.damp(uniforms.catching.value, 0, 6, seconds);
      reaching = false;
      const since = fanTime.value - waveFrom,
        asked = since >= 0 && since < waves * crossing;
      const along = ((asked ? since % crossing : fanTime.value % pause) / crossing) * 1.4 - 0.2;
      if (asked) wave.value = Math.floor(since / crossing) % 2 ? 1 - along : along;
      else wave.value = look.restless ? along : -1;
      wanted = Math.max(0, wanted - seconds * 0.11);
      cheer.value = T.MathUtils.damp(cheer.value, Math.min(1, wanted), 7, seconds);
      sad = Math.max(0, sad - seconds);
      slump.value = T.MathUtils.damp(slump.value, Math.min(1, sad), 5, seconds);
    },
  };
}
