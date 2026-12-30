import * as T from 'three';
import { sunVisibility } from './crown';
import type { Daylight } from './daylight';
import type { Venue } from './venue';
import noise from './shaders/noise.glsl?raw';
import groundShader from './shaders/ground.glsl?raw';
import roughUrl from './textures/Grass001.webp';
import roughNormalUrl from './textures/Grass001-nr.webp';
import mownUrl from './textures/Grass004.webp';
import mownNormalUrl from './textures/Grass004-nr.webp';

function scan(url: string, color: boolean) {
  const texture = new T.TextureLoader().load(url);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = T.SRGBColorSpace;
  return { value: texture };
}

export function ground(scene: T.Scene, venue: Venue, light: Daylight) {
  const { half, step } = venue.ground;
  const cells = Math.ceil((2 * half) / step);
  const geometry = new T.PlaneGeometry(2 * half, 2 * half, cells, cells).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++)
    position.setY(i, venue.height(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();

  // Turf scatters light. Any specular term turns pale when facing the sun.
  const material = new T.MeshLambertMaterial();
  const maps = {
    roughMap: scan(roughUrl, true),
    roughNormal: scan(roughNormalUrl, false),
    mownMap: scan(mownUrl, true),
    mownNormal: scan(mownNormalUrl, false),
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps);
    const vary = 'varying vec3 groundWorld;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngroundWorld=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      vary +
      noise +
      groundShader.replace('#include <venue_paint>', venue.paint) +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 slope;
          diffuseColor.rgb=groundColour(groundWorld.xz,slope);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));',
        );
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
