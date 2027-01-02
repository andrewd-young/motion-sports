// Slopes of two bands of waves over one tile, the long band in xy and the short in zw.
// Each wave is a whole number of cycles across the tile, a slope and a phase.
uniform vec4 waves[2*WAVES];
varying vec2 vUv;
vec2 band(int first){
  vec2 slope=vec2(0.);
  for(int i=first;i<first+WAVES;i++){
    vec4 wave=waves[i];
    slope+=normalize(wave.xy)*wave.z*cos(6.2831853*(dot(wave.xy,vUv)+wave.w));
  }
  return slope;
}
void main(){
  gl_FragColor=.5+vec4(band(0),band(WAVES))/8.;
}
