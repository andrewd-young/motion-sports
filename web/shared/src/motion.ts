// The motion frame described in crates/protocol/src/lib.rs.
export type Vector = [x: number, y: number, z: number];
export type Quaternion = [x: number, y: number, z: number, w: number];
export interface Motion {
  sequence: number;
  time: number;
  rotationRate: Vector;
  acceleration: Vector;
  orientation: Quaternion;
}

export const motionFrameLength = 46;

export function encodeMotion(motion: Motion) {
  const frame = new DataView(new ArrayBuffer(motionFrameLength));
  frame.setUint16(0, motion.sequence, true);
  frame.setUint32(2, motion.time, true);
  [...motion.rotationRate, ...motion.acceleration, ...motion.orientation].forEach((value, i) => {
    frame.setFloat32(6 + 4 * i, value, true);
  });
  return frame.buffer;
}

// Whether a reading was taken after another. Numbers wrap.
export function later(sequence: number, than: number) {
  const ahead = (sequence - than) & 0xffff;
  return ahead > 0 && ahead < 0x8000;
}

export function decodeMotion(buffer: ArrayBuffer, start = 0): Motion {
  const frame = new DataView(buffer, start);
  const float = (i: number) => frame.getFloat32(6 + 4 * i, true);
  return {
    sequence: frame.getUint16(0, true),
    time: frame.getUint32(2, true),
    rotationRate: [float(0), float(1), float(2)],
    acceleration: [float(3), float(4), float(5)],
    orientation: [float(6), float(7), float(8), float(9)],
  };
}
