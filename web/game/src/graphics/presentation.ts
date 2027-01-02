import * as T from 'three';
import { cloudLight } from './clouds';
import { crownBase } from './crown';
import type { Daylight } from './daylight';
import { hood, type lightLamps } from './lamps';
import type { Quality } from './quality';
import { breeze } from './wind';
import vertexShader from './shaders/fullscreen.vert.glsl?raw';
import resolveShader from './shaders/resolve.glsl?raw';
import shadow from './shaders/cloudShadow.glsl?raw';
import crown from './shaders/crown.glsl?raw';
import fog from './shaders/fog.glsl?raw';
import marchShader from './shaders/fog.frag.glsl?raw';
import lampAir from './shaders/lampAir.glsl?raw';
import filterShader from './shaders/fogBlur.glsl?raw';
import displayShader from './shaders/display.glsl?raw';
import enlargeShader from './shaders/enlarge.glsl?raw';

// Draw the scene in linear HDR, then ambient occlusion and temporal filtering,
// low-resolution marches through lamplit and sunlit haze, and finally tone mapping. Below full
// scale, all but the last step have fewer pixels than the screen.
export function presentation(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  light: Daylight,
  lamps: ReturnType<typeof lightLamps>['air'],
  cloudBase?: number,
) {
  const size = new T.Vector2();
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const target = new T.WebGLRenderTarget(1, 1, {
    type,
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const buffer = () => new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const plane = new T.PlaneGeometry(2, 2);
  function pass(fragmentShader: string, uniforms: Record<string, T.IUniform>) {
    const mesh = new T.Mesh(
      plane,
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }

  let history = buffer(),
    resolved = buffer();
  const previousClip = new T.Matrix4();
  const eye = new T.Vector3(),
    direction = new T.Quaternion(),
    sun = new T.Vector3();
  let lastTime = -Infinity;
  const valid = { value: false };
  const previousColor = { value: null as T.Texture | null };
  const screen = {
    cameraWorld: { value: camera.matrixWorld },
    inverseProjection: { value: camera.projectionMatrixInverse },
    depthMap: { value: target.depthTexture },
    resolution: { value: size },
  };
  const share = { value: 1 };
  const resolve = pass(resolveShader, {
    ...screen,
    scale: share,
    radiance: { value: target.texture },
    history: previousColor,
    previousClip: { value: previousClip },
    valid,
  });

  const color = { value: resolved.texture };
  const cell = { value: 6 };
  const air = {
    ...cloudLight,
    ...light.uniforms,
    ...screen,
    cell,
    hazeDensity: breeze.hazeDensity,
  };
  const volume = buffer(),
    scratch = buffer();
  const solidDepth = { value: null as T.Texture | null };
  const march = pass(shadow + crown + fog + marchShader, {
    ...air,
    resolved: color,
    shadowMatrix: { value: light.shadow.matrix },
    solidDepth,
    crownDepth: { value: light.crowns.texture },
    crownBase,
  });
  const source = { value: volume.texture };
  const axis = new T.Vector2();
  const filter = pass(fog + filterShader, { source, axis: { value: axis } });
  const glow = buffer(),
    lamplight = pass(fog + hood + lampAir, { ...air, lit: { value: lamps } });
  const localFog = { value: false };
  const display = pass(shadow + fog + displayShader, {
    bankBase: { value: cloudBase ?? 0 },
    shape: light.clouds.shape,
    coverage: light.clouds.coverage,
    ...air,
    localFog,
    fogMap: { value: volume.texture },
    radiance: color,
    lampMap: { value: glow.texture },
  });
  if (lamps.length)
    for (const { material } of [lamplight, display]) material.defines.LAMPS = lamps.length;
  if (cloudBase !== undefined) display.material.defines.RIDGE_CLOUDS = 1;
  const picture = buffer();
  picture.texture.minFilter = picture.texture.magFilter = T.LinearFilter;
  const enlarge = pass(enlargeShader, { picture: { value: picture.texture } });
  function draw(mesh: T.Mesh, to: T.WebGLRenderTarget | null) {
    renderer.setRenderTarget(to);
    renderer.render(mesh, camera);
  }

  // Time is in milliseconds. `everyWay` uses both ways to the screen, so that changing scale
  // later does not stop to compile a shader.
  return (time: number, { scale }: Quality, everyWay = false) => {
    renderer.getDrawingBufferSize(size).multiplyScalar(scale).round();
    share.value = scale;
    // Fog is as fine on the screen at any scale.
    cell.value = Math.round(6 * scale);
    target.setSize(size.x, size.y);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);

    valid.value =
      hdr &&
      time - lastTime < 200 &&
      history.width === size.x &&
      history.height === size.y &&
      eye.distanceToSquared(camera.position) < 4 &&
      Math.abs(direction.dot(camera.quaternion)) > 0.99 &&
      sun.equals(light.dir);
    lastTime = time;
    eye.copy(camera.position);
    direction.copy(camera.quaternion);
    sun.copy(light.dir);
    // Transform current view space directly to previous clip space.
    previousClip.multiply(camera.matrixWorld);
    previousColor.value = valid.value ? history.texture : null;
    resolved.setSize(size.x, size.y);
    draw(resolve, resolved);
    previousClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    color.value = resolved.texture;
    [history, resolved] = [resolved, history];

    if (lamps.length) {
      glow.setSize(Math.ceil(size.x / cell.value), Math.ceil(size.y / cell.value));
      draw(lamplight, glow);
    }
    // Byte targets cannot hold depth in metres, so they get only analytic sunlit haze.
    solidDepth.value = light.shadow.map?.depthTexture ?? null;
    localFog.value = hdr && !!solidDepth.value && breeze.hazeDensity.value > 0;
    if (localFog.value) {
      const width = Math.ceil(size.x / cell.value),
        height = Math.ceil(size.y / cell.value);
      volume.setSize(width, height);
      scratch.setSize(width, height);
      draw(march, volume);
      axis.set(1, 0);
      source.value = volume.texture;
      draw(filter, scratch);
      axis.set(0, 1);
      source.value = scratch.texture;
      draw(filter, volume);
    }
    renderer.toneMappingExposure = light.exposure.value;
    if (scale < 1 || everyWay) {
      picture.setSize(size.x, size.y);
      draw(display, picture);
      draw(enlarge, null);
    }
    if (scale === 1 || everyWay) draw(display, null);
  };
}
