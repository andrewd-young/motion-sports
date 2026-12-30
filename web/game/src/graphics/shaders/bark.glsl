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
float bark(vec3 world){
  vec2 p=world.xz*vec2(46.,38.)+world.yy*vec2(1.7,1.2);
  float crack=noiseAt(p+noiseAt(vec2(world.x+world.z,world.y)*6.)*1.6);
  float fiber=noiseAt(p*2.6+world.yy*12.);
  float flecks=noiseAt(p*5.+world.yy*43.);
  float patchiness=noiseAt(world.xz*1.4)-.5;
  return .44+.48*smoothstep(.25,.62,crack)+.34*fiber+.39*(flecks-.5)+.24*patchiness;
}
