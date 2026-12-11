export interface CompressResult {
  blob: Blob;
  width: number;
  height: number;
}

function loadImage(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not an image'));
    };
    img.src = url;
  });
}

function drawScaled(img: HTMLImageElement, maxDimension: number): HTMLCanvasElement {
  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob && blob.size > 0 ? resolve(blob) : reject(new Error('encoding failed'))),
      'image/jpeg',
      quality
    );
  });
}

/**
 * Resize + re-encode an image in the browser via canvas.
 * Falls back to the original file if it cannot be decoded as an image.
 */
export async function compressImage(file: File | Blob, maxDimension: number): Promise<CompressResult> {
  try {
    const img = await loadImage(file);
    const canvas = drawScaled(img, maxDimension);
    const blob = await canvasToBlob(canvas, 0.8);
    return { blob, width: canvas.width, height: canvas.height };
  } catch {
    if (file instanceof Blob && !(file instanceof File)) throw file;
    return { blob: file as File, width: 0, height: 0 };
  }
}
