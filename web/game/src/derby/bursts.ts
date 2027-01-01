import * as T from 'three';
import { random } from '../graphics/random';

const most = 12,
  sparks = 80,
  // Points along the tail of each spark.
  tail = 7;

const vertexShader = `
attribute vec3 launch;
attribute vec3 born;
uniform vec4 bursts[${most}];
uniform vec3 colors[${most}];
uniform vec2 timing[${most}];
uniform float pixels;
varying vec4 tint;
void main(){
  int i=int(born.x);
  float size=bursts[i].w,age=timing[i].x/timing[i].y,t=age-.022*born.z;
  // Thrown out fast, held by the air, then drooping.
  vec3 p=bursts[i].xyz+size*(launch*(1.-exp(-4.5*t))-vec3(0.,.5*t*t,0.));
  vec4 view=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*view;
  float left=1.-smoothstep(.45+.4*born.y,1.,t);
  gl_PointSize=max(1.5,pixels*projectionMatrix[1][1]*size*.03*(.6+.6*born.y)*(1.-.1*born.z)*left/-view.z);
  // A size of 0 still draws a dot on some machines, so keep the idle ones out of view.
  if(t<0.||age>=1.)gl_Position=vec4(2.,2.,2.,1.);
  // White hot at first.
  tint=vec4(mix(vec3(2.4),colors[i]*2.2,smoothstep(0.,.2,t)),left*(1.-.12*born.z));
}`;
const fragmentShader = `
varying vec4 tint;
void main(){
  float r=length(2.*gl_PointCoord-1.);
  if(r>1.)discard;
  gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.35,1.,r)));
}`;

// Balls of sparks: small ones where the bat meets the ball, and fireworks over the bay.
// One draw for all of them, always on, so the first hit does not wait for a shader.
export function bursts(scene: T.Scene) {
  const rand = random('sparks'),
    launch: number[] = [],
    born: number[] = [];
  const way = new T.Vector3();
  for (let i = 0; i < most * sparks; i++) {
    way.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    way.multiplyScalar(0.75 + 0.25 * rand());
    const spark = rand();
    for (let k = 0; k < tail; k++) {
      launch.push(...way.toArray());
      born.push(Math.floor(i / sparks), spark, k);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(launch, 3));
  geometry.setAttribute('launch', new T.Float32BufferAttribute(launch, 3));
  geometry.setAttribute('born', new T.Float32BufferAttribute(born, 3));
  const each = <V>(make: () => V) => Array.from({ length: most }, make);
  const uniforms = {
    bursts: { value: each(() => new T.Vector4()) },
    colors: { value: each(() => new T.Color()) },
    // Age and life in seconds. Negative ages wait their turn.
    timing: { value: each(() => new T.Vector2(1, 1)) },
    pixels: { value: 1 },
  };
  const points = new T.Points(
    geometry,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 11;
  const target = new T.Vector4();
  points.onBeforeRender = (renderer) => {
    uniforms.pixels.value = renderer.getCurrentViewport(target).w;
  };
  scene.add(points);
  let next = 0;
  return {
    // Size is the radius in metres.
    start(x: number, y: number, z: number, size: number, color: number, life: number, wait = 0) {
      const i = next++ % most;
      uniforms.bursts.value[i].set(x, y, z, size);
      uniforms.colors.value[i].set(color);
      uniforms.timing.value[i].set(-wait, life);
    },
    update(seconds: number) {
      for (const time of uniforms.timing.value) time.x = Math.min(time.y, time.x + seconds);
    },
  };
}
