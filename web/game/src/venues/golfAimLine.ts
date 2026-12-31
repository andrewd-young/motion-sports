import * as T from 'three';
import type { Venue } from '../graphics/venue';
import { detailLayer } from '../graphics/water';

// Sizes are in pixels of a page this tall, so the dots look the same on any screen.
const page = 720;
const dotSize = 5,
  dotGap = 16,
  markSize = 13;
// Pieces of ground the line is laid over, and the most dots.
const pieces = 40,
  most = 60;

// Pull a dot toward the camera without moving it on the page. Seen at a low angle, the
// turf and small swells just in front would hide it. Taller ground still does.
const vertexShader = `
uniform float size;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  p.xyz*=1.-min(.06,.01-.0015*p.z);
  gl_Position=projectionMatrix*p;
  gl_PointSize=size;
}`;
const fragmentShader = `
uniform float size;
void main(){
  float edge=(.5-length(gl_PointCoord-.5))*size;
  // Brighter than white, to come out white after tone mapping.
  gl_FragColor=vec4(vec3(2.5),.9*clamp(edge,0.,1.));
}`;

// The target as on the map: yellow with a white edge.
const markShader = `
uniform float size;
void main(){
  float edge=(.5-length(gl_PointCoord-.5))*size;
  gl_FragColor=vec4(mix(vec3(2.5),vec3(2.,.8,0.),smoothstep(.13,.2,edge/size)),clamp(edge,0.,1.));
}`;

// Shows where a shot is aimed, as a dotted line along the ground from the ball, with a
// mark where it should finish.
export function golfAimLine(
  scene: T.Scene,
  { height, waterline }: Pick<Venue, 'height' | 'waterline'>,
) {
  const size = { value: dotSize },
    markWide = { value: markSize },
    // Over any water, not along its bed.
    top = (x: number, z: number) => Math.max(height(x, z), waterline?.(x, z) ?? -Infinity);
  const dots = new T.Points(
    new T.BufferGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader,
      fragmentShader,
      uniforms: { size },
    }),
  );
  const dotAt = new T.BufferAttribute(new Float32Array(most * 3), 3).setUsage(T.DynamicDrawUsage);
  dots.geometry.setAttribute('position', dotAt);
  dots.frustumCulled = false;
  dots.visible = false;
  // Over the ground, but not in reflections.
  dots.renderOrder = 2;
  dots.layers.set(detailLayer);
  const mark = new T.Points(
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3)),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Seen through a hill or a tree, since the target is often behind one.
      depthTest: false,
      vertexShader,
      fragmentShader: markShader,
      uniforms: { size: markWide },
    }),
  );
  mark.visible = false;
  mark.renderOrder = 3;
  mark.layers.set(detailLayer);
  scene.add(dots, mark);

  // The line, from the ball outward.
  const path = new Float32Array((pieces + 1) * 3);
  let changed = false,
    lastWidth = 0,
    lastHeight = 0;
  const view = new T.Matrix4(),
    lastView = new T.Matrix4(),
    from = new T.Vector4(),
    to = new T.Vector4();

  // Space the dots evenly on the page, from the ball outward.
  function layDots(width: number, height: number) {
    const gap = (dotGap * height) / page;
    let count = 0,
      left = gap;
    for (let i = 0; i <= pieces && count < most; i++) {
      const k = 3 * i;
      from.copy(to);
      to.set(path[k], path[k + 1], path[k + 2], 1).applyMatrix4(view);
      if (!i || from.w < 0.1 || to.w < 0.1) continue;
      const ax = from.x / from.w,
        ay = from.y / from.w,
        bx = to.x / to.w,
        by = to.y / to.w;
      if (Math.min(Math.abs(ax), Math.abs(bx)) > 1.1 || Math.min(Math.abs(ay), Math.abs(by)) > 1.1)
        continue;
      const length = Math.hypot((bx - ax) * width, (by - ay) * height) / 2;
      let along = left;
      for (; along <= length && count < most; along += gap) {
        const t = along / length;
        dotAt.setXYZ(
          count++,
          path[k - 3] + t * (path[k] - path[k - 3]),
          path[k - 2] + t * (path[k + 1] - path[k - 2]),
          path[k - 1] + t * (path[k + 2] - path[k - 1]),
        );
      }
      left = along - length;
    }
    dots.geometry.setDrawRange(0, count);
    dotAt.needsUpdate = true;
  }

  dots.onBeforeRender = (renderer) => {
    const pixels = (lastHeight / page) * renderer.getPixelRatio();
    size.value = dotSize * pixels;
    markWide.value = markSize * pixels;
  };

  return {
    // Lay the line this many metres along the ground from the ball. With a mark, show
    // where the shot should finish: as far away, and this many radians to the right.
    // Runs every frame while the player turns.
    show(x: number, z: number, heading: number, length: number, turned?: number) {
      for (let piece = 0; piece <= pieces; piece++) {
        // Shorter pieces up close, where they look longest.
        const along = length * (piece / pieces) ** 2,
          px = x + along * Math.sin(heading),
          pz = z - along * Math.cos(heading);
        path[3 * piece] = px;
        path[3 * piece + 1] = top(px, pz) + 0.02;
        path[3 * piece + 2] = pz;
      }
      mark.visible = turned !== undefined;
      if (turned !== undefined) {
        const endX = x + length * Math.sin(heading + turned),
          endZ = z - length * Math.cos(heading + turned);
        mark.position.set(endX, top(endX, endZ) + 0.02, endZ);
      }
      dots.visible = changed = true;
    },
    hide() {
      dots.visible = mark.visible = false;
    },
    // Call once per frame, after the camera has moved. Sizes are the page's own.
    frame(camera: T.PerspectiveCamera, width: number, height: number) {
      if (!dots.visible) return;
      camera.updateMatrixWorld();
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (!changed && width === lastWidth && height === lastHeight && view.equals(lastView)) return;
      changed = false;
      lastWidth = width;
      lastHeight = height;
      lastView.copy(view);
      layDots(width, height);
    },
  };
}
