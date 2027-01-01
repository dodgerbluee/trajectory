import { expect, it } from 'vitest';
import { decodeHeicToFit } from '../heic';

/** Made by macOS, 300 by 200 with a quarter turn in its header, as phones do for upright photos. */
const PHOTO =
  'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABhW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAOVpcHJwAAAAxGlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAAFGlzcGUAAAAAAAABLAAAAMgAAAAJaXJvdAMAAAAQcGl4aQAAAAADCAgIAAAAcGh2Y0MBA3AAAACwAAAAAAA88AD8/fj4AAALA6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwA8cCShAAEAIkIBAQNwAAADALAAAAMAAAMAPKAJiA0dy4h7kWVTcCAgYAiiAAEACUQBwGPLIQFMkAAAABlpcG1hAAAAAAAAAAEAAQaBAgMFhoQAAAAeaWxvYwAAAABEAAABAAEAAAABAAABuQAAANEAAAABbWRhdAAAAAAAAADhAAAAzSgBr5zsx4qcNFz3hfT/+sOn/33u/8xEiNhb+BuCo4VoH/GiwY30DBjpsDSMSYWGi2QFercqkeslAAADAK2ALj5rO9nD/gcienuHGcQsYANScVGpp9qmAA+oUBju1W13m050x+o0lIhdzZt02NTi1GufkIkIAYffzjQmgiFCVWZ9F+rI9m+hGN7SBOrMqYcm31/I26IavZMyOgPN5NNSTS9Y2N9CAMiBY1UAAQIwCUt3uO0AAAQ8AAAigso/acUAAEtAAAADAAwgKrAAE9A=';

const file = Uint8Array.from(atob(PHOTO), (c) => c.charCodeAt(0)).buffer;

it.each([2048, 100])('opens a HEIC photo upright, with no side over %i', (longest) => {
  const { data, width, height } = decodeHeicToFit(file, longest);
  expect([width, height]).toEqual(longest === 100 ? [66, 100] : [200, 300]);
  const colour = (x: number, y: number) => {
    const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
    return [...data.slice(at, at + 4)].map((part) => Math.round(part / 40) * 40);
  };
  // Blue and red above white and green
  expect([colour(0.25, 0.25), colour(0.75, 0.25)]).toEqual([[40, 80, 200, 240], [200, 40, 40, 240]]);
  expect([colour(0.25, 0.75), colour(0.75, 0.75)]).toEqual([[240, 240, 240, 240], [80, 160, 40, 240]]);
});

it('says so when it can’t', () => {
  expect(() => decodeHeicToFit(new ArrayBuffer(8), 100)).toThrow();
});
