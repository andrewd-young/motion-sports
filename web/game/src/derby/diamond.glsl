float diamond(vec2 p){
  return (abs(p.x)+abs(p.y+19.4))*.7071;
}
// Metres to the edge of bare dirt, negative on it.
float dirt;
void layTurf(vec4 edges,vec2 p){
  float d=length(p);
  dirt=min(min(d-4.,length(p+vec2(0.,18.44))-2.75),
    min(abs(diamond(p)-13.72)-1.55,max(length(p+vec2(0.,18.44))-28.,15.-diamond(p))));
  // The warning track, only where the field meets the wall.
  dirt=min(dirt,max(abs(d-98.)-2.6,(abs(p.x)+p.y)*.7071-3.));
  dirt+=.02*(noiseAt(p*16.)-.5);
  lay(ROUGH,1.);
  // Shade and fallen leaves under the woods.
  lay(MOSS,smoothstep(7.,18.,edges.x+5.*(noiseAt(p*.2)-.5)));
  lay(LAWN,1.-smoothstep(-.12,.12,edges.x+.15*(noiseAt(p*4.)-.5)));
  lay(SAND,1.-smoothstep(-.04,.04,dirt));
  lay(SAND,1.-smoothstep(-.3,.5,edges.y));
}
// Crushed brick and clay, dragged smooth between innings, then watered and walked on.
vec3 clay(vec3 color,inout vec2 slope,vec2 p,float fine){
  float damp=smoothstep(.25,.85,.4*noiseAt(p*.27)+.35*noiseAt(p*1.1+9.)+.25*noiseAt(p*3.7));
  color*=mix(vec3(.66,.35,.215),vec3(.47,.235,.145),.3+.08*damp);
  // Turned over by feet at the plate, the rubber and the bases.
  vec2 corner=vec2(abs(p.x),p.y+19.4);
  float trodden=1.-smoothstep(.8,2.6,min(min(length(p),length(p+vec2(0.,18.2))),
    min(length(corner-vec2(19.4,0.)),length(p+vec2(0.,38.8)))));
  // The drag goes round the infield and leaves fine grooves.
  vec2 out_=p+vec2(0.,18.44);
  float r=length(out_);
  float groove=fine*(1.-trodden)*(1.-smoothstep(.008,.022,fwidth(r)));
  slope+=groove*.07*cos(r*95.)*out_/max(r,.1);
  color*=1.+groove*.035*sin(r*95.);
  if(fine>0.){
    float crumbs=noiseAt(p*34.),scuff=noiseAt(p*7.);
    color*=1.+fine*(.26*(crumbs-.5)+(.06+.12*trodden)*(scuff-.5));
    slope+=fine*trodden*.5*(vec2(noiseAt(p*7.+vec2(.3,0.)),noiseAt(p*7.+vec2(0.,.3)))-scuff);
  }
  return color;
}
vec3 finish(vec3 color,inout vec2 slope,vec4 edges,vec2 p){
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  float lawn=cover[LAWN],bare=cover[SAND];
  if(bare>.004){
    vec3 sand=length(p)>103.?color*vec3(1.,.88,.72):clay(color,slope,p,1.-smoothstep(.01,.05,pixel));
    color=mix(color,sand,bare);
  }
  if(lawn>.004){
    // Rollers bend the blades one way, then the other. Those that lean away from the eye shine
    // and those that lean toward it look dark, so the stripes change with the view.
    vec2 stripe=smoothstep(vec2(-.15),vec2(.15),sin(vec2(p.x+p.y,p.x-p.y)*.44))*2.-1.;
    vec2 away=normalize(p-cameraPosition.xz+1e-3);
    float lean=dot(stripe,vec2(away.x-away.y,away.x+away.y)*.7071);
    color*=mix(vec3(1.),vec3(1.16,.96,.66)*(1.+.13*lean),lawn);
    // Worn beside the dirt.
    float thin=1.-smoothstep(0.,.35,dirt);
    color=mix(color,dot(color,vec3(.3,.6,.1))*vec3(1.3,1.18,.5),.25*lawn*thin);
  }
  float line=abs(abs(p.x)+p.y)*.7071;
  vec2 box=abs(vec2(abs(p.x)-.98,p.y))-vec2(.58,.93);
  float chalk=min(max(line-.055,length(p)-100.),abs(max(box.x,box.y))-.026);
  float aa=max(.005,pixel*.6);
  // Powder, so a little dirt shows through.
  float dusty=1.-smoothstep(.02,.06,pixel);
  float powder=1.-dusty*.25*smoothstep(.45,.8,noiseAt(p*23.)*.6+noiseAt(p*6.)*.4);
  return mix(color,vec3(.86,.85,.78),powder*(1.-smoothstep(-aa,aa,chalk)));
}
