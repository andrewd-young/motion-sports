import type { Quaternion, Vector } from 'shared/motion';

// Turn the angles of a deviceorientation event, in degrees, into a rotation
// from the phone's axes to the earth's (Z up). The angles jump when the phone
// points straight up, so convert them before doing anything else.
export function toQuaternion(alpha: number, beta: number, gamma: number): Quaternion {
  const half = Math.PI / 360;
  const cx = Math.cos(beta * half),
    sx = Math.sin(beta * half),
    cy = Math.cos(gamma * half),
    sy = Math.sin(gamma * half),
    cz = Math.cos(alpha * half),
    sz = Math.sin(alpha * half);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

// Turn a pose onward for this many seconds at a rate about the phone's own axes,
// in degrees a second.
export function advance([x, y, z, w]: Quaternion, rate: Vector, seconds: number): Quaternion {
  const speed = Math.hypot(...rate);
  if (!speed) return [x, y, z, w];
  const half = (speed * seconds * Math.PI) / 360,
    [a, b, c] = rate.map((part) => (part / speed) * Math.sin(half)) as Vector,
    d = Math.cos(half);
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
}
