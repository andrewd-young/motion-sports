// A picture of a tree, turned about its trunk to face whoever looks.
vec3 transformed;
{
  mat4 pose=instanceMatrix;
  vec4 tree=vec4(pose[3].xyz,pose[1].y);
  vec3 toward=isOrthographic?vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z):cameraPosition-tree.xyz;
  vec2 facing=normalize(toward.xz+vec2(1e-5));
  vec3 p=tree.xyz+tree.w*vec3(facing.y*position.x,position.y,-facing.x*position.x);
  #include <breeze>
  transformed=(p+offset-tree.xyz)/tree.w;
  // Some face the other way, so that fewer look the same.
  float kind=float(gl_InstanceID%KINDS),
    turned=gl_InstanceID/KINDS%2==0?uv.x:1.-uv.x;
  standing=vec4((kind+turned)/float(KINDS),uv.y,facing);
  across=uv.x*2.-1.;
}
