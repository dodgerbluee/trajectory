/** Round, evenly spaced ticks that cover min to max. */
export function niceTicks(min: number, max: number, count: number, steps?: number[]): number[] {
  if (max - min < 1e-6) {
    // One value: give it room above and below
    const step = steps?.[0] ?? 1;
    return [min - step, min, max + step].map((n) => Number(n.toFixed(6)));
  }
  const span = max - min;
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = steps
    ? (steps.find((s) => s >= raw) ?? steps[steps.length - 1])
    : ([1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw);
  const ticks: number[] = [];
  for (let i = Math.floor(min / step); i <= Math.ceil(max / step); i++) {
    ticks.push(Number((i * step).toFixed(6)));
  }
  return ticks;
}

export function linePath(points: Array<[number, number]>): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
}
