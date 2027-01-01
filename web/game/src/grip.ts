import * as T from 'three';

const up = new T.Vector3(0, 1, 0),
  out = new T.Vector3(0, 0, 1);

// The phone's top edge points along the handle. Align the player's heading,
// then absorb the remaining tilt and wrist roll into their grip.
export function gripAt(address: T.Quaternion, slope: number) {
  const stance = new T.Quaternion(),
    grip = new T.Quaternion(),
    tilt = new T.Quaternion(),
    tip = new T.Vector3();
  return {
    calibrate(phone: T.Quaternion) {
      tip.copy(up).applyQuaternion(phone);
      const reach = Math.hypot(tip.x, tip.z);
      const steeper = T.MathUtils.clamp(slope - Math.atan2(tip.y, reach), -0.52, 0.52);
      if (reach > 0.1)
        stance
          .setFromAxisAngle(up, Math.atan2(tip.z, tip.x))
          .premultiply(tilt.setFromAxisAngle(out, steeper));
      grip.copy(stance).multiply(phone).invert().multiply(address);
    },
    orient(phone: T.Quaternion, result: T.Quaternion) {
      result.copy(stance).multiply(phone).multiply(grip);
    },
  };
}
