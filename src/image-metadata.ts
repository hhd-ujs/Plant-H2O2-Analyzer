import { AnalysisError } from './errors';
import type { Size } from './types';

export type ImageFormat = 'jpeg' | 'png' | 'heic';
export const MAX_PIXELS = 16_777_216;
export const MAX_EDGE = 16_384;
export const MAX_FILE_BYTES = 64 * 1024 * 1024;
export interface Metadata { format: ImageFormat; encodedSize?: Size; orientation: number; bytes: Uint8Array<ArrayBuffer> }

const ascii = (bytes: Uint8Array, start: number, n: number) => String.fromCharCode(...bytes.subarray(start, start + n));

/** Accept by signature, not extension or user-supplied MIME type. */
export function detectFormat(bytes: Uint8Array): ImageFormat {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) return 'png';
  if (bytes.length >= 16 && ascii(bytes, 4, 4) === 'ftyp') {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = Math.min(v.getUint32(0), bytes.length, 128);
    const brands = [ascii(bytes, 8, 4)];
    for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(bytes, at, 4));
    if (brands.some(b => ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(b))) return 'heic';
  }
  throw new AnalysisError('unsupportedFormat');
}

export function checkDimensions(size: Size): void {
  const { width, height } = size;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) throw new AnalysisError('badDimensions');
  if (width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) throw new AnalysisError('tooLarge');
}

/** Read TIFF IFD0 only. Change orientation to 1 so the browser cannot rotate it twice. */
function readTiff(bytes: Uint8Array, start: number, end: number, neutralize: boolean): number {
  if (start + 8 > end) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byteOrder = ascii(bytes, start, 2);
  if (byteOrder !== 'II' && byteOrder !== 'MM') return 1;
  const little = byteOrder === 'II';
  if (view.getUint16(start + 2, little) !== 42) return 1;
  const ifd = start + view.getUint32(start + 4, little);
  if (ifd < start + 8 || ifd + 2 > end) return 1;
  const count = view.getUint16(ifd, little);
  let orientation = 1;
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > end) break;
    if (view.getUint16(at, little) === 0x0112 && view.getUint16(at + 2, little) === 3 && view.getUint32(at + 4, little) === 1) {
      const value = view.getUint16(at + 8, little);
      if (value >= 1 && value <= 8) orientation = value;
      if (neutralize) view.setUint16(at + 8, 1, little);
    }
  }
  return orientation;
}

export function prepareMetadata(input: ArrayBuffer): Metadata {
  const bytes = new Uint8Array(input);
  const format = detectFormat(bytes);
  if (format === 'heic') return { format, bytes, orientation: 1 };
  const view = new DataView(input);
  let encodedSize: Size | undefined;
  let orientation = 1;
  if (format === 'jpeg') {
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) break;
      while (bytes[at] === 0xff) at++;
      const marker = bytes[at++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (at + 2 > bytes.length) break;
      const length = view.getUint16(at);
      const end = at + length;
      if (length < 2 || end > bytes.length) throw new AnalysisError('decodeFailed');
      if (marker === 0xe1 && length >= 16 && ascii(bytes, at + 2, 6) === 'Exif\0\0') orientation = readTiff(bytes, at + 8, end, true);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
        encodedSize = { width: view.getUint16(at + 5), height: view.getUint16(at + 3) };
      }
      at = end;
    }
  } else {
    if (bytes.length < 33 || ascii(bytes, 12, 4) !== 'IHDR') throw new AnalysisError('decodeFailed');
    encodedSize = { width: view.getUint32(16), height: view.getUint32(20) };
    // Remove eXIf chunks (including CRC) before decode. Other chunks, e.g. ICC, remain intact.
    const parts: Uint8Array[] = [bytes.subarray(0, 8)];
    let at = 8;
    while (at + 12 <= bytes.length) {
      const end = at + 12 + view.getUint32(at);
      if (end > bytes.length) throw new AnalysisError('decodeFailed');
      if (ascii(bytes, at + 4, 4) === 'eXIf') orientation = readTiff(bytes, at + 8, end - 4, false);
      else parts.push(bytes.subarray(at, end));
      at = end;
    }
    const cleaned = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) { cleaned.set(part, offset); offset += part.length; }
    if (!encodedSize) throw new AnalysisError('decodeFailed');
    checkDimensions(encodedSize);
    return { format, encodedSize, orientation, bytes: cleaned };
  }
  if (!encodedSize) throw new AnalysisError('decodeFailed');
  checkDimensions(encodedSize);
  return { format, encodedSize, orientation, bytes };
}

export function orientedSize(size: Size, orientation: number): Size {
  return orientation >= 5 && orientation <= 8 ? { width: size.height, height: size.width } : { ...size };
}

/** Canvas affine matrices for all eight EXIF orientations, in original pixel units. */
export function orientationMatrix(w: number, h: number, o: number): [number, number, number, number, number, number] {
  switch (o) {
    case 2: return [-1, 0, 0, 1, w, 0];
    case 3: return [-1, 0, 0, -1, w, h];
    case 4: return [1, 0, 0, -1, 0, h];
    case 5: return [0, 1, 1, 0, 0, 0];
    case 6: return [0, 1, -1, 0, h, 0];
    case 7: return [0, -1, -1, 0, h, w];
    case 8: return [0, -1, 1, 0, 0, w];
    default: return [1, 0, 0, 1, 0, 0];
  }
}
