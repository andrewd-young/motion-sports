struct Lit {
  vec3 at,aim,light;
  // Cosines of the beam's edge and of where it reaches full strength.
  vec2 cone;
};
uniform Lit lit[LAMPS];
uniform sampler2D depthMap;
uniform mat4 inverseProjection,cameraWorld;
// Haze lit by the lamps. Steps are even in angle as the lamp sees them, so they crowd
// where the air is brightest and the falloff with distance cancels out.
vec3 lampAir(vec3 eye,vec3 ray,float range){
  // The mist thins to nothing this many metres from a lamp, so the far hills stay dark.
  const float edge=90.;
  const int steps=16;
  vec3 sum=vec3(0.);
  for(int i=0;i<LAMPS;i++){
    vec3 to=lit[i].at-eye;
    float nearest=dot(to,ray),miss=sqrt(max(1.,dot(to,to)-nearest*nearest));
    float within=sqrt(max(0.,edge*edge-miss*miss));
    float enter=max(0.,nearest-within),leave=min(range,nearest+within);
    if(leave<=enter)continue;
    float start=atan(enter-nearest,miss),sweep=atan(leave-nearest,miss)-start;
    float total=0.;
    for(int j=0;j<steps;j++){
      float t=nearest+miss*tan(start+sweep*(float(j)+.5)/float(steps));
      vec3 away=ray*t-to;
      float far=length(away);
      away/=far;
      // Mist throws most light onward, toward an eye that faces the lamp.
      float onward=max(0.,-dot(away,ray));
      total+=smoothstep(lit[i].cone.x,lit[i].cone.y,dot(away,lit[i].aim))*(.15+.85*hooded(-away.y))
          *(.6+1.9*pow(onward,6.))*pow(1.-min(1.,far/edge),2.);
    }
    sum+=lit[i].light*total*sweep/(miss*float(steps));
  }
  return sum*hazeDensity;
}
// Distance goes in alpha, to keep the haze from crossing edges.
void main(){
  ivec2 size=textureSize(depthMap,0);
  ivec2 pixel=min(ivec2(gl_FragCoord.xy)*cell+cell/2,size-1);
  float depth=texelFetch(depthMap,pixel,0).r;
  vec4 view=inverseProjection*vec4((vec2(pixel)+.5)/vec2(size)*2.-1.,depth*2.-1.,1.);
  vec3 p=view.xyz/view.w;
  float range=min(lampLimit,length(p));
  gl_FragColor=vec4(lampAir(cameraWorld[3].xyz,mat3(cameraWorld)*normalize(p),range),range/lampLimit);
}
