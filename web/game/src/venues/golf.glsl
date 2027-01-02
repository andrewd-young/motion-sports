// Bunkers are cut into the turf and raked. Beaches, dunes and the beds of water are neither.
float bunkerAt(vec2 p){
  for(int i=0;i<RAKED.length();i++)if(distance(p,RAKED[i].xy)<RAKED[i].z)return 1.;
  return 0.;
}
float raked,thatch;
// Edges are the fairway and tees, the green, the sand, and the open ground
// between the trees (negative in the woods). See surfaces in golfHole.ts.
void layTurf(vec4 edges,vec2 p){
  float ragged=noiseAt(p*2.3)-.5,loose=noiseAt(p*.35)-.5;
  // The green wears a collar of fairway, and all of it a band of first cut.
  float mown=min(edges.r,edges.g-1.2);
  lay(ROUGH,1.);
  lay(MOSS,.8*(1.-smoothstep(-7.,2.,edges.a+8.*loose)));
  lay(CUT,1.-smoothstep(2.1,2.6,mown+.5*ragged));
  raked=edges.b<2.?bunkerAt(p):0.;
  lay(CUT,raked*(1.-smoothstep(.8,1.1,edges.b+.4*ragged)));
  lay(LAWN,1.-smoothstep(-.12,.12,mown+.12*ragged));
  lay(FINE,1.-smoothstep(-.04,.04,edges.g+.04*ragged));
  // Bunkers keep a clean lip. Wild sand blows between the tufts, leaving
  // a straw-coloured fringe that runs further into the rough on dunes.
  // Bare rock stays visible beneath cascades on steeper slopes.
  float bank=(1.-raked)*smoothstep(.85,.96,groundUp.y);
  float drift=(DESERT?1.6:1.)*bank;
  float edge=edges.b+(.05+.47*drift)*ragged+1.25*drift*loose;
  float width=.015+.37*drift;
  // Only the fringe drifts. The midpoint stays on the playable sand boundary.
  lay(SAND,1.-smoothstep(-width,width,edges.b));
  thatch=bank*(1.-cover[SAND])*(1.-smoothstep(0.,DESERT?3.8:2.,edge));
}
float band(float x){
  return smoothstep(-.18,.18,sin(x))-.5;
}
// Furrows a rake leaves in sand: around the edge, then straight across the floor.
void rake(inout vec3 color,inout vec2 slope,float edge,float bunker,vec2 p){
  vec2 px=dFdx(p),py=dFdy(p);
  vec2 rise=vec2(dFdx(edge)*py.y-dFdy(edge)*px.y,dFdy(edge)*px.x-dFdx(edge)*py.x);
  if(cover[SAND]<.004)return;
  vec2 across=normalize(rise*sign(px.x*py.y-px.y*py.x)+1e-9);
  const vec2 floorAcross=vec2(.5,.866);
  float wander=3.*noiseAt(p*.4);
  float inner=1.-smoothstep(-1.5,-1.3,edge+.4*noiseAt(p*.8));
  // About 5 cm apart, gone before they are too narrow to draw.
  vec2 phase=125.*vec2(edge,dot(p,floorAcross))+wander;
  vec2 clear=1.-smoothstep(.5,1.5,fwidth(phase));
  vec2 depth=clear*vec2(1.-inner,inner)*smoothstep(.1,.9,noiseAt(p*1.3+9.))*cover[SAND]*bunker;
  slope+=.13*(depth.x*cos(phase.x)*across+depth.y*cos(phase.y)*floorAcross);
  color*=1.+.03*dot(depth,sin(phase));
}
// Wind leaves small ripples across dry wild sand, except where it slides down a steep face.
void ripple(inout vec3 color,inout vec2 slope,float bunker,vec2 p){
  const vec2 downwind=vec2(.866,-.5);
  float wild=cover[SAND]*(1.-bunker);
  if(wild<.004)return;
  float still=1.-smoothstep(.34,.5,length(groundUp.xz)/max(.05,groundUp.y));
  // Beaches are pale, and damp enough to barely ripple. Desert is golden.
  // About 11 cm apart, and in the desert broader swells 1.6 m apart that carry further.
  vec2 phase=dot(p,downwind)*vec2(57.,3.9)+vec2(9.*noiseAt(p*.35)+3.*noiseAt(p*1.4),5.*noiseAt(p*.12+5.));
  vec2 clear=1.-smoothstep(.5,1.6,fwidth(phase));
  vec2 depth=clear*still*wild*vec2(smoothstep(.15,.6,noiseAt(p*.21+3.)),.6*smoothstep(.3,.7,noiseAt(p*.043+7.)));
  if(!DESERT)depth*=vec2(.35,0.);
  slope+=(depth.x*.2*cos(phase.x)+depth.y*.09*cos(phase.y))*downwind;
  color*=1.+.05*dot(depth,sin(phase));
  if(DESERT)color*=mix(vec3(1.),vec3(1.2,1.,.76),wild);
  // Finer and coarser grains sort into paler and darker drifts.
  color*=1.+wild*(.16*(noiseAt(p*.05+2.)-.5)+.1*(noiseAt(p*vec2(.35,.6))-.5));
}
// The green colored by height, to read a putt: red above the hole, blue below it and green
// level with it. Each band is 7.5 cm of height, so they narrow where it is steep. A putt
// breaks from red toward blue.
vec3 slopeColor(vec3 color){
  float at=clamp((groundWorld.y-HOLE_LEVEL)/.075,-6.,6.);
  // Each band fades into the next.
  float band=floor(at)+smoothstep(.32,.68,fract(at));
  float t=band/6.;
  const vec3 high=vec3(.85,.015,.01),warm=vec3(.95,.5,.01),level=vec3(.1,.5,.06),
    cool=vec3(.01,.42,.75),low=vec3(.06,.14,.95);
  vec3 heat=t>0.?mix(mix(level,warm,min(1.,2.*t)),high,max(0.,2.*t-1.))
    :mix(mix(level,cool,min(1.,-2.*t)),low,max(0.,-2.*t-1.));
  // Keep a little of the turf's own texture.
  return heat*(.5+1.5*dot(color,vec3(.33)));
}
vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p){
  float grass=cover[LAWN]+cover[CUT]+cover[ROUGH];
  if(grass>.004){
    // Broad warm and cool patches, with buff straw around exposed banks.
    float dry=noiseAt(p*.047)-.5;
    color*=vec3(1.06,.97,1.05)+dry*vec3(.47,.09,-.12);
    color=mix(color,vec3(.25,.17,.066)+.4*color,thatch*grass*(.65+.4*dry));
    // Exposed desert fringes dry out, while the forest edge keeps its moisture.
    float edge=smoothstep(-4.,2.,edges.r+dry*3.);
    if(DESERT)color*=1.+vec3(.22,.015,-.16)*edge*grass;
    if(NEEDLES)color*=1.-vec3(.18,.08,.02)*grass*(1.-smoothstep(0.,13.,edges.a));
  }
  if(cover[LAWN]>.004){
    // Carry the mower passes around doglegs by blending signed distances
    // to successive legs at the bisector of each turn.
    vec2 run=normalize(ROUTE[1]-ROUTE[0]);
    vec2 local=p-ROUTE[0];
    float across=dot(local,vec2(-run.y,run.x));
    vec2 grainDir=run;
    for(int i=1;i<ROUTE.length()-1;i++){
      vec2 next=normalize(ROUTE[i+1]-ROUTE[i]);
      vec2 offset=p-ROUTE[i];
      float turn=smoothstep(-36.,36.,dot(offset,run+next));
      across=mix(across,dot(offset,vec2(-next.y,next.x)),turn);
      grainDir=mix(grainDir,next,turn);
      run=next;
    }
    vec3 view=normalize(cameraPosition-groundWorld);
    float stripe=band(across*PASS_RATE+.10*groundWorld.y+1.5*noiseAt(p*.024));
    float grain=dot(view.xz,grainDir);
    // Softer at the turnaround strip and in the worn centre of a tee.
    float strength=mix(.3,1.,smoothstep(.25,4.,-edges.r))*mix(.38,1.,smoothstep(3.,9.,length(local)));
    stripe*=strength;
    color*=1.+cover[LAWN]*(stripe*(.035-CONTRAST*grain)+.08*(1.-abs(dot(groundUp,view))));
    slope-=cover[LAWN]*stripe*grainDir*.043;
  }
  color*=1.+cover[FINE]*(.08*band(p.x*2.4+p.y*1.3)+.08*band(p.y*2.4-p.x*1.3));
  float bunker=raked;
  // The cut face of the turf: a thin line of thatch and soil, shaded by the
  // grass above. The sand just below it sits in the same shade.
  float cut=(1.-smoothstep(.02,.1,edges.b))*(1.-cover[SAND])*bunker;
  color=mix(color,vec3(.045,.042,.018),.65*cut);
  color*=1.-.3*cover[SAND]*bunker*smoothstep(-.16,0.,edges.b);
  // Water drains to the floor, which stays darker in patches.
  float damp=(1.-smoothstep(-2.6,-1.1,edges.b))*smoothstep(.35,.75,noiseAt(p*.55+4.))*bunker;
  color*=1.-cover[SAND]*damp*vec3(.2,.22,.25);
  rake(color,slope,edges.b,bunker,p);
  ripple(color,slope,bunker,p);
  if(slopeView>0.){
    float shown=slopeView*(1.-smoothstep(-.04,.04,edges.g));
    color=mix(color,slopeColor(color),shown);
    // A shadow would look like another band. Leave enough to hold the ball and pin down.
    evenSun=.8*shown;
  }
  // The opening of the hole, a hair small so no gap shows around the cup.
  if(distance(p,HOLE.xy)<HOLE.z-.0008)discard;
  return color;
}
