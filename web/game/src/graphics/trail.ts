import * as T from 'three';

const vertexShader = (step: number) => `
attribute vec3 along;
attribute float side;
uniform float now,landed;
varying float across,strength;
void main(){
  // Two vertices per step of the flight.
  float at=float(gl_VertexID/2)*${step},age=now-at;
  // Keep a full flight line against the sky. After impact let it disappear
  // from the tail, keeping only a short trace of the roll behind the ball.
  float roll=smoothstep(0.,.65,now-landed);
  float recent=1.-smoothstep(.25,1.65,age);
  strength=mix(.62+.38*recent,.75*recent,roll);
  float tip=smoothstep(0.,.055,age);
  strength*=tip;
  across=side;
  vec4 p=modelViewMatrix*vec4(position,1.);
  // Along the ground, come forward out of the turf without moving on the page.
  if(at>=landed)p.xyz*=1.-min(.06,.01-.0015*p.z);
  // Face the camera. The line narrows into the distance like a real ribbon, which
  // shows how far away the ball is, but never gets too thin or thick to look at.
  vec3 edge=cross(mat3(modelViewMatrix)*along,p.xyz);
  p.xyz+=edge/max(length(edge),1e-6)*side*mix(.2,1.,tip)*(1.-.45*roll)*clamp(.17,-p.z*.0022,-p.z*.013);
  gl_Position=projectionMatrix*p;
}`;
const fragmentShader = `
uniform vec3 color;
uniform float opacity;
varying float across,strength;
void main(){
  // A solid core inside a faint glow.
  float edge=abs(across);
  float cover=max(1.-smoothstep(.3,.5,edge),.3*(1.-edge)*(1.-edge));
  gl_FragColor=vec4(1.4*color,opacity*cover*strength);
}`;

// Red shows against pale sky, water, sand and turf alike. Lighter colors are lost in the haze.
const red = new T.Color(0xff1622);

// The line a ball leaves in the air and along the ground, like a broadcast shot tracer:
// taper just before the ball so it stands out against the ground.
export function flightTrail(scene: T.Scene, step: number) {
  const uniforms = {
    now: { value: 0 },
    landed: { value: 0 },
    opacity: { value: 1 },
    color: { value: red.clone() },
  };
  const line = new T.Mesh(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      vertexShader: vertexShader(step),
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  line.visible = false;
  scene.add(line);
  let stopped = 0,
    // Seconds after stopping until the line has gone. It would hide a splash.
    fade = 0;
  return {
    start(shot: { path: Float32Array; landed: number; stopped: number; wet: boolean }) {
      stopped = shot.stopped;
      uniforms.color.value.copy(red);
      uniforms.landed.value = shot.landed;
      fade = shot.wet ? 0.35 : 1.6;
      const { path } = shot;
      const count = path.length / 3;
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
        1 - T.MathUtils.smoothstep(seconds, stopped + 0.12 * fade, stopped + fade);
      line.geometry.setDrawRange(0, 6 * Math.floor(Math.min(seconds, stopped) / step));
      line.visible = uniforms.opacity.value > 0;
    },
    // Another color for the rest of this flight.
    tint(color: number) {
      uniforms.color.value.set(color);
    },
    hide() {
      line.visible = false;
    },
  };
}
