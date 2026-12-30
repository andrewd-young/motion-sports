// Matches center and fairway in golf.ts.
float fairwayEdge(vec2 p){
  return abs(p.x-14.*sin(p.y*.018))-13.;
}
float mownAt(vec2 p){
  return 1.-smoothstep(-.6,.6,fairwayEdge(p)+noiseAt(p*2.)-.5);
}
vec3 paint(vec3 turf,vec2 p){
  float stripe=smoothstep(-.1,.1,sin((p.x+p.y)*.6))-.5;
  return turf*(1.+.25*mownAt(p)*stripe);
}
