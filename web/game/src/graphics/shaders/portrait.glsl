uniform sampler2D needles;
varying vec2 at;
varying vec3 tint;
varying float front;
void main(){
  vec3 color=tint;
  #ifdef NEEDLES
    vec4 blade=texture2D(needles,at);
    if(blade.a<.31)discard;
    color*=blade.r/blade.a;
  #endif
  // Boughs deep in the crown stand in the shade of those before them.
  color*=mix(.4,1.,smoothstep(-1.,2.4,front));
  // A square root keeps the dark greens apart in eight bits.
  gl_FragColor=vec4(sqrt(min(color,1.)),1.);
}
