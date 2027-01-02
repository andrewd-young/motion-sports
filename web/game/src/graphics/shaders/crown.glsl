uniform sampler2D crownDepth;
uniform float crownBase;
// From 0 within the moving shadows to 1 where they end. Under a low sun, ground far off along
// its rays is still near the middle of the map, and only its depth tells.
float beyondShadow(vec3 uvz){
  vec3 edge=abs(uvz-.5);
  return smoothstep(.39,.49,max(max(edge.x,edge.y),edge.z));
}
// Continuous optical depths 0, 4, 8 and 12 m above crownBase. Sample overlapping
// sprays together before converting depth to transmitted solar energy.
vec3 throughCrown(vec3 uvz, float height){
  height-=crownBase;
  float beyond=beyondShadow(uvz);
  if(beyond>=1. || height>=16.)return vec3(1.);
  vec4 layers=textureLod(crownDepth,uvz.xy,.65);
  vec4 weights=max(vec4(0.),1.-abs(max(0.,height)*.25-vec4(0.,1.,2.,3.)));
  float density=dot(layers,weights)*(1.-beyond);
  return exp2(-vec3(6.6,5.6,8.)*density);
}
