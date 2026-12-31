import * as T from 'three';

// The picture has the sky in it, so leave out the hemisphere light, which three.js would
// add to both the reflection and the diffuse light.
function onlyPicture(shader: T.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_fragment_maps>',
    'irradiance=radiance=vec3(0.);\n#include <lights_fragment_maps>',
  );
}

// Metal has no color of its own, so it needs surroundings to reflect. Take one
// picture of the scene from a point and give it to everything already there that is at
// least partly metal. Other materials get their sky light from the hemisphere light instead.
export function reflections(renderer: T.WebGLRenderer, scene: T.Scene) {
  let picture: T.WebGLRenderTarget | undefined;
  return (position: T.Vector3) => {
    const generator = new T.PMREMGenerator(renderer);
    const next = generator.fromScene(scene, 0, 0.1, 1300, { position });
    generator.dispose();
    scene.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      const material: unknown = object.material;
      if (!(material instanceof T.MeshStandardMaterial) || !material.metalness) return;
      material.envMap = next.texture;
      material.onBeforeCompile = onlyPicture;
      material.needsUpdate = true;
    });
    picture?.dispose();
    picture = next;
  };
}
