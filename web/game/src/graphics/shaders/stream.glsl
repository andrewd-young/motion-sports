// Waves, foam and streaks that move with the water, and what it reflects.
uniform sampler2D streamNoise;
uniform samplerCube surroundings;
uniform vec3 toSun;
uniform float streamTime;
// Where something last fell in: x, z, seconds since, and its size.
uniform vec4 streamHit;
// Metres across, seconds from the source, metres per second, and how white it is.
varying vec4 streamFlow;
// Depth, how steeply it falls, fade at the ends, and -1 to 1 from bank to bank.
varying vec4 streamBed;
varying vec3 streamWorld,streamNormal,streamAcross;

// Sunlight that reaches this point, after shadows.
vec3 streamSun=vec3(0.);
vec3 mirrored=vec3(0.),glinting=vec3(0.);

// Noise carried by the current. Along the stream it is laid out in seconds of travel, so
// it stretches where the water runs faster, into long streaks where it falls.
vec4 carried(float size,float share,vec2 from){
  vec2 p=vec2(streamFlow.x,(streamFlow.y-share*streamTime)*1.4);
  return texture2D(streamNoise,p/size+from);
}
// The color before it is lit, and how much of the bed it hides.
vec4 streamColor(){
  float deep=streamBed.x,steep=streamBed.y,speed=streamFlow.z;
  vec4 broad=carried(5.3,.9,vec2(0.)),small=carried(1.9,.75,vec2(.37,.11)),
    fine=carried(.74,1.,vec2(.71,.53));
  float away=length(cameraPosition-streamWorld);
  // Slopes across and along the stream, then in the world, with rings from a splash.
  float rough=mix(.1,.5,smoothstep(.8,4.,speed))*(1.-.5*steep);
  vec2 tilt=rough*(broad.rg+small.rg-1.+(fine.rg-.5)*(1.-smoothstep(10.,50.,away)));
  vec3 along=normalize(cross(streamNormal,streamAcross));
  vec2 out2=streamWorld.xz-streamHit.xy;
  float r=length(out2),front=r-1.1*streamHit.z;
  float ring=streamHit.w*exp(-1.6*streamHit.z-2.*front*front)*sin(9.*front);
  vec3 n=normalize(streamNormal-tilt.x*streamAcross-tilt.y*along
    -ring*vec3(out2.x,0.,out2.y)/max(r,.01));

  vec3 view=normalize(cameraPosition-streamWorld);
  // Rough water never becomes a full mirror, however low the view.
  float shine=.02+.98*pow(1.-min(1.,max(dot(n,view),0.)+.35*rough),5.);
  vec3 ray=reflect(-view,n);
  ray.y=mix(abs(ray.y),ray.y,steep);

  // Foam lies along the banks, breaks where the water runs fast, and covers what falls.
  float bank=.55*(1.-smoothstep(.02,.3,deep))*smoothstep(.6,2.,speed);
  float amount=min(1.,max(streamFlow.w,bank));
  float lace=.4*small.b+.25*broad.b+.35*fine.a;
  if(steep>0.){
    // Falling water draws out into strands, thick ones and thin.
    vec2 fallen=vec2(streamFlow.x,.6*(streamFlow.y-streamTime));
    float strands=.55*texture2D(streamNoise,fallen/vec2(4.7,2.9)).a
      +.45*texture2D(streamNoise,fallen/vec2(1.7,1.3)+.4).a;
    lace=mix(lace,.75*strands+.25*small.a,steep);
    amount=mix(amount,.62,.8*steep);
  }
  float foam=smoothstep(.98-amount,1.32-amount,lace+.18*fine.b)*smoothstep(0.,.08,amount);

  // From below, the lip of a fall lets light through rather than mirroring the sky.
  shine*=(1.-foam)*mix(.2,1.,smoothstep(-.04,.08,view.y));
  mirrored=shine*textureLod(surroundings,ray,1.+3.*rough).rgb;
  glinting=vec3(7.*rough*(1.-foam)*(1.-steep)*pow(max(dot(n,normalize(toSun+view)),0.),240.));

  // Light is lost on the way down to the bed and back. A falling sheet is thin.
  vec3 through=exp(-vec3(1.1,.52,.6)*max(deep,0.)*(1.+1./max(.35,view.y)));
  float hidden=mix(1.-dot(through,vec3(.3,.5,.2)),.65,steep);
  // From below, all that lies behind is sky, and it must not show through.
  hidden=mix(.92,hidden,smoothstep(-.06,.04,view.y));
  vec3 body=hidden*mix(vec3(.05,.15,.13),vec3(.012,.06,.066),hidden);
  float cover=1.-(1.-hidden)*(1.-foam)*(1.-shine);
  vec3 color=mix(body*(1.-shine),vec3(.86,.9,.92)*mix(.75,1.,mix(small.a,lace,steep)),foam);
  // A fall frays at its sides.
  float side=1.-smoothstep(.55,1.,abs(streamBed.w)+.5*(broad.a-.5));
  float whole=mix(smoothstep(-.02,.1,deep),side,smoothstep(.3,.7,steep))*streamBed.z;
  mirrored/=cover;
  glinting/=cover;
  return vec4(color/cover,cover*whole);
}
