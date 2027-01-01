import { decodeHeic } from '@stacksjs/ts-heic';

export interface Pixels {
  /** Red, green, blue and alpha of each pixel. */
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

/** A HEIC photo the right way up, made smaller until no side is longer than `longest`. */
export function decodeHeicToFit(file: ArrayBuffer, longest: number): Pixels {
  const { data, width, height } = decodeHeic(new Uint8Array(file));
  const step = Math.ceil(Math.max(width, height) / longest);
  const w = Math.floor(width / step);
  const h = Math.floor(height / step);
  const small = new Uint8ClampedArray(w * h * 4);
  // Each new pixel is the average of a block
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let part = 0; part < 4; part++) {
        let sum = 0;
        for (let dy = 0; dy < step; dy++) {
          const row = ((y * step + dy) * width + x * step) * 4 + part;
          for (let dx = 0; dx < step; dx++) sum += data[row + dx * 4];
        }
        small[(y * w + x) * 4 + part] = sum / (step * step);
      }
    }
  }
  return { data: small, width: w, height: h };
}
