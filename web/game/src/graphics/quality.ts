// How much work goes into a picture. Every level draws the same things in the same light, so
// a place looks alike at all of them. They differ in how sharp it is, and how often the maps of
// shade and reflections are drawn again.
export interface Quality {
  // The share of the screen's pixels drawn each way. The rest are filled in from those around.
  scale: number;
  // Draw the shade and the reflections in turn, one each frame, and not both in all of them.
  takeTurns: boolean;
}

export const qualities = {
  high: { scale: 1, takeTurns: false },
  medium: { scale: 0.8, takeTurns: true },
  low: { scale: 0.6, takeTurns: true },
} satisfies Record<string, Quality>;
