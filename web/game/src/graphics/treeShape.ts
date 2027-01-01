import type { Vector3 } from 'three';

// The main pieces of a tree at rest, in world metres. Each length of wood
// tapers from radius r to s. Leaf clusters are ellipsoids.
export interface ShapeSink {
  wood(a: Vector3, b: Vector3, r: number, s: number, branch: boolean): void;
  leaves(center: Vector3, rx: number, ry: number, rz: number): void;
}
