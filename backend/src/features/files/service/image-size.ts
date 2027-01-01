/**
 * The width and height in an image's own header, without decoding it. A file of 100 KB can unpack to
 * hundreds of megabytes in the browser of everyone who sees it.
 */

export interface ImageSize {
  width: number;
  height: number;
}

/** Null when these are not the first bytes of a JPEG, PNG, GIF or WebP. */
export function imageSize(file: Buffer): ImageSize | null {
  try {
    return png(file) ?? gif(file) ?? webp(file) ?? jpeg(file);
  } catch (error) {
    // Cut off before its size
    if (error instanceof RangeError) return null;
    throw error;
  }
}

const text = (file: Buffer, start: number, end: number) => file.toString('latin1', start, end);

function png(file: Buffer): ImageSize | null {
  if (text(file, 0, 8) !== '\x89PNG\r\n\x1a\n' || text(file, 12, 16) !== 'IHDR') return null;
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}

function gif(file: Buffer): ImageSize | null {
  if (!/^GIF8[79]a$/.test(text(file, 0, 6))) return null;
  return { width: file.readUInt16LE(6), height: file.readUInt16LE(8) };
}

function webp(file: Buffer): ImageSize | null {
  if (text(file, 0, 4) !== 'RIFF' || text(file, 8, 12) !== 'WEBP') return null;
  switch (text(file, 12, 16)) {
    case 'VP8X':
      return { width: file.readUIntLE(24, 3) + 1, height: file.readUIntLE(27, 3) + 1 };
    case 'VP8L': {
      const bits = file.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8 ':
      return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
    default:
      return null;
  }
}

function jpeg(file: Buffer): ImageSize | null {
  if (file.readUInt16BE(0) !== 0xffd8) return null;
  let at = 2;
  for (;;) {
    if (file.readUInt8(at) !== 0xff) return null;
    const marker = file.readUInt8(at + 1);
    if (marker === 0xff) {
      at += 1; // Padding
      continue;
    }
    // A frame header: C0 to CF, except the ones for tables and extensions
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) };
    }
    if (marker === 0xda || marker === 0xd9) return null;
    at += 2 + file.readUInt16BE(at + 2);
  }
}
