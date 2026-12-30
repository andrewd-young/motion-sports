import * as T from 'three';

const width = 84,
  near = 0.5,
  far = 320;
export const shadowSize = 3072;

// Keep an 84 m shadow window over the point of interest. Move it by whole
// texels so the edges of still shadows do not crawl.
export function sunFollower(sun: T.DirectionalLight) {
  sun.castShadow = true;
  sun.shadow.radius = 1.82;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.normalBias = 0.021;
  sun.shadow.bias = -0.00013;
  const half = width / 2;
  Object.assign(sun.shadow.camera, { left: -half, right: half, bottom: -half, top: half });
  Object.assign(sun.shadow.camera, { near, far });
  sun.shadow.camera.updateProjectionMatrix();
  const right = new T.Vector3(),
    up = new T.Vector3();
  // Align both mip levels read by the half-resolution canopy pass.
  const pitch = (4 * width) / shadowSize;
  return (dir: T.Vector3, center: T.Vector3) => {
    right.crossVectors(sun.shadow.camera.up, dir).normalize();
    up.crossVectors(dir, right).normalize();
    const u = center.dot(right),
      v = center.dot(up);
    sun.target.position
      .copy(center)
      .addScaledVector(right, Math.round(u / pitch) * pitch - u)
      .addScaledVector(up, Math.round(v / pitch) * pitch - v);
    sun.position.copy(sun.target.position).addScaledVector(dir, 160);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  };
}
