import * as T from 'three';
import { drawCoverage, mapMatrix } from './crown';

// Objects on this layer cast the close shadow. Turn castShadow off for them, or
// the wider, blurrier shadow is drawn as well.
export const closeLayer = 3;
const width = 2.2,
  size = 1024;

export type CloseShadow = ReturnType<typeof closeShadow>;
// The wide shadow map is too coarse for anything thinner than a few centimetres.
// This one covers a small area around the player at about 2 mm per texel. It
// holds coverage, not depth, so thin shadows filter smoothly.
export function closeShadow() {
  const target = new T.WebGLRenderTarget(size, size, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    anisotropy: 8,
  });
  const half = width / 2;
  const camera = new T.OrthographicCamera(-half, half, half, -half, 0.1, 2 * width);
  camera.layers.set(closeLayer);
  const solid = new T.MeshBasicMaterial({ fog: false });
  const matrix = new T.Matrix4();
  return {
    texture: target.texture,
    matrix,
    render(renderer: T.WebGLRenderer, scene: T.Scene, dir: T.Vector3, center: T.Vector3) {
      camera.position.copy(center).addScaledVector(dir, width);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      mapMatrix(camera, matrix);
      scene.overrideMaterial = solid;
      drawCoverage(renderer, scene, camera, target);
      scene.overrideMaterial = null;
    },
  };
}

// Add the close shadow to a ground or grass material, after sunVisibility.
export function closeShade(shader: T.WebGLProgramParametersWithUniforms, close: CloseShadow) {
  Object.assign(shader.uniforms, {
    closeCover: { value: close.texture },
    closeMatrix: { value: close.matrix },
  });
  const sun = 'directLight.color*=cloudSun(receiver);';
  shader.fragmentShader =
    'uniform sampler2D closeCover; uniform mat4 closeMatrix;\n' +
    shader.fragmentShader.replace(
      sun,
      `${sun}
      vec2 closeUv=(closeMatrix*vec4(receiver,1.)).xy;
      if(all(lessThan(abs(closeUv-.5),vec2(.5))))
        directLight.color*=1.-texture2D(closeCover,closeUv).a;`,
    );
}
