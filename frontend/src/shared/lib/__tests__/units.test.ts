import { afterEach, describe, expect, it } from 'vitest';
import { formatHeight, formatWeight } from '../health';
import { formatShortLength, formatTemperature, gridSteps, regionalUnits, setUnits, toShown, toStored } from '../units';

afterEach(() => setUnits('us'));

describe('units', () => {
  it('leaves US numbers as they are', () => {
    expect(toStored('weight', 42.5)).toBe(42.5);
    expect(formatTemperature(101.2)).toBe('101.2°F');
    expect(formatShortLength(17.5)).toBe('17.5″');
  });

  it('shows stored values in metric', () => {
    setUnits('metric');
    expect(formatHeight(53)).toBe('134.6 cm');
    expect(formatWeight(42, 8)).toBe('19.3 kg');
    expect(formatWeight(7, 8)).toBe('3.4 kg');
    expect(formatTemperature(101.2)).toBe('38.4°C');
    expect(formatShortLength(17.5)).toBe('44.5 cm');
  });

  it('gives back every metric number that was typed', () => {
    setUnits('metric');
    for (let n = 1; n <= 2500; n++) {
      expect(toShown('length', toStored('length', n / 10))).toBe(n / 10);
      expect(toShown('weight', toStored('weight', n / 100))).toBe(n / 100);
    }
    for (let n = 350; n <= 433; n++) expect(toShown('temperature', toStored('temperature', n / 10))).toBe(n / 10);
  });

  it('puts grid lines on whole centimeters', () => {
    setUnits('metric');
    expect(gridSteps('length')?.map((step) => Math.round(step * 2.54 * 1000) / 1000)).toEqual([1, 2, 5, 10, 20, 50]);
  });

  it('starts from the region of the browser', () => {
    expect(['en-US', 'en', 'en-GB', 'de', 'es-MX', 'nonsense!'].map(regionalUnits)).toEqual([
      'us', 'us', 'metric', 'metric', 'metric', 'us',
    ]);
  });
});
