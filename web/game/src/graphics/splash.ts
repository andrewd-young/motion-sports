import * as T from 'three';
import type { Daylight } from './daylight';
import { random } from './random';

const drops = 1100,
  // Seconds until every drop is back in the water.
  lasting = 1.6;

const vertexShader = `
#include <fog_pars_vertex>
attribute vec3 launch;
attribute vec2 born;
uniform float age,size,pixels;
varying float shade,stretch;
varying vec2 along;
void main(){
  float t=age-born.x;
  // The drops hang a little longer than gravity allows, so there is time to see them.
  vec3 p=size*(position+launch*t-vec3(0.,3.6*t*t,0.));
  shade=.75+.5*fract(born.x*91.7+born.y*37.3);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  // Fast drops blur into streaks along their path.
  vec3 going=mat3(modelViewMatrix)*(launch-vec3(0.,7.2*t,0.));
  along=normalize(going.xy+1e-5)*vec2(1.,-1.);
  stretch=1.+.7*length(going.xy);
  // At least a pixel or so wide, however far away.
  float wide=max(1.3,pixels*projectionMatrix[1][1]*born.y*sqrt(size)/-mvPosition.z);
  gl_PointSize=t>0.&&p.y>-.05?wide*stretch:0.;
  #include <fog_vertex>
}`;
const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
uniform vec3 horizon,zenith,sunlight;
varying float shade,stretch;
varying vec2 along;
void main(){
  vec2 q=2.*gl_PointCoord-1.;
  q=vec2(dot(q,along),stretch*dot(q,vec2(-along.y,along.x)));
  float r=dot(q,q);
  if(r>1.)discard;
  // Drops show the sky around them, and glint in the middle.
  vec3 color=mix(1.3*horizon,zenith,.2*shade)+.3*sunlight*smoothstep(.6,0.,r);
  gl_FragColor=vec4(shade*color,.8*(1.-smoothstep(.2,1.,r)));
  #include <fog_fragment>
}`;

// Drops thrown up where something falls into water: a crown at once, then the jet that
// shoots up as the hole it made closes. Built once and played again for each splash.
export function splash(scene: T.Scene, light: Daylight, level: number) {
  const rand = random('splash'),
    position: number[] = [],
    launch: number[] = [],
    born: number[] = [];
  for (let i = 0; i < drops; i++) {
    const a = rand() * 2 * Math.PI,
      jet = i % 5 < 2,
      out = jet ? 0.32 * rand() : 0.6 + 1.1 * rand(),
      from = jet ? 0.07 * rand() : 0.16;
    position.push(from * Math.cos(a), 0, from * Math.sin(a));
    // Drops at the foot of the jet and the crown leave more slowly than the first.
    const up = jet ? 4.6 * Math.sqrt(rand()) : 1.4 + 2 * rand();
    launch.push(out * Math.cos(a), up, out * Math.sin(a));
    born.push(jet ? 0.12 + 0.2 * rand() : 0.06 * rand(), 0.006 + 0.022 * rand() ** 2);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('launch', new T.Float32BufferAttribute(launch, 3));
  geometry.setAttribute('born', new T.Float32BufferAttribute(born, 2));
  const { horizon, zenith, sunlight } = light.uniforms;
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    age: { value: lasting },
    size: { value: 1 },
    pixels: { value: 1 },
    horizon,
    zenith,
    sunlight,
  };
  const spray = new T.Points(
    geometry,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
      fog: true,
    }),
  );
  spray.frustumCulled = false;
  spray.visible = false;
  spray.renderOrder = 2;
  // Set the size of a point from the height of whatever it is drawn to.
  const target = new T.Vector4();
  spray.onBeforeRender = (renderer) => {
    uniforms.pixels.value = renderer.getCurrentViewport(target).w;
  };
  scene.add(spray);
  return {
    // Drops fly about 1.5 m up at size 1.
    start(x: number, z: number, size: number) {
      spray.position.set(x, level, z);
      spray.rotation.y = x + z;
      uniforms.size.value = size;
      uniforms.age.value = 0;
      spray.visible = true;
    },
    update(seconds: number) {
      if (!spray.visible) return;
      uniforms.age.value += seconds;
      spray.visible = uniforms.age.value < lasting;
    },
  };
}
