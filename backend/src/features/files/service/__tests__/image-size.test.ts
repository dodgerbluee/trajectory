import { describe, expect, it } from 'vitest';
import { imageSize } from '../image-size.js';

/** The start of pictures of 40 by 30. */
const HEADERS: [string, string][] = [
  ['JPEG', '/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAKKADAAQAAAABAAAAHgAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgAHgAoAwEi'],
  ['PNG', 'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAAAXNSRw=='],
  ['GIF', 'R0lGODdhKAAeAJEAAAAAAHh4eP8='],
  ['WebP', 'UklGRjIAAABXRUJQVlA4ICYAAADwAgCdASooAB4APpFGnkslo6KhpQ=='],
  ['lossless WebP', 'UklGRh4AAABXRUJQVlA4TBEAAAAvJ0AHAAdQvOIVr/+BiOh/AAA='],
  ['extended WebP', 'UklGRpAAAABXRUJQVlA4WAoAAAAIAAAAJwAAHQAAVlA4ICYAAADwAg=='],
];

describe('imageSize', () => {
  it.each(HEADERS)('reads it from a %s', (_kind, header) => {
    expect(imageSize(Buffer.from(header, 'base64'))).toEqual({ width: 40, height: 30 });
  });

  it.each(HEADERS)('is unknown for a %s that is cut off anywhere before it', (_kind, header) => {
    const file = Buffer.from(header, 'base64');
    const known = Array.from({ length: file.length + 1 }, (_, end) => imageSize(file.subarray(0, end)));
    const first = known.findIndex((size) => size !== null);
    expect(known.slice(first)).toEqual(known.slice(first).fill({ width: 40, height: 30 }));
    expect(first).toBeGreaterThan(9);
  });

  it.each(['', '<svg width="40" height="30"/>', '\xff\xd8\xff\xff\xff'])('is unknown for %j', (text) => {
    expect(imageSize(Buffer.from(text, 'latin1'))).toBeNull();
  });
});
