/** Decoding takes seconds on a phone, so it runs beside the page. */

import { decodeHeicToFit, type Pixels } from './heic';

export interface HeicJob {
  file: ArrayBuffer;
  longest: number;
}
export type HeicResult = { pixels: Pixels } | { problem: string };

self.onmessage = ({ data: { file, longest } }: MessageEvent<HeicJob>) => {
  const answer = (result: HeicResult, transfer: Transferable[] = []) => self.postMessage(result, { transfer });
  try {
    const pixels = decodeHeicToFit(file, longest);
    answer({ pixels }, [pixels.data.buffer]);
  } catch (err) {
    answer({ problem: err instanceof Error ? err.message : String(err) });
  }
};
