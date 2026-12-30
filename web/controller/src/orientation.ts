import type { Quaternion } from 'shared/motion';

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
