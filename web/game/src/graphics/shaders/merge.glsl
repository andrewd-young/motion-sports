// Leaves merge into fewer, larger ones once they cover a few pixels. Each shrinks over
// a short distance and the rest keep the same leaf area. X and y are the metres it
// happens over, z is the share left and w how many times shorter each shrink is.
// Rank runs from 0 to 1 over a tree's leaves. Those with the lowest stay.
float merged(float rank,float away,vec4 rule){
  float kept=mix(1.,rule.z,smoothstep(rule.x,rule.y,away));
  return clamp((kept-rank)*rule.w+kept,0.,1.)*inversesqrt(kept);
}
