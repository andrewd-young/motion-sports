precision highp sampler2DArray;
uniform sampler2DArray turfMap,turfNormal;
uniform sampler2D surfaceMap;
// Left, far, width and depth of the detailed area.
uniform vec4 surfaceArea;

// Shortest to longest, in the order of the layers in ground.ts.
const int FINE=0,LAWN=1,CUT=2,ROUGH=3,MOSS=4,SAND=5,LAYERS=6;
// Metres per repeat, normal strength, and a tint toward natural color.
const float repeats[LAYERS]=float[](1.1,1.6,1.5,2.,3.1,2.4);
const float relief[LAYERS]=float[](.25,.45,.8,.7,.9,.16);
const vec3 tones[LAYERS]=vec3[](
  vec3(.70,.87,1.35),vec3(.46,.66,1.05),vec3(.44,.56,1.),
  vec3(.95,.95,1.),vec3(.29,.43,.45),vec3(.84,.84,.86));

float cover[LAYERS];
// Lay turf over what is already there.
void lay(int turf,float amount){
  for(int i=0;i<LAYERS;i++)cover[i]*=1.-amount;
  cover[turf]+=amount;
}
// The venue's paint shader defines both of these. Edges holds the four signed
// distances from Venue.surfaces, and p is in metres.
//   void layTurf(vec4 edges,vec2 p)              calls lay() for each surface
//   vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p)
//     adds stripes, lines and wear; slope tilts the surface toward +x and +z
#include <venue_paint>

// Undo the packing. Image rows run toward +z, so green points the other way.
vec2 normalSlope(vec2 encoded){
  vec2 xy=encoded*2.-1.;
  return vec2(xy.x,-xy.y)*inversesqrt(max(.25,1.-dot(xy,xy)));
}
vec3 groundColor(vec2 p,out vec2 slope){
  vec4 edges=texture(surfaceMap,(p-surfaceArea.xy)/surfaceArea.zw);
  for(int i=0;i<LAYERS;i++)cover[i]=0.;
  layTurf(edges,p);
  // Mix in a larger, turned copy by patches so repeats never line up.
  mat2 turn=mat2(.8,.6,-.6,.8)*.43;
  float patches=smoothstep(.3,.7,noiseAt(p*.31));
  vec2 dx=dFdx(p),dy=dFdy(p);
  vec3 color=vec3(0.);
  slope=vec2(0.);
  for(int i=0;i<LAYERS;i++){
    if(cover[i]<.004)continue;
    float size=1./repeats[i],layer=float(i);
    vec3 near=textureGrad(turfMap,vec3(p*size,layer),dx*size,dy*size).rgb;
    vec3 wide=textureGrad(turfMap,vec3(turn*p*size,layer),turn*dx*size,turn*dy*size).rgb;
    color+=cover[i]*tones[i]*mix(near,wide,.25+.4*patches);
    slope+=cover[i]*relief[i]*normalSlope(textureGrad(turfNormal,vec3(p*size,layer),dx*size,dy*size).rg);
  }
  float broad=.6*noiseAt(p*.09)+.4*noiseAt(p*.5)-.5;
  color*=1.+broad*mix(.55,.22,cover[FINE]+cover[LAWN]+cover[SAND]);
  return finish(color,slope,edges,p);
}
