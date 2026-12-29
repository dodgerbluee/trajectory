import { describe, expect, it } from 'vitest';
import { readingsAt } from '../scale';

const line = (name: string, ...points: Array<[number, number]>) => ({
  name,
  points: points.map(([x, y]) => ({ x, y })),
});
const at = (age: number, ...series: ReturnType<typeof line>[]) =>
  readingsAt(series, age).map((r) => [r.series.name, r.point?.x ?? null]);

describe('readingsAt', () => {
  it('picks each person’s closest reading, highest first', () => {
    expect(at(5, line('Ada', [4.8, 40], [6, 44]), line('Ben', [3, 36], [5.3, 42]))).toEqual([
      ['Ben', 5.3],
      ['Ada', 4.8],
    ]);
  });

  it('leaves out people who were never measured near that age', () => {
    expect(at(11, line('Tot', [0, 20], [2, 34]), line('Ada', [11, 57]))).toEqual([
      ['Ada', 11],
      ['Tot', null],
    ]);
    expect(at(0, line('Ada', [1, 30]))).toEqual([['Ada', null]]);
  });

  it('uses the closest reading across a long gap', () => {
    expect(at(5, line('Ada', [2, 34], [7, 48]))).toEqual([['Ada', 7]]);
  });
});
