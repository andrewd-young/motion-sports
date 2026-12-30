float grain(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// World-anchored value noise with features about one unit wide.
float noiseAt(vec2 p) {
  vec2 cell = floor(p);
  vec2 w = smoothstep(vec2(0), vec2(1), fract(p));
  return mix(
    mix(grain(cell), grain(cell + vec2(1, 0)), w.x),
    mix(grain(cell + vec2(0, 1)), grain(cell + 1.0), w.x),
    w.y
  );
}
