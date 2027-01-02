import * as T from 'three';
import { paintedStone } from './materials';
import { merged } from './merged';

const tall = 21,
  // Metres the beam shows, and seconds for it to go all the way around.
  reach = 110,
  round = 12;

const vertexShader = `
varying vec3 facing,toward;
varying float along;
void main(){
  vec4 view=modelViewMatrix*vec4(position,1.);
  facing=normalMatrix*normal;
  toward=-view.xyz;
  along=uv.y;
  gl_Position=projectionMatrix*view;
}`;
// Light with no surface to it. It is as bright as it is deep to look through, so it fades
// out at its own edges.
function glowing(strength: number, color: number, brightness: string) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader: `
uniform vec3 color;
uniform float strength;
varying vec3 facing,toward;
varying float along;
void main(){
  float depth=abs(dot(normalize(facing),normalize(toward)));
  gl_FragColor=vec4(color*strength*(${brightness}),1.);
}`,
    uniforms: { color: { value: new T.Color(color) }, strength: { value: strength } },
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

// A working light: painted stone, a railed gallery, a glazed lantern and a keeper's cottage.
// Its foot is at the origin.
export function lighthouse() {
  const group = new T.Group();
  const matte = (color: number, roughness = 0.85) =>
    new T.MeshStandardMaterial({ color, roughness });
  const iron = matte(0x232b30, 0.6),
    stone = matte(0x8b867b),
    white = matte(0xe6e0d2),
    dark = matte(0x1a2228, 0.35),
    slate = matte(0x4b5358),
    // Panes with someone home.
    lit = new T.MeshStandardMaterial({ color: 0x1a2228, emissive: 0xff9a3c, roughness: 0.35 });
  function add(geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  // The walls lean in, most of all near the ground.
  const radius = (y: number) => 2.15 + 1.35 * (1 - y / tall) ** 1.7;
  const wall = Array.from({ length: 25 }, (_, i) => {
    const y = (i * tall) / 24;
    return new T.Vector2(radius(y), y);
  });
  const red = '#a63d2e',
    cream = '#ece5d6';
  add(
    new T.LatheGeometry(wall, 48),
    new T.MeshStandardMaterial({
      map: paintedStone([cream, red, cream, red, cream]),
      roughness: 0.9,
    }),
  );
  add(new T.CylinderGeometry(3.75, 4, 3, 40), stone, 0, -1.1);

  // Windows climb with the stair, and a door faces the field.
  const windows: [height: number, angle: number][] = [
    [5.5, 0.3],
    [10, -0.35],
    [14.5, 0.25],
    [18.3, -0.2],
  ];
  for (const [i, [y, angle]] of windows.entries()) {
    const out = radius(y),
      pane = new T.Group();
    pane.position.set(out * Math.sin(angle), y, out * Math.cos(angle));
    pane.rotation.y = angle;
    for (const [material, w, h, d] of [
      [stone, 1, 1.6, 0.28],
      [i % 2 ? dark : lit, 0.66, 1.25, 0.34],
      [white, 0.06, 1.25, 0.38],
      [white, 0.66, 0.06, 0.38],
    ] as const)
      pane.add(new T.Mesh(new T.BoxGeometry(w, h, d), material));
    group.add(pane);
  }
  add(new T.BoxGeometry(1.7, 2.7, 0.5), stone, 0, 1.5, radius(1.5) - 0.02);
  add(new T.BoxGeometry(1.15, 2.2, 0.56), matte(0x2d5a50), 0, 1.3, radius(1.5));

  // The gallery, on a corbelled lip.
  add(new T.CylinderGeometry(3, 2.15, 0.9, 40), white, 0, tall + 0.1);
  add(new T.CylinderGeometry(3.1, 3.1, 0.16, 40), iron, 0, tall + 0.62);
  const post = new T.CylinderGeometry(0.035, 0.035, 1.15, 6);
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10;
    add(post, iron, 2.95 * Math.sin(a), tall + 1.25, 2.95 * Math.cos(a));
  }
  for (const y of [0.5, 0.85, 1.15])
    add(new T.TorusGeometry(2.95, 0.03, 5, 40).rotateX(Math.PI / 2), iron, 0, tall + 0.7 + y);

  // The lantern: a lens behind glass, under an iron dome.
  add(new T.CylinderGeometry(1.5, 1.5, 0.8, 24), white, 0, tall + 1.1);
  const lens = new T.MeshStandardMaterial({
    color: 0xc9d2cc,
    emissive: 0xffc46a,
    roughness: 0.2,
  });
  add(new T.SphereGeometry(0.62, 20, 14).scale(1, 1.35, 1), lens, 0, tall + 2.55);
  add(
    new T.CylinderGeometry(1.42, 1.42, 2.1, 12, 1, true),
    new T.MeshStandardMaterial({
      color: 0xa9c4cc,
      roughness: 0.08,
      transparent: true,
      opacity: 0.32,
      side: T.DoubleSide,
    }),
    0,
    tall + 2.5,
  ).castShadow = false;
  const bar = new T.BoxGeometry(0.07, 2.1, 0.07);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    add(bar, iron, 1.45 * Math.sin(a), tall + 2.5, 1.45 * Math.cos(a));
  }
  const dome = [
    [1.85, 0],
    [1.8, 0.14],
    [1.5, 0.62],
    [0.95, 1.1],
    [0.34, 1.38],
    [0.24, 1.6],
    [0.3, 1.8],
    [0, 2.05],
  ].map(([r, y]) => new T.Vector2(r, y));
  add(new T.LatheGeometry(dome, 32), matte(0x7c2f25, 0.55), 0, tall + 3.5);
  add(new T.CylinderGeometry(0.02, 0.03, 1.5, 5), iron, 0, tall + 6.1);

  // The keeper's cottage.
  const cottage = new T.Group(),
    gable = new T.Shape();
  gable.moveTo(-2.1, 0).lineTo(2.1, 0).lineTo(2.1, 2.5).lineTo(0, 4.3).lineTo(-2.1, 2.5);
  const house = new T.Mesh(
    new T.ExtrudeGeometry(gable, { depth: 6, bevelEnabled: false }).translate(0, 0, -3),
    white,
  );
  cottage.add(house);
  for (const side of [-1, 1]) {
    const roof = new T.Mesh(new T.BoxGeometry(3.15, 0.16, 6.6), slate);
    roof.position.set(side * 1.18, 3.42, 0);
    roof.rotation.z = -side * 0.709;
    cottage.add(roof);
    for (const z of [-1.7, 1.7]) {
      const window = new T.Mesh(new T.BoxGeometry(0.1, 1, 0.8), side < 0 ? lit : dark);
      window.position.set(side * 2.1, 1.5, z);
      cottage.add(window);
    }
  }
  const chimney = new T.Mesh(new T.BoxGeometry(0.6, 1.5, 0.6), stone);
  chimney.position.set(0, 4.6, -2.3);
  cottage.add(chimney);
  cottage.traverse((part) => {
    part.castShadow = part.receiveShadow = true;
  });
  cottage.position.set(-6.3, -0.5, 1);
  cottage.rotation.y = 1.25;
  group.add(cottage);
  merged(group);

  // The glow around the lantern. A ball of it stands in front from every side.
  const glow = glowing(0, 0xffc074, '.22*pow(depth,5.)+.9*pow(depth,40.)'),
    halo = new T.Mesh(new T.SphereGeometry(5, 32, 20), glow);
  halo.position.y = tall + 2.55;
  // Two beams, back to back, in the haze. Samples on the far rim can land just past its end.
  const shaft = new T.CylinderGeometry(6.5, 0.6, reach, 40, 1, true)
      .rotateX(Math.PI / 2)
      .translate(0, 0, reach / 2 + 1.5),
    haze = glowing(0, 0xffdca6, 'depth*depth*pow(max(0.,1.-along),1.6)/(1.+3.*along)'),
    beams = new T.Group();
  haze.side = T.DoubleSide;
  beams.add(new T.Mesh(shaft, haze), new T.Mesh(shaft.clone().rotateY(Math.PI), haze));
  beams.position.y = halo.position.y;
  group.add(halo, beams);
  let level = 0;
  function turn(seconds: number) {
    beams.rotation.y = (beams.rotation.y + (seconds * 2 * Math.PI) / round) % (2 * Math.PI);
    // It flashes as a beam passes over the field.
    glow.uniforms.strength.value = level * (0.5 + 0.7 * Math.cos(beams.rotation.y) ** 30);
  }
  // Level is how bright its light is, from 0 to 1.
  function dim(to: number) {
    level = to;
    halo.visible = beams.visible = level > 0;
    lit.emissiveIntensity = 0.9 * level;
    lens.emissiveIntensity = 5 * level;
    haze.uniforms.strength.value = 0.16 * level;
    turn(0);
  }
  return { group, turn, dim };
}
