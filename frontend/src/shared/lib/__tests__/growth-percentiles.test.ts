import { describe, expect, it } from 'vitest';
import { growthPercentile } from '../growth-percentiles';
import type { GrowthMeasure } from '../growth-tables';

/** Published 5th, 50th and 95th percentile values, in kg, cm and kg/m². */
const PUBLISHED: [GrowthMeasure, 'male' | 'female', months: number, p5: number, p50: number, p95: number][] = [
  // WHO, https://www.cdc.gov/growthcharts/who-data-files.htm
  ['weight', 'male', 0, 2.604, 3.3464, 4.2145],
  ['weight', 'male', 6, 6.6117, 7.934, 9.4819],
  ['weight', 'female', 18, 8.4, 10.2315, 12.598],
  ['height', 'female', 0, 46.0838, 49.1477, 52.2116],
  ['height', 'male', 18, 77.8221, 82.2587, 86.6953],
  ['head', 'male', 6, 41.3229, 43.3306, 45.3384],
  ['head', 'female', 18, 43.9704, 46.2424, 48.5144],
  // CDC, https://www.cdc.gov/growthcharts/cdc-data-files.htm
  ['weight', 'male', 24, 10.6401, 12.6708, 15.1878],
  ['weight', 'female', 60.5, 14.7092, 18.0231, 23.7502],
  ['weight', 'male', 180.5, 43.0151, 56.491, 78.8266],
  ['height', 'female', 24, 79.2598, 84.9756, 90.6635],
  ['height', 'male', 120.5, 128.1625, 138.8234, 149.9053],
  ['height', 'female', 180.5, 151.2611, 161.898, 172.6084],
  ['bmi', 'male', 60.5, 13.8385, 15.4191, 17.9389],
  ['bmi', 'female', 120.5, 14.0354, 16.8623, 22.9826],
];

describe('growthPercentile', () => {
  it.each(PUBLISHED)('matches the published %s chart for a %s at %d months', (measure, sex, months, p5, p50, p95) => {
    const at = (value: number) => growthPercentile(measure, sex, months, value);
    expect(Math.abs(at(p5)! - 5)).toBeLessThan(0.4);
    expect(Math.abs(at(p50)! - 50)).toBeLessThan(0.4);
    expect(Math.abs(at(p95)! - 95)).toBeLessThan(0.4);
  });

  it('says nothing where the charts say nothing', () => {
    expect(growthPercentile('height', 'male', 241, 180)).toBeNull();
    expect(growthPercentile('head', 'male', 30, 49)).toBeNull();
    expect(growthPercentile('bmi', 'female', 12, 17)).toBeNull();
    expect(growthPercentile('weight', 'female', 12, 0)).toBeNull();
  });
});
