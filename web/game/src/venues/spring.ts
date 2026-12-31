// A critically damped spring: it speeds up and slows down like something with weight,
// and stops without swinging past. `off` is how far it still is from rest, and `pull` how
// firmly it is drawn there, per second.
export function spring(pull: number) {
  return {
    off: 0,
    speed: 0,
    // Solved exactly, so any frame rate looks the same.
    step(delta: number) {
      const push = this.speed + pull * this.off,
        left = Math.exp(-pull * delta);
      this.off = (this.off + push * delta) * left;
      this.speed = (this.speed - pull * push * delta) * left;
    },
  };
}
