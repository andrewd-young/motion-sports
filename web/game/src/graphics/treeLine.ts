import * as T from 'three';
import { conifer } from './conifer';
import { crownBase, crownLayer, drawCoverage } from './crown';
import { transmit, treeWind } from './leaves';
import { noise, random } from './random';
import bendShader from './shaders/breeze.glsl?raw';
import density from './shaders/density.glsl?raw';
import portrait from './shaders/portrait.glsl?raw';
import standing from './shaders/standing.glsl?raw';
import windShader from './shaders/wind.glsl?raw';
import { sprays } from './sprays';
import type { Venue } from './venue';
import { woodwork } from './woodwork';

// Each picture is of one pine this tall, in metres, with room for its widest boughs.
const kinds = 4,
  posed = 12,
  wide = 9.6,
  high = 12.8;

// Pictures of real pines from the side, next to each other: color times coverage.
function portraits(renderer: T.WebGLRenderer) {
  const scene = new T.Scene(),
    needles = sprays.needle();
  const paint = (defines: Record<string, string>) =>
    new T.ShaderMaterial({
      defines,
      uniforms: { needles: { value: needles.map } },
      vertexShader: `varying vec2 at; varying vec3 tint; varying float front;
        void main(){
          vec4 p=vec4(position,1.);
          tint=vec3(.085,.06,.042);
          #ifdef USE_INSTANCING
            p=instanceMatrix*p;
            tint=instanceColor;
          #endif
          p=modelMatrix*p;
          at=uv;
          front=p.z;
          gl_Position=projectionMatrix*viewMatrix*p;
        }`,
      fragmentShader: portrait,
      side: T.DoubleSide,
    });
  const leaf = paint({ NEEDLES: '' }),
    bark = paint({});
  const made: { dispose(): void }[] = [leaf, bark, needles.map, needles.near, needles.far];
  for (let i = 0; i < kinds; i++) {
    const wood = woodwork('cedar'),
      poses: T.Matrix4[] = [],
      colors: T.Color[] = [];
    // Where it stands is its seed.
    const x = 7 * i;
    conifer(
      {
        grow: () => ({
          wood,
          spray(_, at, turn, size, color) {
            poses.push(new T.Matrix4().compose(at, turn, new T.Vector3().setScalar(size)));
            colors.push(color.clone());
          },
        }),
      },
      { x, z: 0, radius: 2.7 + 0.15 * i, height: posed, habit: 'pine' },
      () => 0,
    );
    const { mesh: trunk } = wood.mesh(bark),
      boughs = new T.InstancedMesh(needles.near, leaf, poses.length);
    poses.forEach((pose, k) => {
      boughs.setMatrixAt(k, pose);
      boughs.setColorAt(k, colors[k]);
    });
    for (const mesh of [trunk, boughs]) {
      mesh.position.x = (i + 0.5) * wide - x;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    made.push(trunk.geometry, boughs);
  }
  const camera = new T.OrthographicCamera(0, kinds * wide, high, 0, 0, 40);
  camera.position.z = 20;
  const [width, height] = [2048, 683],
    target = new T.WebGLRenderTarget(width, height, { samples: 4 });
  drawCoverage(renderer, scene, camera, target);
  // Keep a copy, since what is drawn on the graphics card is lost with the WebGL context.
  const pixels = new Uint8Array(4 * width * height);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  for (const each of [...made, target]) each.dispose();
  const picture = new T.DataTexture(pixels, width, height);
  picture.minFilter = T.LinearMipmapLinearFilter;
  picture.magFilter = T.LinearFilter;
  picture.generateMipmaps = true;
  picture.anisotropy = 4;
  picture.needsUpdate = true;
  return picture;
}

function materials(picture: T.Texture, crowns: T.Texture) {
  const vary = 'varying vec4 standing; varying float across;\n';
  const stand = `#define KINDS ${kinds}\n` + vary + windShader + 'uniform vec3 leafEye;\n';
  const pose = standing.replace('#include <breeze>', bendShader);
  const uniforms = { ...treeWind, portraits: { value: picture } };
  const leaf = new T.MeshLambertMaterial({ alphaTest: 0.4, alphaToCoverage: true });
  leaf.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = stand + shader.vertexShader.replace('#include <begin_vertex>', pose);
    shader.fragmentShader =
      vary +
      'uniform sampler2D portraits;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec4 seen=texture2D(portraits,standing.xy,-.5);
          vec3 root=seen.rgb/max(seen.a,.001);
          diffuseColor.rgb*=root*root;
          // Thin boughs average away in the small copies.
          diffuseColor.a*=seen.a*(1.+.5*smoothstep(60.,220.,vViewPosition.z));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          // Lit as the cone that its crown fills.
          `float side=clamp(across/(1.02-.9*standing.y),-.95,.95);
          vec3 cone=vec3(standing.w*side,.5,-standing.z*side)
            +vec3(standing.z,0.,standing.w)*sqrt(1.-side*side);
          normal=normalize((viewMatrix*vec4(cone,0.)).xyz);`,
        );
  };
  transmit(leaf, crowns);
  const shade = new T.ShaderMaterial({
    vertexShader: `${stand}varying vec2 tex; varying float height;
      void main(){
        ${pose}
        vec4 world=instanceMatrix*vec4(transformed,1.);
        height=world.y;
        tex=standing.xy;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: density,
    // One picture stands for a whole crown of sprays.
    defines: { DEPTH: '.8' },
    uniforms: { ...uniforms, sprayMap: { value: picture }, crownBase },
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  return { leaf, shade };
}

// Beyond the detailed forest a picture of a pine will do. Draw them all at once, thinning
// out on exposed slopes and near snow.
export function treeLine(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  venue: Venue,
  crowns: T.Texture,
) {
  const {
    area: { left, right, far, near },
    height,
    snow = Infinity,
  } = venue;
  if (!venue.treeLine) return;
  const rand = random(`treeline ${left} ${far}`);
  const poses: T.Matrix4[] = [],
    tints: T.Color[] = [];
  const margin = 160;
  for (let i = 0; i < 11000 && poses.length < 4800; i++) {
    const x = left - margin + rand() * (right - left + 2 * margin),
      z = far - margin + rand() * (near - far + 2 * margin),
      stand = noise(x * 0.027, z * 0.027 + 4);
    if (stand < 0.46 || !venue.treeLine(x, z)) continue;
    const y = height(x, z);
    if (y > snow - 6 || Math.hypot(height(x + 2, z) - y, height(x, z + 2) - y) > 1.45) continue;
    const tall = (4 + rand() * 8 + 3 * stand) * T.MathUtils.smoothstep(snow - y, 0, 28);
    poses.push(new T.Matrix4().makeScale(tall, tall, tall).setPosition(x, y - 0.02 * tall, z));
    const warm = rand(),
      value = 0.66 + rand() * 0.58;
    tints.push(new T.Color(0.88 + 0.3 * warm, 1, 1.1 - 0.25 * warm).multiplyScalar(value));
  }
  if (!poses.length) return;
  const { leaf, shade } = materials(portraits(renderer), crowns);
  // Rows of corners for the wind to bend it at.
  const card = new T.PlaneGeometry(wide / posed, high / posed, 1, 4).translate(
    0,
    high / posed / 2,
    0,
  );
  const mesh = new T.InstancedMesh(card, leaf, poses.length),
    cover = new T.InstancedMesh(card, shade, poses.length);
  poses.forEach((pose, i) => {
    mesh.setMatrixAt(i, pose);
    mesh.setColorAt(i, tints[i]);
  });
  cover.instanceMatrix = mesh.instanceMatrix;
  cover.layers.set(crownLayer);
  mesh.receiveShadow = true;
  mesh.add(cover);
  scene.add(mesh);
}
