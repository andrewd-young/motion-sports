import { baseball, turf } from './mascots.ts';

// Every sport, in the order they are offered. Nothing else that both pages share may depend
// on which one is being played.
// `play` is the button that goes on from practice to a game.
export const sports = {
  golf: {
    name: 'Golf',
    length: 'Nine holes',
    play: 'Play the course',
    restart: 'Restart hole',
    mascot: turf,
    picture: new URL('./golf/picture.webp', import.meta.url).href,
  },
  derby: {
    name: 'Baseball',
    length: 'Six pitches each',
    play: 'Play a game',
    restart: 'Start over',
    mascot: baseball,
    picture: new URL('./derby/picture.webp', import.meta.url).href,
  },
};
export type SportId = keyof typeof sports;
export const sportIds = Object.keys(sports) as SportId[];
export const isSport = (id: unknown): id is SportId =>
  typeof id === 'string' && Object.hasOwn(sports, id);
