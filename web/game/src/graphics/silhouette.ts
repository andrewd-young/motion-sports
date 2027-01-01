import * as T from 'three';

export type Corner = [number, number, number];

// Builds a small thing to be seen from far away out of flat colored shapes, baked into a
// single static mesh.
export function silhouette() {
  const positions: number[] = [],
    colors: number[] = [];
  const unit = new T.BoxGeometry().toNonIndexed().getAttribute('position');
  const p = new T.Vector3(),
    tint = new T.Color();
  function vertex(a: number, b: number, c: number) {
    positions.push(a, b, c);
    colors.push(tint.r, tint.g, tint.b);
  }
  function beam(
    color: number,
    a: number,
    b: number,
    c: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
  ) {
    tint.setHex(color);
    const cos = Math.cos(roll),
      sin = Math.sin(roll);
    for (let i = 0; i < unit.count; i++) {
      p.fromBufferAttribute(unit, i);
      vertex(a + w * p.x * cos - h * p.y * sin, b + w * p.x * sin + h * p.y * cos, c + d * p.z);
    }
  }
  function panel(color: number, a: Corner, b: Corner, c: Corner, d: Corner) {
    tint.setHex(color);
    for (const v of [a, b, c, a, c, d]) vertex(...v);
  }
  return {
    tint,
    vertex,
    beam,
    panel,
    mesh: () => {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(
        geometry,
        new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
  };
}
