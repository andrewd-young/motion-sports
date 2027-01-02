uniform sampler2D tWaves;
// A band is drawn twice, turned and at scales with no common multiple, so that its tile
// never lines up with itself. Slopes are 1 on average, before the sea's own strength.
const mat2 wavesTurn=mat2(.921,.390,-.390,.921);
vec4 wavesAt(vec2 uv){return texture2D(tWaves,uv)*8.-4.;}
vec2 longWaves(vec2 xz){
  vec2 a=wavesAt(xz/LONG_TILE).xy,b=wavesAt(wavesTurn*xz/(LONG_TILE*1.618)+.37).xy;
  return .707*(a+b*wavesTurn);
}
vec2 shortWaves(vec2 xz){
  vec2 a=wavesAt(xz/SHORT_TILE).zw,b=wavesAt(xz*wavesTurn/(SHORT_TILE*1.618)+.61).zw;
  return .707*(a+wavesTurn*b);
}
// Short waves carried by a current, in two copies that take turns to start again before
// they stretch.
vec2 carriedWaves(vec2 xz,vec2 flow,float time){
  const float span=1.4;
  float turn=time/span,p=fract(turn),q=fract(turn+.5),w=abs(1.-2.*p);
  vec2 a=shortWaves(xz-flow*span*p),b=shortWaves(xz-flow*span*q+5.3);
  return mix(a,b,w)*inversesqrt(w*w+(1.-w)*(1.-w));
}
