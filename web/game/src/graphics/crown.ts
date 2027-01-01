import * as T from 'three';
import { shadowSize } from './sun';
import { cloudLight } from './clouds';
import shadow from './shaders/cloudShadow.glsl?raw';
import transmission from './shaders/transmission.glsl?raw';
import crown from './shaders/crown.glsl?raw';

export const crownLayer = 2;
// Ground level that canopy shade is measured from. Follows the view over hills.
export const crownBase = { value: 0 };

// Match Three's directional depth camera exactly. Only the moving twig fans
// write this target. Filtering their coverage avoids binary cutout shimmer.
export function crownMap(sun: T.DirectionalLight) {
  const camera = sun.shadow.camera.clone();
  camera.layers.set(crownLayer);
  const target = new T.WebGLRenderTarget(shadowSize / 2, shadowSize / 2, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  return {
    texture: target.texture,
    render(renderer: T.WebGLRenderer, scene: T.Scene) {
      camera.position.copy(sun.position);
      camera.lookAt(sun.target.position);
      drawCoverage(renderer, scene, camera, target);
    },
  };
}

// Draw only the camera's layers, leaving alpha at 0 where nothing is drawn.
export function drawCoverage(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  target: T.WebGLRenderTarget,
) {
  const previous = renderer.getRenderTarget(),
    alpha = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(previous);
  renderer.setClearAlpha(alpha);
}

const toMap = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
// From world space to a camera's 0-1 texture coordinates.
export function mapMatrix(camera: T.Camera, out: T.Matrix4) {
  out.multiplyMatrices(toMap, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}

export type Grove = ReturnType<typeof groveMap>;
// Red holds the leaves' density. Green is 1 where something solid stands, and blue is how high
// its top is there. Of all the points along one ray of sun, those below the top are in its shade.
// The ground has no texture unit to spare for a depth map.
const solidDepth = 128;
function solidMaterial() {
  return new T.ShaderMaterial({
    vertexShader: `varying float top;
      void main(){
        #include <begin_vertex>
        #include <project_vertex>
        vec4 world=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          world=instanceMatrix*world;
        #endif
        top=(modelMatrix*world).y;
      }`,
    fragmentShader: `varying float top;
      void main(){gl_FragColor=vec4(0.,1.,max(0.,top+${solidDepth}.),0.);}`,
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: T.CustomBlending,
    blendEquation: T.MaxEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
}
// Draw only what casts a shadow.
function drawSolids(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
  const hidden: [T.Object3D, number][] = [],
    clear = renderer.autoClear;
  scene.traverse((object) => {
    if (object instanceof T.Mesh && object.castShadow) return;
    hidden.push([object, object.layers.mask]);
    object.layers.mask = 0;
  });
  const solid = solidMaterial();
  scene.overrideMaterial = solid;
  camera.layers.set(0);
  renderer.autoClear = false;
  renderer.render(scene, camera);
  renderer.autoClear = clear;
  scene.overrideMaterial = null;
  solid.dispose();
  for (const [object, mask] of hidden) object.layers.mask = mask;
}

// One still picture of the shade of every tree and everything solid, over the whole venue. It
// takes over on the ground where the sharp, moving shade around the player ends.
export function groveMap() {
  const target = new T.WebGLRenderTarget(2048, 2048, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const matrix = new T.Matrix4();
  return {
    texture: target.texture,
    matrix,
    render(
      renderer: T.WebGLRenderer,
      scene: T.Scene,
      dir: T.Vector3,
      center: T.Vector3,
      radius: number,
    ) {
      // Heights need float targets. Without them, keep the shade of leaves alone.
      const solids = renderer.extensions.has('EXT_color_buffer_float');
      if (!solids) target.texture.type = T.UnsignedByteType;
      const camera = new T.OrthographicCamera(-radius, radius, radius, -radius, 1, 4 * radius);
      camera.layers.set(crownLayer);
      camera.position.copy(center).addScaledVector(dir, 2 * radius);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      mapMatrix(camera, matrix);
      // Count leaves at every height, however hilly the ground is.
      const base = crownBase.value;
      crownBase.value = -1e4;
      drawCoverage(renderer, scene, camera, target);
      crownBase.value = base;
      if (!solids) return;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      drawSolids(renderer, scene, camera);
      renderer.setRenderTarget(previous);
    },
  };
}
// Add the still shade to a ground material, after sunVisibility.
export function groveShade(shader: T.WebGLProgramParametersWithUniforms, grove: Grove) {
  Object.assign(shader.uniforms, {
    groveDepth: { value: grove.texture },
    groveMatrix: { value: grove.matrix },
  });
  const near = 'directLight.color*=throughCrown(vDirectionalShadowCoord[ i ].xy,receiver.y);';
  shader.fragmentShader =
    'uniform sampler2D groveDepth; uniform mat4 groveMatrix;\n' +
    shader.fragmentShader.replace(
      near,
      `${near}
      vec2 nearby=abs(vDirectionalShadowCoord[ i ].xy-.5);
      float beyond=smoothstep(.39,.49,max(nearby.x,nearby.y));
      vec2 groveUv=(groveMatrix*vec4(receiver,1.)).xy;
      if(beyond>0.&&all(lessThan(abs(groveUv-.5),vec2(.5)))){
        vec3 shade=texture2D(groveDepth,groveUv).rgb;
        float above=shade.b/max(shade.g,.01)-${solidDepth}.-receiver.y;
        directLight.color*=exp2(-vec3(6.6,5.6,8.)*beyond*shade.r)
          *(1.-beyond*shade.g*smoothstep(.15,.5,above));
      }`,
    );
}

// Put code after all that shades the sun, and before its light is used. Mark is something the
// shader does only to the sun.
export function beforeLit(shader: string, mark: string, code: string) {
  const at = shader.indexOf('RE_Direct(', shader.indexOf(mark));
  return shader.slice(0, at) + code + '\n' + shader.slice(at);
}

// Only modulate the sun after Three has applied solid blockers.
export function sunVisibility(
  shader: T.WebGLProgramParametersWithUniforms,
  texture: T.Texture | null,
  lights: string,
) {
  Object.assign(shader.uniforms, cloudLight);
  if (texture) Object.assign(shader.uniforms, { crownDepth: { value: texture }, crownBase });
  const end = 'vDirectionalShadowCoord[ i ] ) : 1.0;';
  shader.fragmentShader =
    shadow +
    (texture ? crown : '') +
    '\n' +
    shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      lights.replace(
        end,
        end +
          `
    vec3 receiver=cameraPosition-vViewPosition*mat3(viewMatrix);
    directLight.color*=cloudSun(receiver);
    ` +
          (texture
            ? 'directLight.color*=throughCrown(vDirectionalShadowCoord[ i ].xy,receiver.y);'
            : ''),
      ),
    );
}

// Leaves of trees and ground plants glow alike when the sun is behind them.
export function transmitSun(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_fragment_end>',
    '#include <lights_fragment_end>\n' + transmission,
  );
}
