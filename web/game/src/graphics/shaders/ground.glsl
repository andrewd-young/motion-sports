precision highp sampler2DArray;
uniform sampler2DArray turfMap,turfNormal;
uniform sampler2D surfaceMap,farSurfaceMap;
uniform sampler2D grainMap;
// World-anchored value noise with features about one unit wide.
float noiseAt(vec2 p){
  vec2 cell=floor(p),t=p-cell;
  return textureLod(grainMap,(cell+t*t*(3.-2.*t)+.5)/256.,0.).r;
}
// Left, far, width and depth of the detailed area.
uniform vec4 surfaceArea;

// Shortest to longest, in the order of the layers in ground.ts. Only a venue with dirt may lay DIRT.
const int FINE=0,LAWN=1,CUT=2,ROUGH=3,MOSS=4,SAND=5,DIRT=6,LAYERS=7;
// Metres per repeat, normal strength, and a tint toward natural color.
const float repeats[LAYERS]=float[](1.1,1.6,1.5,2.,3.1,2.4,1.2);
const float relief[LAYERS]=float[](.25,.45,.8,.7,.9,.16,.8);
const vec3 tones[LAYERS]=vec3[](
  vec3(.70,.87,1.35),vec3(.46,.66,1.05),vec3(.44,.56,1.),
  vec3(.95,.95,1.),woodsTone,vec3(.84,.84,.86),vec3(2.2,2.25,1.95));

// 1 in the detailed area, easing to 0 at its rim.
float detailed(vec2 p){
  vec2 rim=min(p-surfaceArea.xy,surfaceArea.xy+surfaceArea.zw-p);
  return smoothstep(0.,8.,min(rim.x,rim.y));
}
// Which way the ground faces here.
vec3 groundUp;
float cover[LAYERS];
// How little the shadows cast here show, from 0 to 1, for paint that must read the same
// in and out of them.
float evenSun=0.;
// Lay turf over what is already there.
void lay(int turf,float amount){
  for(int i=0;i<LAYERS;i++)cover[i]*=1.-amount;
  cover[turf]+=amount;
}
// The venue's paint shader defines both of these. Edges holds the four signed
// distances from Venue.surfaces, and p is in metres.
//   void layTurf(vec4 edges,vec2 p)              calls lay() for each surface
//   vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p)
//     adds stripes, lines and wear; slope tilts the surface toward +x and +z,
//     and it may set evenSun
#include <venue_paint>

