uniform sampler2D roughMap,roughNormal,mownMap,mownNormal;

// The venue's paint shader defines both of these, with p in metres:
//   float mownAt(vec2 p)             0 for rough grass, 1 for a tended lawn
//   vec3 paint(vec3 turf, vec2 p)    stripes, lines, sand and anything else
#include <venue_paint>

// Reconstruct a tangent slope from a packed OpenGL normal.
vec2 normalSlope(vec2 encoded){
  vec2 xy=encoded*2.-1.;
  return xy*inversesqrt(max(.25,1.-dot(xy,xy)));
}
vec3 groundColour(vec2 p,out vec2 slope){
  float mown=mownAt(p);
  float broad=.6*noiseAt(p*.22)+.4*noiseAt(p*.9)-.5;
  vec3 longGrass=texture2D(roughMap,p/2.).rgb*mix(vec3(1.5,1.12,.78),vec3(.92,1.,.82),smoothstep(-.35,.15,broad));
  vec3 fiber=texture2D(mownMap,p/1.72).rgb;
  vec3 shortGrass=vec3(.052,.135,.032)*(.65+fiber.g*2.3);
  slope=mix(normalSlope(texture2D(roughNormal,p/2.).rg)*.68,normalSlope(texture2D(mownNormal,p/1.72).rg)*.32,mown);
  vec3 turf=mix(longGrass,shortGrass,mown)*(1.+mix(.57,.2,mown)*broad);
  return paint(turf,p);
}
