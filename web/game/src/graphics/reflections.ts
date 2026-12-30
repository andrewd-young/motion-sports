import * as T from 'three';

// Metal has no color of its own, so it needs surroundings to reflect. Take one
// picture of the scene from a point and give it to every metal already there.
// Other materials get their sky light from the hemisphere light instead.
export function reflections(renderer: T.WebGLRenderer, scene: T.Scene) {
  let picture: T.WebGLRenderTarget | undefined;
  return (position: T.Vector3) => {
    const generator = new T.PMREMGenerator(renderer);
    const next = generator.fromScene(scene, 0, 0.1, 1300, { position });
    generator.dispose();
    scene.traverse((object) => {
      if (!(object instanceof T.Mesh)) return;
      const material: unknown = object.material;
      if (!(material instanceof T.MeshStandardMaterial) || material.metalness < 1) return;
      material.envMap = next.texture;
      material.needsUpdate = true;
    });
    picture?.dispose();
    picture = next;
  };
}
