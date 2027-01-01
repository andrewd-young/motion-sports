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
  bool splash=puff.w<2.;
  float size=grown.x*(.5+1.5*age);
  // It billows up off the water, slows, and drifts away on the wind.
  float rise=splash ? 4.*age*(1.-age) : 1.-exp(-.85*born);
  vec3 p=foot+vec3(0.,grown.y*rise,0.);
  p.xz+=.35*windVelocity*born*age+puff.yz*(1.-exp(-1.2*born));
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  mvPosition.xy+=position.xy*size;
  at=position.xy;
  float turn=6.28*puff.x+.3*born;
  spin=vec2(cos(turn),sin(turn));
  fade=(splash ? 2.45 : .68)*smoothstep(0.,.09,age)*(1.-age)*smoothstep(1.,5.,-mvPosition.z);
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
  vec4 spray=texture2D(streamNoise,mat2(spin.x,spin.y,-spin.y,spin.x)*at*.34+spin*.5);
  float cloud=smoothstep(.18,.88,spray.a);
  float droplets=smoothstep(.74,1.,spray.b)*smoothstep(.6,1.4,fade);
  // Thin just over the water, so no edge shows where a puff goes into it.
  float amount=fade*(1.-r)*(.34*(1.-r)*cloud+.14*droplets)*smoothstep(-.18,.26,above);
  gl_FragColor=vec4(.95*horizon+.35*sunlight,min(amount,1.));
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
      // Short jets return to the pool as the finer spray blows away.
      const splash = i % 2 === 0,
        side = (rand() - 0.5) * 0.94 * width,
        ahead = 0.2 + 0.7 * rand(),
        spread = (0.25 + rand()) * force;
      foot.push(at.x - side * out.z + ahead * out.x, at.y, at.z + side * out.x + ahead * out.z);
      const life = splash ? 0.65 + 0.58 * rand() : 2.5 + 3 * rand();
      puff.push(rand(), out.x * spread, out.z * spread, life);
      grown.push(
        (0.7 + 0.8 * rand()) * (0.8 + 0.5 * force) * (splash ? 0.52 : 1),
        splash ? (9.81 / 8) * life * life : 0.18 * drop * rand(),
      );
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
      // Leave the fraction of background still visible in alpha for ambient occlusion.
      blending: T.CustomBlending,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneMinusSrcAlphaFactor,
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
