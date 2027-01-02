varying vec2 vUv;
uniform sampler2D picture;
// Fill a larger screen from a smaller picture. A Catmull-Rom curve keeps edges crisp where
// plain blending would blur them. Nine blended taps cover its sixteen texels.
void main(){
  vec2 size=vec2(textureSize(picture,0)),texel=1./size;
  vec2 at=vUv*size,middle=floor(at-.5)+.5,f=at-middle;
  vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f);
  vec2 w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;
  vec2 low=(middle-1.)*texel,mid=(middle+w2/w12)*texel,high=(middle+2.)*texel;
  vec3 color=
    (texture2D(picture,vec2(low.x,low.y)).rgb*w0.x
      +texture2D(picture,vec2(mid.x,low.y)).rgb*w12.x
      +texture2D(picture,vec2(high.x,low.y)).rgb*w3.x)*w0.y
    +(texture2D(picture,vec2(low.x,mid.y)).rgb*w0.x
      +texture2D(picture,vec2(mid.x,mid.y)).rgb*w12.x
      +texture2D(picture,vec2(high.x,mid.y)).rgb*w3.x)*w12.y
    +(texture2D(picture,vec2(low.x,high.y)).rgb*w0.x
      +texture2D(picture,vec2(mid.x,high.y)).rgb*w12.x
      +texture2D(picture,vec2(high.x,high.y)).rgb*w3.x)*w3.y;
  // The curve overshoots beside strong edges, which would draw a halo along them.
  ivec2 corner=ivec2(middle),last=ivec2(size)-1;
  vec3 a=texelFetch(picture,clamp(corner,ivec2(0),last),0).rgb;
  vec3 b=texelFetch(picture,clamp(corner+ivec2(1,0),ivec2(0),last),0).rgb;
  vec3 c=texelFetch(picture,clamp(corner+ivec2(0,1),ivec2(0),last),0).rgb;
  vec3 d=texelFetch(picture,clamp(corner+ivec2(1,1),ivec2(0),last),0).rgb;
  color=clamp(color,min(min(a,b),min(c,d)),max(max(a,b),max(c,d)));
  // Undo the squeeze in display.glsl.
  gl_FragColor=vec4(color/max(.001,1.-max(color.r,max(color.g,color.b))),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
