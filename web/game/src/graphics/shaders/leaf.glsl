mat4 pose=modelMatrix*instanceMatrix;
float away=distance(leafEye,pose[3].xyz);
float fold=smoothstep(leafFold.x,leafFold.y,away);
transformed=mix(position,flatLeaf,fold);
transformed*=merged(float(gl_InstanceID)/shootCount,away,leafMerge);
vec3 p=(pose*vec4(transformed,1.)).xyz;
// Each crown of shoots is a unit-height object standing on its own root.
vec4 tree=vec4(modelMatrix[3].xyz,modelMatrix[1].y);
#include <breeze>
// Uniform scale. Apply world-space motion before Three projects the
// instance, so its lighting and shadow coordinates move together.
mat3 basis=mat3(pose);
transformed+=smoothstep(0.,1.1,transformed.x)*transpose(basis)*offset/dot(basis[0],basis[0]);
