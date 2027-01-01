float diamond(vec2 p){
  return (abs(p.x)+abs(p.y+19.4))*.7071;
}
void layTurf(vec4 edges,vec2 p){
  float d=length(p);
  float dirt=min(min(d-4.,length(p+vec2(0.,18.44))-2.75),
    min(abs(diamond(p)-13.72)-1.55,max(length(p+vec2(0.,18.44))-28.,15.-diamond(p))));
  // The warning track, only where the field meets the wall.
  dirt=min(dirt,max(abs(d-98.)-2.6,(abs(p.x)+p.y)*.7071-3.));
  lay(ROUGH,1.);
  // Shade and fallen leaves under the woods.
  lay(MOSS,smoothstep(7.,18.,edges.x+5.*(noiseAt(p*.2)-.5)));
  lay(LAWN,1.-smoothstep(-.12,.12,edges.x+.5*(noiseAt(p*2.)-.5)));
  lay(SAND,1.-smoothstep(-.04,.04,dirt+.07*(noiseAt(p*5.)-.5)));
  lay(SAND,1.-smoothstep(-.3,.5,edges.y));
}
vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p){
  color*=mix(vec3(1.),mix(vec3(.92,.36,.17),vec3(1.,.88,.72),step(103.,length(p))),cover[SAND]);
  vec2 stripe=sin(vec2(p.x+p.y,p.x-p.y)*.44);
  color*=1.+.115*cover[LAWN]*dot(smoothstep(vec2(-.15),vec2(.15),stripe)-.5,vec2(1.));
  float line=abs(abs(p.x)+p.y)*.7071;
  vec2 box=abs(vec2(abs(p.x)-.98,p.y))-vec2(.58,.93);
  float chalk=min(max(line-.055,length(p)-100.),abs(max(box.x,box.y))-.026);
  float aa=max(.005,fwidth(chalk)*.6);
  return mix(color,vec3(.92,.91,.8),1.-smoothstep(-aa,aa,chalk));
}
