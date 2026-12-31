import * as T from 'three';

const loader = new T.TextureLoader(),
  arriving: Promise<void>[] = [];

// Load an image for a texture that can be put in a material right away.
export function picture(url: string) {
  let texture!: T.Texture;
  arriving.push(
    new Promise((resolve) => {
      texture = loader.load(
        url,
        () => {
          resolve();
        },
        undefined,
        (error) => {
          console.error(error);
          resolve();
        },
      );
    }),
  );
  return texture;
}

// Wait for every image asked for so far. Drawn sooner, its surface is missing or black.
export const picturesReady = () => Promise.all(arriving);
