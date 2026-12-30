import * as T from 'three';
import { step, type Shot } from './golfFlight';

const vertexShader = `
attribute vec3 along;
attribute float side;
uniform float now;
varying float across,fresh;
void main(){
  // Two vertices per step of the flight.
  float age=now-float(gl_VertexID/2)*${step};
  fresh=clamp(1.-age/2.2,0.,1.);
  across=side;
  vec4 p=modelViewMatrix*vec4(position,1.);
  // Face the camera. The line narrows into the distance like a real ribbon, which
  // shows how far away the ball is, but never gets too thin or thick to look at.
  vec3 edge=cross(mat3(modelViewMatrix)*along,p.xyz);
  p.xyz+=edge/max(length(edge),1e-6)*side*clamp(.17,-p.z*.0022,-p.z*.013);
  gl_Position=projectionMatrix*p;
}`;
const fragmentShader = `
uniform vec3 color;
uniform float opacity;
varying float across,fresh;
void main(){
  // A solid core inside a faint glow.
  float edge=abs(across);
  float cover=max(1.-smoothstep(.3,.5,edge),.3*(1.-edge)*(1.-edge));
  gl_FragColor=vec4(1.4*color,opacity*cover*mix(.6,1.,fresh));
}`;

// The line a ball leaves in the air, like a broadcast shot tracer: brightest at the
// ball, fainter where it is older but never lost, and gone soon after landing.
export function golfTrail(scene: T.Scene) {
  const uniforms = {
    now: { value: 0 },
    opacity: { value: 1 },
    color: { value: new T.Color(0xff1622) },
  };
  const line = new T.Mesh(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  line.visible = false;
  scene.add(line);
  let landed = 0,
    // Seconds after landing until the line has gone. It would hide a splash.
    fade = 0;
  return {
    start(shot: Shot) {
      landed = shot.landed;
      fade = shot.wet ? 0.35 : 1.6;
      const { path } = shot;
      const count = Math.max(2, Math.round(landed / step));
      const positions = new Float32Array(count * 6),
        along = new Float32Array(count * 6),
        side = new Float32Array(count * 2),
        indices: number[] = [];
      for (let i = 0; i < count; i++) {
        const before = 3 * Math.max(0, i - 1),
          after = 3 * Math.min(count - 1, i + 1);
        for (let c = 0; c < 3; c++) {
          positions[i * 6 + c] = positions[i * 6 + 3 + c] = path[i * 3 + c];
          along[i * 6 + c] = along[i * 6 + 3 + c] = path[after + c] - path[before + c];
        }
        side[i * 2] = -1;
        side[i * 2 + 1] = 1;
        const k = i * 2;
        if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
      line.geometry.dispose();
      line.geometry = new T.BufferGeometry();
      line.geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
      line.geometry.setAttribute('along', new T.BufferAttribute(along, 3));
      line.geometry.setAttribute('side', new T.BufferAttribute(side, 1));
      line.geometry.setIndex(indices);
      line.geometry.setDrawRange(0, 0);
    },
    // Draw the line as it stands this many seconds after the strike.
    update(seconds: number) {
      uniforms.now.value = seconds;
      uniforms.opacity.value =
        1 - T.MathUtils.smoothstep(seconds, landed + 0.12 * fade, landed + fade);
      line.geometry.setDrawRange(0, 6 * Math.floor(Math.min(seconds, landed) / step));
      line.visible = uniforms.opacity.value > 0;
    },
    hide() {
      line.visible = false;
    },
  };
}
