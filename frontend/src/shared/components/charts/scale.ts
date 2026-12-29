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

/** Height of a growth chart on the page. */
export const CHART_HEIGHT = 260;

/** Taller charts get more grid lines. */
export const yTickCount = (height: number) => Math.max(4, Math.round(height / 65));

export function nearestBy<T>(items: T[], distance: (item: T) => number): T | undefined {
  let nearest: T | undefined;
  let best = Infinity;
  for (const item of items) {
    const d = distance(item);
    if (d < best) [nearest, best] = [item, d];
  }
  return nearest;
}

/**
 * Everyone's closest reading to one age, highest first, like the lines.
 * Before someone's first reading or after their last, it has to be close to
 * count: a few months for a baby, up to a year for an older kid. Otherwise a
 * toddler's height would be listed next to a teenager's.
 */
export function readingsAt<S extends { points: Array<{ x: number; y: number }> }>(
  series: S[],
  age: number
): Array<{ series: S; point: S['points'][number] | null }> {
  const reach = Math.min(1, Math.max(0.25, age / 4));
  return series
    .map((s) => {
      const point = nearestBy(s.points, (p) => Math.abs(p.x - age));
      const inside = s.points.some((p) => p.x <= age) && s.points.some((p) => p.x >= age);
      return { series: s, point: point && (inside || Math.abs(point.x - age) <= reach) ? point : null };
    })
    .sort((a, b) => (b.point?.y ?? -Infinity) - (a.point?.y ?? -Infinity) || 0);
}
