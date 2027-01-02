uniform sampler2D sprayMap;
varying vec2 tex;
varying float height;
uniform float crownBase;
void main(){
  // Low-pass coverage before rasterization. Neighboring fans add optical
  // depth, including at their edges where a hard cutoff would pop.
  float cover=texture2D(sprayMap,tex,.7).a;
  vec4 above=smoothstep(vec4(0.),vec4(3.),height-crownBase-vec4(0.,4.,8.,12.));
  // The still picture of the whole venue keeps these for what is solid. See crown.ts.
  if(crownBase<-9000.)above.gb=vec2(0.);
  gl_FragColor=above*(DEPTH*cover);
}
