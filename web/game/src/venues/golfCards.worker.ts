import { holeCard } from './golfCard';
import { holes } from './holes';

// Works out the card of a hole. It takes up to a second or two, so it is done here to keep
// the page moving.
addEventListener('message', ({ data: id }: MessageEvent<string>) => {
  void holes[id]()
    .then(({ default: hole }) => holeCard(hole))
    .then((card) => {
      postMessage({ id, card });
    })
    .catch((error: unknown) => {
      console.error(error);
      postMessage({ id });
    });
});
