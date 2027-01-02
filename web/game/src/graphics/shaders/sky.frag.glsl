varying vec3 direction;
uniform sampler2D airTable,cloudView,priorView;
uniform vec3 horizon,sun,sunlight,shift,oldShift;
uniform float day,twilight,cloudBlend,stars,windTime;

vec3 hash(vec3 p){
 p=fract(p*vec3(.1031,.103,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.xxy+p.yxx)*p.zyx);
}
// At most one star to each cell of a shell around the eye. Each is over a pixel wide, so it
// holds still as the view turns.
vec3 starlight(vec3 ray){
 const float shell=70.;
 // Coarse pictures of the sky, as for reflections, would fill up with stars without a limit.
 float pixel=min(.6*length(fwidth(ray)),.0014);
 vec3 cell=floor(ray*shell);
 vec3 at=cell+.2+.6*hash(cell);
 if(abs(length(at)-shell)>.2)return vec3(0.);
 vec3 kind=hash(cell+71.);
 // Some patches of sky hold more than others.
 if(hash(floor(cell/5.)+13.).x+hash(cell+29.).y<.85)return vec3(0.);
 // A few bright ones and many faint. The bright ones come out first.
 float size=pow(kind.x,7.);
 float shown=smoothstep(0.,.35,stars*1.35-(1.-size));
 vec3 off=ray-normalize(at);
 float spot=exp(-dot(off,off)/(pixel*pixel));
 float twinkle=1.+.2*sin(windTime*(2.+3.*kind.y)+6.28*kind.z);
 return mix(vec3(1.,.82,.64),vec3(.72,.84,1.),kind.y)
   *spot*shown*twinkle*(.12+1.6*size)*smoothstep(.02,.4,ray.y);
}

vec4 clouds(sampler2D atlas,vec3 ray,vec3 delta){
 vec3 r=normalize(ray+delta*max(0.,ray.y)/1620.);
 vec2 uv=vec2(.5+atan(r.z,r.x)*.15915494,asin(clamp(r.y,0.,1.))*.63661977);
 // Resolve the interleaved march with a small tent filter. Longitude
 // wraps across the seam and both poles clamp to the nearest row.
 vec2 d=.53/vec2(textureSize(atlas,0));
 vec4 c=.25*(texture2D(atlas,uv+d)+texture2D(atlas,uv-d)
            +texture2D(atlas,uv+vec2(d.x,-d.y))+texture2D(atlas,uv+vec2(-d.x,d.y)));
 return vec4(8.*c.rgb*c.rgb,c.a);
}
void main(){
 vec3 ray=normalize(direction);
 float mu=clamp(dot(ray,sun),-1.,1.);
 float h=max(0.,ray.y);
 float width=float(textureSize(airTable,0).x);
 float u=(sqrt(h)*(width-1.)+.5)/width;
 vec3 molecular=texture2D(airTable,vec2(u,.25)).rgb;
 vec3 aerosol=texture2D(airTable,vec2(u,.75)).rgb;
 vec3 scatter=1.85*(1.+mu*mu)*molecular+.42*aerosol/pow(1.58-1.5*mu,1.5);
 vec3 air=mix(vec3(.004,.009,.026),scatter,day);
 // Pale only low down, where the view runs through the most haze.
 air=mix(horizon*vec3(.74,.88,1.),air,1.-exp(-h*16.));
 air+=twilight*vec3(1.32,.41,.085)*pow(max(mu,0.),6.)*exp(-6.*h);
 air+=sunlight*(.0012/(1.0004-mu)+42.*smoothstep(.999981,.999995,mu));
 if(stars>0.)air+=starlight(ray);
 vec4 layer=clouds(cloudView,ray,shift);
 if(cloudBlend<1.)layer=mix(clouds(priorView,ray,oldShift),layer,cloudBlend);
 gl_FragColor=vec4(layer.rgb+layer.a*air,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
