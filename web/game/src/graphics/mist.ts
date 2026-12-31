import * as T from 'three';
import type { Daylight } from './daylight';
import { random } from './random';
import { breeze } from './wind';

// Where falling water lands: how wide it is, how far it fell and the way it was heading.
export interface Foot {
  at: T.Vector3;
  width: number;
  drop: number;
  out: T.Vector3;
}

const vertexShader = `
#include <fog_pars_vertex>
attribute vec3 foot;
// Place in its life at the start, metres it spreads along x and z, and seconds it lives.
attribute vec4 puff;
// How big it grows and how high it rises.
attribute vec2 grown;
uniform float mistTime;
uniform vec2 windVelocity;
varying vec2 at,spin;
varying float fade,above;
void main(){
  float age=fract(mistTime/puff.w+puff.x),born=age*puff.w;
  float size=grown.x*(.5+1.5*age);
  // It billows up off the water, slows, and drifts away on the wind.
  vec3 p=foot+vec3(0.,grown.y*(1.-exp(-1.4*born))+.25*size,0.);
  p.xz+=.35*windVelocity*born*age+puff.yz*(1.-exp(-1.2*born));
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  mvPosition.xy+=position.xy*size;
  at=position.xy;
  float turn=6.28*puff.x+.3*born;
  spin=vec2(cos(turn),sin(turn));
  fade=smoothstep(0.,.15,age)*(1.-age)*(1.-age)*smoothstep(1.,5.,-mvPosition.z);
  above=p.y-foot.y+size*dot(vec2(viewMatrix[1].x,viewMatrix[1].y),position.xy);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;
const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D streamNoise;
uniform vec3 horizon,sunlight;
varying vec2 at,spin;
varying float fade,above;
void main(){
  float r=dot(at,at);
  if(r>1.)discard;
  float cloud=texture2D(streamNoise,mat2(spin.x,spin.y,-spin.y,spin.x)*at*.11+spin*.5).a;
  // Thin just over the water, so no edge shows where a puff goes into it.
  float amount=.24*fade*(1.-r)*(1.-r)*smoothstep(0.,.9,cloud)*smoothstep(-.1,.9,above);
  gl_FragColor=vec4(.95*horizon+.35*sunlight,amount);
  #include <fog_fragment>
}`;

// Mist that hangs over the foot of each waterfall. Every puff repeats on its own clock.
// Returns an update to run once per frame.
export function mist(
  scene: T.Scene,
  feet: Foot[],
  streamNoise: T.IUniform<T.Texture>,
  light: Daylight,
) {
  if (!feet.length) return undefined;
  const rand = random('mist'),
    foot: number[] = [],
    puff: number[] = [],
    grown: number[] = [];
  for (const { at, width, drop, out } of feet) {
    const force = Math.sqrt(drop),
      count = Math.min(90, Math.round(10 + 0.7 * width * force));
    for (let i = 0; i < count; i++) {
      const side = (rand() - 0.5) * 1.8 * width,
        ahead = 1 + 2 * rand(),
        spread = (0.6 + rand()) * force;
      foot.push(at.x - side * out.z + ahead * out.x, at.y, at.z + side * out.x + ahead * out.z);
      puff.push(rand(), out.x * spread, out.z * spread, 2.5 + 3 * rand());
      grown.push((0.7 + 0.8 * rand()) * (0.8 + 0.5 * force), 0.34 * drop * rand());
    }
  }
  const plane = new T.PlaneGeometry(2, 2),
    geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setIndex(plane.index);
  geometry.setAttribute('foot', new T.InstancedBufferAttribute(new Float32Array(foot), 3));
  geometry.setAttribute('puff', new T.InstancedBufferAttribute(new Float32Array(puff), 4));
  geometry.setAttribute('grown', new T.InstancedBufferAttribute(new Float32Array(grown), 2));
  const { horizon, sunlight } = light.uniforms;
  const mistTime = { value: 0 };
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        streamNoise,
        horizon,
        sunlight,
        mistTime,
        windVelocity: breeze.uniforms.windVelocity,
      },
      transparent: true,
      depthWrite: false,
      fog: true,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  return (seconds: number) => {
    mistTime.value += seconds;
  };
}
