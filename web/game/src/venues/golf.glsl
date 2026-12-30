// Edges are the fairway and tees, the green, the bunkers, and the open ground
// between the trees (negative in the woods). See surfaces in golf.ts.
void layTurf(vec4 edges,vec2 p){
  float ragged=noiseAt(p*2.3)-.5,loose=noiseAt(p*.35)-.5;
  // The green wears a collar of fairway, and all of it a band of first cut.
  float mown=min(edges.r,edges.g-1.2);
  lay(ROUGH,1.);
  lay(MOSS,.8*(1.-smoothstep(-7.,2.,edges.a+8.*loose)));
  lay(CUT,1.-smoothstep(2.1,2.6,mown+.5*ragged));
  lay(LAWN,1.-smoothstep(-.12,.12,mown+.12*ragged));
  lay(FINE,1.-smoothstep(-.04,.04,edges.g+.04*ragged));
  lay(SAND,1.-smoothstep(-.03,.05,edges.b+.1*ragged));
}
float band(float x){
  return smoothstep(-.18,.18,sin(x))-.5;
}
vec3 finish(vec3 color,vec4 edges,vec2 p){
  // Mowers bend the grass away and back. Greens are cut both ways.
  color*=1.+.24*cover[LAWN]*band(p.x*.95+p.y*.3);
  color*=1.+cover[FINE]*(.10*band(p.x*2.4+p.y*1.3)+.10*band(p.y*2.4-p.x*1.3));
  // Bare soil under the lip of each bunker, then rake lines around its edge.
  float lip=(1.-smoothstep(.02,.17,abs(edges.b-.05)))*(1.-cover[SAND]);
  color=mix(color,vec3(.085,.06,.034),.75*lip);
  float fine=1.-smoothstep(.02,.09,fwidth(edges.b));
  color*=1.+.07*cover[SAND]*fine*sin(edges.b*42.+2.*noiseAt(p*1.5));
  return color;
}
