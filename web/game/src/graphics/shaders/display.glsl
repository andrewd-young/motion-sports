varying vec2 vUv;
uniform sampler2D radiance,depthMap;
uniform mat4 inverseProjection,cameraWorld;
uniform sampler2D fogMap;
uniform bool localFog;
#ifdef LAMPS
uniform sampler2D lampMap;
#endif
vec3 upsample(sampler2D map,float depth,vec3 fallback){
  vec2 pos=(gl_FragCoord.xy-float(cell/2)-.5)/float(cell);
  vec2 f=fract(pos);
  vec3 sum=vec3(0.);
  float total=0.;
  for(int i=0;i<4;i++){
    ivec2 offset=ivec2(i%2,i/2);
    ivec2 tap=clamp(ivec2(floor(pos))+offset,ivec2(0),textureSize(map,0)-1);
    vec4 sampleFog=texelFetch(map,tap,0);
    vec2 w=mix(1.-f,f,vec2(offset));
    float weight=w.x*w.y*fogWeight(depth,sampleFog.a);
    sum+=sampleFog.rgb*weight;
    total+=weight;
  }
  // Thin silhouettes can miss every tap. Use analytic air there.
  return total>.001?sum/total:fallback;
}
#ifdef RIDGE_CLOUDS
uniform highp sampler3D shape;
uniform float bankBase,coverage;
// The sky atlas is behind all geometry. Trace only the part of this low bank
// between the eye and the first visible surface, using the same drifting volume.
vec3 ridgeClouds(vec3 color,vec3 ray,float range,float lobe){
  vec3 eye=cameraWorld[3].xyz;
  float slope=abs(ray.y)<.0001?.0001:ray.y;
  vec2 crossing=(bankBase+vec2(0.,68.)-eye.y)/slope;
  float start=max(35.,min(crossing.x,crossing.y));
  float end=min(min(range,980.),max(crossing.x,crossing.y));
  if(end<=start||coverage<=0.)return color;
  eye.xz-=cloudTravel*.32;
  // Interleave steps to avoid shelves along long, nearly horizontal rays.
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float stride=(end-start)/10.;
  float mass=0., light=0.;
  for(int i=0;i<10;i++){
    float t=start+(float(i)+mix(.5,jitter,.63))*stride;
    vec3 p=eye+ray*t;
    float h=(p.y-bankBase)/68.;
    vec3 uv=p*vec3(.00165,.004,.00165);
    float body=textureLod(shape,uv,0.).r;
    float d=smoothstep(.49,.76,body+.5*(coverage-.2))*smoothstep(0.,.24,h)
        *(1.-smoothstep(.5,1.,h))*(1.-smoothstep(680.,980.,t));
    mass+=d;
    light+=d*h;
  }
  vec3 lit=horizon*.57+sunlight*(.16+.42*light/max(.001,mass)+.22*lobe)*directSun();
  return mix(color,lit,1.-exp(-.008*stride*mass));
}
#endif
void main(){
  vec3 color=texture2D(radiance,vUv).rgb;
  float depth=texelFetch(depthMap,ivec2(gl_FragCoord.xy),0).r;
  vec4 view=inverseProjection*vec4(vec3(vUv,depth)*2.-1.,1.);
  vec3 p=view.xyz/view.w;
  float range=length(p);
  vec3 ray=mat3(cameraWorld)*normalize(p);
  float mu=max(0.,dot(ray,sun)),lobe=pow(mu,8.);
  float density=extinction(ray,lobe);
  bool sky=p.z<=-skyDepth;
  float path=min(range,fogLimit);
  vec3 beam=forwardLight(mu,lobe);
  float start=localFog?fogLimit:8.;
  if(!sky && range>start){
    float haze=1.-exp(-(range-start)*density);
    vec3 air=horizon*.66+sunset(lobe)+cloudSun(cameraWorld[3].xyz+ray*(range+(localFog?start:0.))*.5)*beam;
    color=mix(color,air,haze);
  }
  if(localFog){
    float transmission=sky?1.:exp(-density*max(0.,path-fogStart()));
    vec3 fog=upsample(fogMap,sky?skyMarker:path,(1.-transmission)*diffuseAir(lobe));
    color=max(vec3(0.),fog+transmission*color);
  }
  #ifdef RIDGE_CLOUDS
  color=ridgeClouds(color,ray,range,lobe);
  #endif
  #ifdef LAMPS
  color+=upsample(lampMap,min(1.,range/lampLimit),texture2D(lampMap,vUv).rgb);
  #endif
  // The film curve below drains color from bright things. Put some back.
  float luma=dot(color,vec3(.2126,.7152,.0722));
  gl_FragColor=vec4(max(vec3(0.),mix(vec3(luma),color,1.07)),1.);
  #ifndef TONE_MAPPING
  // Not for the screen yet. Squeeze the brightest, so that blending near them stays smooth.
  gl_FragColor.rgb/=1.+max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b));
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
