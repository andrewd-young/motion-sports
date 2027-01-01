import * as T from 'three';

// The phone reports its pose with Z up. three.js has Y up.
export const upright = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);
