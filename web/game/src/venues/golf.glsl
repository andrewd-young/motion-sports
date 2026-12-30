// Edges are the fairway and tees, the green, the bunkers, and the open ground
// between the trees (negative in the woods). See surfaces in golfHole.ts.
void layTurf(vec4 edges,vec2 p){
  float ragged=noiseAt(p*2.3)-.5,loose=noiseAt(p*.35)-.5;
  // The green wears a collar of fairway, and all of it a band of first cut.
  float mown=min(edges.r,edges.g-1.2);
  lay(ROUGH,1.);
  lay(MOSS,.8*(1.-smoothstep(-7.,2.,edges.a+8.*loose)));
  lay(CUT,1.-smoothstep(2.1,2.6,mown+.5*ragged));
  lay(CUT,1.-smoothstep(.8,1.1,edges.b+.4*ragged));
  lay(LAWN,1.-smoothstep(-.12,.12,mown+.12*ragged));
  lay(FINE,1.-smoothstep(-.04,.04,edges.g+.04*ragged));
  lay(SAND,1.-smoothstep(-.015,.015,edges.b+.05*ragged));
}
float band(float x){
  return smoothstep(-.18,.18,sin(x))-.5;
}
// Bunkers are cut into the turf and raked. A beach below BEACH metres is neither.
float bunker(){
  return smoothstep(0.,.4,groundWorld.y-BEACH);
}
// Furrows a rake leaves in sand: around the edge, then straight across the floor.
void rake(inout vec3 color,inout vec2 slope,float edge,vec2 p){
  vec2 px=dFdx(p),py=dFdy(p);
  vec2 rise=vec2(dFdx(edge)*py.y-dFdy(edge)*px.y,dFdy(edge)*px.x-dFdx(edge)*py.x);
  vec2 across=normalize(rise*sign(px.x*py.y-px.y*py.x)+1e-9);
  const vec2 floorAcross=vec2(.5,.866);
  float wander=3.*noiseAt(p*.4);
  float inner=1.-smoothstep(-1.5,-1.3,edge+.4*noiseAt(p*.8));
  // About 5 cm apart, gone before they are too narrow to draw.
  vec2 phase=125.*vec2(edge,dot(p,floorAcross))+wander;
  vec2 clear=1.-smoothstep(.5,1.5,fwidth(phase));
  vec2 depth=clear*vec2(1.-inner,inner)*smoothstep(.1,.9,noiseAt(p*1.3+9.))*cover[SAND]*bunker();
  slope+=.13*(depth.x*cos(phase.x)*across+depth.y*cos(phase.y)*floorAcross);
  color*=1.+.03*dot(depth,sin(phase));
}
vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p){
  // Mowers bend the grass away and back. Greens are cut both ways.
  color*=1.+.24*cover[LAWN]*band(p.x*.95+p.y*.3);
  color*=1.+cover[FINE]*(.10*band(p.x*2.4+p.y*1.3)+.10*band(p.y*2.4-p.x*1.3));
  // The cut face of the turf: a thin line of thatch and soil, shaded by the
  // grass above. The sand just below it sits in the same shade.
  float cut=(1.-smoothstep(.02,.1,edges.b))*(1.-cover[SAND])*bunker();
  color=mix(color,vec3(.045,.042,.018),.65*cut);
  color*=1.-.3*cover[SAND]*bunker()*smoothstep(-.16,0.,edges.b);
  // Water drains to the floor, which stays darker in patches.
  float damp=(1.-smoothstep(-2.6,-1.1,edges.b))*smoothstep(.35,.75,noiseAt(p*.55+4.))*bunker();
  color*=1.-cover[SAND]*damp*vec3(.2,.22,.25);
  rake(color,slope,edges.b,p);
  // The opening of the hole, a hair small so no gap shows around the cup.
  if(distance(p,HOLE.xy)<HOLE.z-.0008)discard;
  return color;
}
