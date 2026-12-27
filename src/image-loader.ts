import { AnalysisError } from './errors';
import { checkDimensions, MAX_FILE_BYTES, orientationMatrix, orientedSize, prepareMetadata } from './image-metadata';
import type { Size } from './types';

export interface LoadedImage extends Size {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  name: string;
  format: string;
  colorVerified: boolean;
  nativeHeic: boolean;
  dispose(): void;
}

/** Prefer explicit sRGB/unorm8. Old browsers fall back to default sRGB and disclose it. */
export function srgbContext(canvas: HTMLCanvasElement): { context: CanvasRenderingContext2D; verified: boolean } {
  let context: CanvasRenderingContext2D | null = null;
  try { context = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true }); } catch { /* older API */ }
  context ??= canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new AnalysisError('pixelRead');
  const attrs = context.getContextAttributes?.();
  if (attrs?.colorSpace && attrs.colorSpace !== 'srgb') throw new AnalysisError('colorUnsupported');
  return { context, verified: attrs?.colorSpace === 'srgb' };
}

export function readPixels(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): ImageData {
  let pixels: ImageData;
  try { pixels = context.getImageData(x, y, w, h, { colorSpace: 'srgb' }); }
  catch {
    try { pixels = context.getImageData(x, y, w, h); }
    catch { throw new AnalysisError('pixelRead'); }
  }
  if (!(pixels.data instanceof Uint8ClampedArray)) throw new AnalysisError('colorUnsupported');
  if (pixels.colorSpace && pixels.colorSpace !== 'srgb') throw new AnalysisError('colorUnsupported');
  if (pixels.width !== w || pixels.height !== h || pixels.data.length !== w * h * 4) throw new AnalysisError('pixelRead');
  return pixels;
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release(): void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      // JPEG/PNG orientation has already been neutralized. No resize parameters.
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image', colorSpaceConversion: 'default' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* Try the browser's <img> decoder, notably for native HEIC. */ }
  }
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new AnalysisError('decodeFailed'));
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => { image.src = ''; URL.revokeObjectURL(url); } };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}

export async function loadImage(file: File): Promise<LoadedImage> {
  if (!file.size) throw new AnalysisError('decodeFailed');
  if (file.size > MAX_FILE_BYTES) throw new AnalysisError('tooLarge');
  const metadata = prepareMetadata(await file.arrayBuffer());
  const blob = new Blob([metadata.bytes], { type: metadata.format === 'jpeg' ? 'image/jpeg' : metadata.format === 'png' ? 'image/png' : file.type || 'image/heic' });
  let decoded: Awaited<ReturnType<typeof decode>>;
  try { decoded = await decode(blob); }
  catch { throw new AnalysisError(metadata.format === 'heic' ? 'heicDecode' : 'decodeFailed'); }
  const canvas = document.createElement('canvas');
  try {
    const size = { width: decoded.width, height: decoded.height };
    checkDimensions(size);
    // Reject browser downsampling instead of silently calling a thumbnail the original.
    if (metadata.encodedSize && (size.width !== metadata.encodedSize.width || size.height !== metadata.encodedSize.height)) throw new AnalysisError('badDimensions');
    const finalSize = orientedSize(size, metadata.orientation);
    canvas.width = finalSize.width;
    canvas.height = finalSize.height;
    const { context, verified } = srgbContext(canvas);
    // Allocation/read-back probe, including far edge, before accepting the image.
    context.fillStyle = '#fff';
    context.fillRect(canvas.width - 1, canvas.height - 1, 1, 1);
    if (readPixels(context, canvas.width - 1, canvas.height - 1, 1, 1).data[3] !== 255) throw new AnalysisError('pixelRead');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(...orientationMatrix(size.width, size.height, metadata.orientation));
    context.imageSmoothingEnabled = false;
    context.drawImage(decoded.source, 0, 0);
    context.resetTransform();
    readPixels(context, 0, 0, 1, 1);
    return {
      ...finalSize, canvas, context, name: file.name, format: metadata.format,
      colorVerified: verified, nativeHeic: metadata.format === 'heic',
      dispose: () => { canvas.width = 0; canvas.height = 0; },
    };
  } catch (error) {
    canvas.width = 0; canvas.height = 0;
    if (error instanceof AnalysisError) throw error;
    throw new AnalysisError('pixelRead');
  } finally { decoded.release(); }
}
