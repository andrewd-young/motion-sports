import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from '../graphics/random';

// Where a fan stands, and the way they face.
export type Seat = readonly [x: number, y: number, z: number, turn: number];

// The crowd wears blue and white, so that what it waves stands out.
const shirts = [0x1b5fc4, 0x2f78d0, 0xf4efe2, 0xf4efe2, 0x8fb4d6, 0x22344a],
  skins = [0x8d5a3b, 0xc98e63, 0xe8b48c, 0x5f3b28, 0xf0c7a4],
  hats = [0x1b4f8f, 0x22344a, 0xfff5df],
  gears = [0xff5a14, 0xff5a14, 0xffb813];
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
  arm = 0.56;
// Seconds between waves, and for one to cross all the seats.
const pause = 10,
  crossing = 4.4;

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
attribute vec3 fan,shirt,skin,hat,gear;
uniform float fanTime,cheer,wave;
vec2 spin(vec2 p,float a){return mat2(cos(a),sin(a),-sin(a),cos(a))*p;}`;
// Only how far a fan moves follows the mood, never how fast. A speed that changed would
// multiply all the time so far, and throw them about.
const move = `
float own=fan.x,holds=fan.z,t=fanTime+60.*own;
// Some get going sooner than others.
float joy=smoothstep(.5*own,.5*own+.3,cheer);
float crest=exp(-pow2((fan.y-wave)/.075));
float up=max(joy,crest);
// Between times, about a quarter of them have something to wave about.
float live=max(up,.75*smoothstep(.6,.85,sin(t*.5)));
float hop=abs(sin(t*(2.8+own)));
float beat=sin(t*(5.5+2.*own)),slow=sin(t*(1.5+own));
vec3 pose=position;
if(part.x>.5){
  float way=part.x<1.5?-1.:1.;
  float raised=live;
  if(way>0.)raised=max(raised,holds==${flag}.?.7:0.);
  float lift=way*mix(.3,2.7,raised)+.4*live*beat;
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
    if(part.x!=holds)pose=vec3(0.);
  }
}
// Stretch on the way up, and lean from the feet.
pose.y*=1.+.14*joy*(hop-.5);
float lean=.09*slow+.1*joy*beat;
pose.xy=spin(pose.xy,lean);
objectNormal.xy=spin(objectNormal.xy,lean);
// Sink into the bench to sit.
pose.y+=max(.8*joy*hop,.8*crest)-.42*(1.-max(up,.5*live))+.07*hop;`;
const paint = `
vColor.rgb*=part.y<.5?vec3(1.):part.y<1.5?shirt:part.y<2.5?skin:part.y<3.5?hat:gear;`;

// Toy fans with foam fingers, towels and flags. They sit and fidget, pass a wave along the
// seats, and jump about when something good happens. All of it is worked out in the vertex
// shader, so the whole crowd is one draw and nothing per fan. They are drawn large and move
// in big ways, since from home plate a metre is only 12 pixels.
export function crowd(scene: T.Scene, seats: readonly Seat[]) {
  const rand = random('fans'),
    uniforms = { fanTime: { value: 0 }, cheer: { value: 0 }, wave: { value: -1 } };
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
  // A wave goes by order around the field, so it crosses a gap between stands at once.
  const order = new Float32Array(seats.length);
  seats
    .map(([x, , z], i) => [Math.atan2(x, -z), i])
    .sort(([a], [b]) => a - b)
    .forEach(([, i], rank) => (order[i] = rank / seats.length));
  const place = new T.Object3D(),
    color = new T.Color(),
    fans: number[] = [];
  seats.forEach(([x, y, z, turn], i) => {
    place.position.set(x, y, z);
    place.rotation.y = turn + (rand() - 0.5) * 0.5;
    place.scale.setScalar(1.1 + 0.3 * rand());
    place.updateMatrix();
    mesh.setMatrixAt(i, place.matrix);
    const pick = rand();
    fans.push(
      rand(),
      order[i],
      pick < 0.015 ? flag : pick < 0.35 ? finger : pick < 0.75 ? towel : still,
    );
  });
  geometry.setAttribute('fan', new T.InstancedBufferAttribute(new Float32Array(fans), 3));
  for (const [name, colors] of Object.entries({
    shirt: shirts,
    skin: skins,
    hat: hats,
    gear: gears,
  })) {
    const each = new T.InstancedBufferAttribute(new Float32Array(3 * seats.length), 3);
    for (let i = 0; i < seats.length; i++)
      color.set(colors[Math.floor(rand() * colors.length)]).toArray(each.array, 3 * i);
    geometry.setAttribute(name, each);
  }
  mesh.receiveShadow = true;
  scene.add(mesh);

  let wanted = 0;
  return {
    show(on: boolean) {
      mesh.visible = on;
    },
    // From 0, waiting, to 1, all on their feet. Settles by itself, later from above 1. It
    // lasts long enough to still be going as the camera comes back from a home run.
    cheer(level: number) {
      wanted = Math.max(wanted, level);
    },
    update(seconds: number) {
      const { fanTime, cheer, wave } = uniforms;
      fanTime.value += seconds;
      wave.value = -0.2 + (1.4 * (fanTime.value % pause)) / crossing;
      wanted = Math.max(0, wanted - seconds * 0.11);
      cheer.value = T.MathUtils.damp(cheer.value, Math.min(1, wanted), 7, seconds);
    },
  };
}