// Undo the packing. Image rows run toward +z, so green points the other way.
vec2 normalSlope(vec2 encoded){
  vec2 xy=encoded*2.-1.;
  return vec2(xy.x,-xy.y)*inversesqrt(max(.25,1.-dot(xy,xy)));
}
void sampleScan(int layer,vec2 uv,vec2 dx,vec2 dy,float size,inout vec3 color,inout vec2 lean,float part){
  vec3 place=vec3(uv*size,float(layer));
  color+=part*textureGrad(turfMap,place,dx*size,dy*size).rgb;
  lean+=part*normalSlope(textureGrad(turfNormal,place,dx*size,dy*size).rg);
}
#ifdef ROCK
uniform sampler2D rockMap;
// Metres to the edge of bare rock, negative on it. Past the detailed area, steep means bare.
float rockEdge(vec2 p,float steep){
  return mix(4.*(.9-steep),texture(rockMap,(p-surfaceArea.xy)/surfaceArea.zw).r,detailed(p));
}
// Enough to break the outline. More would speckle a bank that is only just steep enough.
float ragged(vec2 q){
  return 1.1*(noiseAt(q*.45)-.5)+.7*(noiseAt(q*2.1)-.5);
}
// Seen from above and from both sides, so walls do not smear.
vec3 rockColor(vec3 at,out vec3 lean){
  vec3 dx=dFdx(at),dy=dFdy(at),facing=pow(abs(groundUp),vec3(5.));
  // A view that would barely show is not worth its samples.
  facing=max(vec3(0.),facing/(facing.x+facing.y+facing.z)-.1);
  facing/=facing.x+facing.y+facing.z;
  vec3 color=vec3(0.);
  lean=vec3(0.);
  // A second copy, several times larger, hides the repeats up close and carries the
  // shape once the first has blurred away.
  float blurred=smoothstep(.02,.25,max(length(dx),length(dy)));
  float wide=mix(.25+.4*smoothstep(.3,.7,noiseAt(at.xz*.13+at.y*.11)),1.,blurred);
  float size=1./rockRepeat,large=size*mix(.45,.19,rockWorn);
  if(facing.y>0.){
    vec2 tilt=vec2(0.);
    if(wide<.99)sampleScan(ROCK,at.xz,dx.xz,dy.xz,size,color,tilt,facing.y*(1.-wide));
    sampleScan(ROCK,at.zx,dx.zx,dy.zx,large,color,tilt,facing.y*wide);
    lean+=vec3(tilt.x,0.,tilt.y);
  }
  // Image rows run down the wall.
  const mat2 down=mat2(1.,0.,0.,-1.);
  if(facing.x>0.){
    vec2 tilt=vec2(0.),u=down*dx.zy,v=down*dy.zy;
    if(wide<.99)sampleScan(ROCK,down*at.zy,u,v,size,color,tilt,facing.x*(1.-wide));
    sampleScan(ROCK,down*at.zy,u,v,large,color,tilt,facing.x*wide);
    lean+=vec3(0.,-tilt.y,tilt.x);
  }
  if(facing.z>0.){
    vec2 tilt=vec2(0.),u=down*dx.xy,v=down*dy.xy;
    if(wide<.99)sampleScan(ROCK,down*at.xy,u,v,size,color,tilt,facing.z*(1.-wide));
    sampleScan(ROCK,down*at.xy,u,v,large,color,tilt,facing.z*wide);
    lean+=vec3(tilt.x,-tilt.y,0.);
  }
  lean*=rockRelief;
  color*=rockTone;
  // Level beds, each its own shade and hardness, warped a little across the land.
  if(rockBeds>0.){
    float level=at.y+rockWorn*(5.*noiseAt(at.xz*.017)+.5*noiseAt(at.xz*.2));
    float bed=.6*noiseAt(vec2(level*.22,3.))+.4*noiseAt(vec2(level*.9,7.));
    color*=mix(vec3(1.),mix(vec3(.62,.46,.42),vec3(1.3,1.38,1.5),smoothstep(.2,.8,bed)),rockBeds);
    float sharp=1.1*rockBeds*(1.-facing.y)*(1.-smoothstep(.2,.8,max(abs(dx.y),abs(dy.y))));
    if(sharp>0.)
      lean.y+=sharp*(noiseAt(vec2(level*.9+.25,7.))-noiseAt(vec2(level*.9-.25,7.)));
  }
  // Rain streaks the walls, and patches weather differently.
  vec2 streaks=vec2(noiseAt(vec2(at.z*.5,at.y*.045)),noiseAt(vec2(at.x*.5,at.y*.045)));
  color*=1.-.4*rockWorn*dot(facing.xz,smoothstep(.45,.85,streaks));
  color*=mix(1.,.75+.3*noiseAt(at.xz*.021+at.y*.013)+.22*noiseAt(at.xz*.11+at.y*.09),rockWorn);
  // Long joints break up the scan on tall rock faces. Fade fine seams
  // before they fall below a pixel on the far skyline.
  float wall=rockWorn*(1.-facing.y)*(1.-smoothstep(.18,1.1,max(length(dx),length(dy))));
  if(wall>.01){
    vec2 seam=at.xz*.19+at.y*vec2(.032,-.015);
    float split=noiseAt(seam+.13*noiseAt(at.xz*.9+at.y*.4));
    float cleft=1.-smoothstep(.006,.068,abs(split-.49));
    float iron=smoothstep(.55,.85,split);
    color*=1.-wall*(.32*cleft+vec3(.035,.095,.14)*iron);
  }
  // Buttresses and hollows between what the scan shows and what the land's grid can. They
  // run down the face, broken across where the rock has split, and catch the sun.
  float face=rockWorn*(1.-facing.y)*(1.-smoothstep(.5,2.5,max(length(dx),length(dy))));
  if(face>.01){
    vec2 down=vec2(.19,.055);
    vec2 along=vec2(at.x-at.z,at.y)*down+.35*noiseAt(at.xz*.05+at.y*.04);
    float here=noiseAt(along),right=noiseAt(along+vec2(.12,0.)),over=noiseAt(along+vec2(0.,.12));
    vec3 level=normalize(vec3(groundUp.z,0.,-groundUp.x)+1e-4);
    level*=sign(level.x-level.z+1e-4);
    lean+=face*rockRelief*(2.1*(here-right)*level+vec3(0.,1.1*(here-over),0.));
    color*=mix(1.,.72+.5*here,face);
  }
#ifdef GROWTH
  // Moss and grass take hold on ledges, and trail down the damp cracks under them.
  float ledge=smoothstep(.5,.78,groundUp.y+.34*(noiseAt(at.xz*.33+at.y*.2)-.5));
  // A broken block has flat facets, which are too fresh and too sharp to be green.
  ledge*=1.-step(.001,landShade.z);
  float trail=(1.-facing.y)*smoothstep(.62,.86,noiseAt(vec2((at.x-at.z)*.3,at.y*.07)))
    *smoothstep(.3,.7,noiseAt(at.xz*.9+at.y*.7));
  float green=GROWTH*max(ledge*smoothstep(.2,.5,noiseAt(at.xz*.21+7.)),.5*trail);
  if(green>.004){
    vec3 turf=texture(turfMap,vec3(at.xz/repeats[ROUGH],float(ROUGH))).rgb*tones[ROUGH];
    color=mix(color,turf*(.5+.5*noiseAt(at.xz*.8+at.y)),green);
    lean*=1.-.6*green;
  }
#endif
  // Dust and gravel gather where it is level enough to hold them.
  float hold=smoothstep(.86,.97,groundUp.y+.12*(noiseAt(at.xz*.5)-.5));
  if(hold>0.){
    vec3 dust=texture(turfMap,vec3(at.xz/repeats[SAND],float(SAND))).rgb;
    color=mix(color,dust*rockDust*(.75+.5*noiseAt(at.xz*.7)),.8*hold);
    lean*=1.-.7*hold;
  }
  return color;
}
#endif
#ifdef SNOW
// Snow keeps to ledges, and to streaks that run down between them.
float snowCover(vec3 at){
  float steep=length(groundUp.xz)/max(.05,groundUp.y);
  float line=at.y-snowLine+16.*(noiseAt(at.xz*.02)-.5);
  float hold=min(line*.12,1.7*(1.32-steep));
  if(hold<-1.)return 0.;
  vec2 facing=abs(groundUp.zx)/max(.01,abs(groundUp.x)+abs(groundUp.z));
  float streaks=facing.x*noiseAt(vec2(at.x*.14,at.y*.03))+facing.y*noiseAt(vec2(at.z*.14,at.y*.03));
  hold+=.9*(streaks-.5)+.5*(noiseAt(at.xz*.31)-.5)+.25*(noiseAt(at.xz*1.3)-.5);
  return smoothstep(-.05,.05,hold);
}
#endif
vec3 turfColor(vec2 p,vec4 edges,out vec2 slope){
  // Mix in a larger, turned copy by patches so repeats never line up.
  mat2 turn=mat2(.8,.6,-.6,.8)*.43;
  float patches=smoothstep(.3,.7,noiseAt(p*.31));
  vec2 dx=dFdx(p),dy=dFdy(p);
  // Blades far smaller than a pixel only need the larger copy.
  float blurred=smoothstep(.08,.3,min(length(dx),length(dy)));
  vec3 color=vec3(0.);
  slope=vec2(0.);
  for(int i=0;i<LAYERS;i++){
    if(cover[i]<.004)continue;
    float size=1./repeats[i],layer=float(i);
    vec3 scan=textureGrad(turfMap,vec3(turn*p*size,layer),turn*dx*size,turn*dy*size).rgb;
    if(blurred<1.){
      vec3 near=textureGrad(turfMap,vec3(p*size,layer),dx*size,dy*size).rgb;
      scan=mix(near,scan,mix(.25+.4*patches,1.,blurred));
      slope+=cover[i]*relief[i]*(1.-blurred)*normalSlope(textureGrad(turfNormal,vec3(p*size,layer),dx*size,dy*size).rg);
    }
    color+=cover[i]*tones[i]*scan;
  }
  float broad=.6*noiseAt(p*.09)+.4*noiseAt(p*.5)-.5;
  color*=1.+broad*mix(.55,.16,cover[FINE]+cover[LAWN]+cover[SAND]+cover[DIRT]);
  return finish(color,slope,edges,p);
}
vec3 groundColor(vec3 at,vec3 up,out vec3 lean){
  vec2 p=at.xz;
  groundUp=up;
#ifdef ROCK
  if(landShade.z>0.)return rockColor(at,lean)*min(landShade.z,1.);
#endif
  float near=detailed(p);
  vec4 edges=texture(surfaceMap,(p-surfaceArea.xy)/surfaceArea.zw);
  if(near<1.)edges=mix(textureLod(farSurfaceMap,p/(2.*horizon)+.5,0.),edges,near);
  for(int i=0;i<LAYERS;i++)cover[i]=0.;
  layTurf(edges,p);
  float bare=0.,snowy=0.;
#ifdef SNOW
  snowy=snowCover(at);
#endif
#ifdef ROCK
  // Sand lies over rock.
  // Noise shifts with height too, or it smears down steep faces.
  vec2 q=p+at.y*vec2(.71,-.63);
  float steep=length(groundUp.xz)/max(.05,groundUp.y);
  float edge=rockEdge(p,steep);
  // Level turf well away from any rock needs none of this, and that is most of what people see.
  bool rocky=edge<2.8||steep>.1;
  if(rocky)edge+=ragged(q);
  vec3 rock=vec3(0.),rockLean=vec3(0.);
  float pixel=max(length(dFdx(at)),length(dFdy(at)));
  // Turf fills the dark cracks first and pale stone stands proud, so the scan cuts the
  // outline. Over a whole hole neither moves the edge, because play changes at it.
  if(rocky&&edge<.8&&cover[SAND]<.996&&snowy<.996){
    rock=rockColor(at,rockLean);
    float proud=dot(rock/rockTone,vec3(.3,.6,.1))/rockShade;
    float crumbs=(noiseAt(q*9.)-.5)*(1.-smoothstep(.03,.12,pixel));
    // Eased in from the turf side, or a line would show where it starts.
    edge-=(1.-smoothstep(.3,.8,edge))*(.8*(clamp(proud,.4,1.6)-1.)+.5*crumbs);
  }
  // Crisp up close, and never finer than a pixel, or it would shimmer.
  float soft=clamp(1.5*pixel,.05,.6);
  if(rocky)bare=(1.-smoothstep(-soft,soft,edge))*(1.-cover[SAND]);
#endif
  vec3 color=vec3(0.);
  lean=vec3(0.);
  if(max(bare,snowy)<.996){
    vec2 slope;
    color=turfColor(p,edges,slope);
    lean=vec3(slope.x,0.,slope.y);
  }
#ifdef ROCK
  if(rocky){
  // Turf dries out on its way to the rock and ends in a lip of soil. Watered turf shows less
  // of it. Banks too steep to hold much soil are scrubby well before they are bare.
  float wild=cover[ROUGH]+cover[MOSS]+.35*cover[CUT];
  float dry=max(
    1.-smoothstep(.1,1.5,edge+.6*(noiseAt(p*1.3)-.5)),
    smoothstep(.35,.85,steep+.5*rockWorn*(noiseAt(p*.16+at.y*.11)-.5)));
  color=mix(color,dot(color,vec3(.3,.6,.1))*vec3(1.65,1.3,.7),.65*wild*dry);
  float soil=wild*(1.-smoothstep(0.,.35,edge));
  color=mix(color,vec3(.075,.055,.032)*(.6+.8*noiseAt(p*6.)),.75*soil);
  if(bare>.004&&snowy<.996){
    // Damp stone beside the water darkens towards the bed.
    float damp=(1.-smoothstep(.4,4.,edges.b))*(1.-smoothstep(.45,.9,groundUp.y));
    rock*=1.-damp*vec3(.37,.28,.23);
    color=mix(color,rock,bare);
    lean=mix(lean,rockLean,bare);
  }
  }
#endif
#ifdef SNOW
  if(snowy>.004){
    vec3 snow=vec3(0.);
    vec2 tilt=vec2(0.),dx=dFdx(p),dy=dFdy(p);
    float blurred=smoothstep(.02,.2,max(length(dx),length(dy)));
    if(blurred<.99)sampleScan(SNOW,p,dx,dy,.3,snow,tilt,.5*(1.-blurred));
    sampleScan(SNOW,p.yx,dx.yx,dy.yx,.043,snow,tilt,.5+.5*blurred);
    color=mix(color,snow*vec3(1.32,1.35,1.4),snowy);
    lean=mix(lean,.7*vec3(tilt.x,0.,tilt.y),snowy);
  }
#endif
  return color;
}
