import * as T from 'three';
import { noise, random } from './random';
import type { Venue } from './venue';

// The loose stone and the cliff share their scans, shadows and swash. Bake the fragments
// together in world space so they take one draw and no new material or texture. Returns how to
// light them again once the land has been.
export function addRocks(scene: T.Scene, venue: Venue, turf: T.Material) {
  const { area, rock, height, waterline } = venue;
  if (!rock) return undefined;
  const { left, right, far, near } = area;
  const rand = random(`outcrops ${rock.scan} ${left} ${far}`);
  const boulder = new T.IcosahedronGeometry(1, 1).getAttribute('position'),
    pebble = new T.IcosahedronGeometry(1, 0).getAttribute('position');
  // All terrain tiles share their vertices: a grid in rows, then extra points for fine ground.
  // Their light includes the shade in a valley far from the camera, which the shadow map misses.
  const tile = scene.children.find(
    (obj): obj is T.Mesh => obj instanceof T.Mesh && obj.material === turf,
  )!;
  const { position, normal, landLight } = tile.geometry.attributes,
    land = tile.geometry.userData.land as number;
  let wide = 1;
  while (position.getZ(wide) === position.getZ(0)) wide++;
  function landAt(x: number, z: number) {
    let column = 0,
      row = 0;
    while (position.getX(column) < x) column++;
    while (position.getZ(row * wide) < z) row++;
    return row * wide + column;
  }
  const vertices: number[] = [],
    light: number[] = [],
    // The land that each corner takes its light from.
    from: number[] = [];
  const local = new T.Vector3(),
    tilt = new T.Euler(),
    rotation = new T.Quaternion();
  // Flatten the top and break the edges. Duplicate corners of a facet have to move alike.
  function block(x: number, z: number, radius: number, yaw: number, wet: boolean, sunk = 0.08) {
    const land = landAt(x, z),
      sun = landLight.getX(land),
      sky = landLight.getY(land),
      // Nobody sees the shape of the smallest.
      stone = radius < 0.35 ? pebble : boulder,
      floor = height(x, z) - sunk * radius,
      seed = rand() * 60,
      width = 0.54 + 0.4 * rand(),
      rise = wet ? 1.12 : (rock?.scan === 'sandstone' ? 0.38 : 0.65) + 0.45 * rand();
    tilt.set(0.36 * (rand() - 0.5), yaw, 0.44 * (rand() - 0.5), 'YXZ');
    rotation.setFromEuler(tilt);
    for (let i = 0; i < stone.count; i++) {
      local.fromBufferAttribute(stone, i);
      const chip = noise(seed + 4 * local.x, 4 * local.z + local.y);
      local.y = Math.min(0.76, local.y * 1.18) * rise;
      local.z *= width;
      local.multiplyScalar(radius * (0.87 + 0.23 * chip)).applyQuaternion(rotation);
      vertices.push(x + local.x, floor + local.y, z + local.z);
      const exposed = T.MathUtils.smoothstep(local.y / radius, -0.5, 0.5);
      from.push(land);
      light.push(sun, sky * (0.45 + 0.48 * exposed), wet ? 0.5 + 0.24 * exposed : 1);
    }
  }

  // Sample the steep faces of the terrain and inherit the light baked into the cliff.
  if (rock.scan === 'cliff') {
    const point = new T.Vector3();
    const split = random('fractures');
    let ribs = 0;
    for (let trial = 0; trial < 18000 && ribs < 180; trial++) {
      const i = Math.floor(split() * land);
      if (normal.getY(i) > 0.43) continue;
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      if (x < left || x > right || z < far || z > near || y > (venue.snow ?? Infinity) - 4)
        continue;
      if (rock.edge(x, z) > -1 || (waterline?.(x, z) ?? -Infinity) > y - 0.5) continue;
      const slope = Math.hypot(normal.getX(i), normal.getZ(i));
      if (slope < 0.1) continue;
      const dx = normal.getX(i) / slope,
        dz = normal.getZ(i) / slope;
      // Both ends of the fracture bite back into the face. Limit the exposed part to
      // the steep drop between them, below the rim and clear of the floor.
      const run = 1.6 + 1.6 * split();
      const high = height(x - dx * run, z - dz * run);
      const low = height(x + dx * run, z + dz * run);
      if (high - y < 1.35 || y - low < 1.35 || high - low < run * 3) continue;
      const width = 1.5 + 3.7 * split();
      const depth = 0.65 + 1.25 * split();
      const slant = (split() - 0.5) * 0.6;
      // Across each row: buried seam, two uneven creases, buried seam. A broad
      // shoulder near the top catches the sun above the darker, broken underside.
      const panel: number[] = [];
      for (const t of [0, 0.22 + split() * 0.24, 0.72 + split() * 0.18, 1]) {
        const h = t < 0.5 ? T.MathUtils.lerp(low, y, t * 2) : T.MathUtils.lerp(y, high, t * 2 - 1);
        for (const u of [-1, -0.52, 0.28, 1]) {
          const seam = Math.abs(u) === 1 || t === 0 || t === 1;
          const along = width * (u + (t - 0.5) * slant + 0.18 * (split() - 0.5));
          const out = run * (1 - 2 * t) + (seam ? -1.6 : depth * (0.6 + 0.55 * split()));
          point.set(x + dz * along + dx * out, h + 0.7 * u * slant, z - dx * along + dz * out);
          // A crease can turn sharply across its width. Tuck the perimeter under
          // the actual face there, even when the centre normal misses a hollow.
          if (seam) point.y = Math.min(point.y, height(point.x, point.z) - 0.7);
          panel.push(point.x, point.y, point.z);
        }
      }
      for (let j = 0; j < 12; j++) {
        if (j % 4 === 3) continue;
        for (const k of [j, j + 1, j + 4, j + 4, j + 1, j + 5]) {
          vertices.push(panel[k * 3], panel[k * 3 + 1], panel[k * 3 + 2]);
          const gap = k % 4 === 0 || k % 4 === 3 || k < 4 || k >= 12;
          from.push(i);
          light.push(landLight.getX(i), landLight.getY(i) * (gap ? 0.55 : 1), gap ? 0.66 : 1);
        }
      }
      ribs++;
    }
  }

  // Decorative geometry stays beyond the open ground or in the water. Scatter a few
  // smaller chips beside each ledge, each seated on the slope under it.
  const attempts = Math.min(1600, Math.ceil(((right - left) * (near - far)) / 52));
  let groups = 0;
  for (let i = 0; i < attempts && groups < 70; i++) {
    const x = left + rand() * (right - left),
      z = far + rand() * (near - far);
    if (rock.edge(x, z) > -0.3) continue;
    const depth = (waterline?.(x, z) ?? -Infinity) - height(x, z);
    const wet = depth > 0.3 && depth < 1.15;
    const radius = wet ? depth * 1.6 : 1.4 + 3.2 * rand();
    if (!wet && (depth > 0 || (rock.outside?.(x, z) ?? 0) < 2.5 * radius)) continue;
    // A boulder on a vertical bed looks suspended. Leave these slopes to the ribs.
    if (
      Math.abs(height(x + 1, z) - height(x - 1, z)) +
        Math.abs(height(x, z + 1) - height(x, z - 1)) >
      (wet ? 1.6 : 3)
    )
      continue;
    const yaw = rand() * Math.PI;
    block(x, z, radius, yaw, wet);
    if (!wet) {
      for (const side of [-1, 1]) {
        const distance = side * radius * (0.75 + 0.7 * rand());
        block(
          x + Math.cos(yaw) * distance,
          z - Math.sin(yaw) * distance,
          radius * (0.2 + 0.45 * rand()),
          yaw + rand(),
          false,
        );
      }
    }
    groups++;
  }

  // Small stones lie half buried along the edge of the rock, up to three together. They break
  // up its outline from afar, where the scan has blurred. A ball would pass through them, so they
  // keep out of play too.
  const loose = random(`loose stones ${left} ${far}`);
  const clear = (x: number, z: number) =>
    (rock.outside?.(x, z) ?? 0) > 1 && (waterline?.(x, z) ?? -Infinity) < height(x, z);
  for (let i = 0; i < ((right - left) * (near - far)) / 30; i++) {
    const x = left + loose() * (right - left),
      z = far + loose() * (near - far);
    if (Math.abs(rock.edge(x, z) - 0.3) > 0.9 || !clear(x, z)) continue;
    for (let j = 1 + Math.floor(loose() * 3); j > 0; j--) {
      const px = x + 2.4 * (loose() - 0.5),
        pz = z + 2.4 * (loose() - 0.5);
      if (clear(px, pz)) block(px, pz, 0.2 + 0.65 * loose() ** 3, loose() * Math.PI, false, 0.3);
    }
  }

  if (!vertices.length) return undefined;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  const baked = new T.Float32BufferAttribute(light, 3);
  geometry.setAttribute('landLight', baked);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, turf);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return () => {
    from.forEach((land, n) => baked.setX(n, landLight.getX(land)));
    baked.needsUpdate = true;
  };
}
