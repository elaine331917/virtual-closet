export interface ProcessedPhoto {
  image: Blob; // up to 1600 px, stored
  thumb: Blob; // up to 400 px, stored, used by the closet grid
  small: Blob; // up to 768 px, sent for AI tagging, not stored
  center: string; // average color of the middle of the photo, as #rrggbb
}

/**
 * Decode once, then resize on the phone and re-encode as JPEG.
 * Drawing to a canvas drops EXIF metadata, so location data never gets stored or sent.
 */
export async function processPhoto(file: File): Promise<ProcessedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file); // applies EXIF orientation
  } catch {
    throw new Error('That file isn’t a photo this phone can open');
  }
  try {
    const small = drawScaled(bitmap, 768);
    return {
      image: await encode(drawScaled(bitmap, 1600), 0.85),
      thumb: await encode(drawScaled(bitmap, 400), 0.8),
      small: await encode(small, 0.8),
      center: centerColor(small),
    };
  } finally {
    bitmap.close();
  }
}

function drawScaled(bitmap: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode photo'))), 'image/jpeg', quality),
  );
}

/** Average of the middle fifth of the photo: the fallback color when AI tagging is unavailable. */
function centerColor(canvas: HTMLCanvasElement): string {
  const w = Math.max(1, Math.round(canvas.width / 5));
  const h = Math.max(1, Math.round(canvas.height / 5));
  const { data } = canvas.getContext('2d')!.getImageData((canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
  const n = data.length / 4;
  return '#' + sum.map((s) => Math.round(s / n).toString(16).padStart(2, '0')).join('');
}
