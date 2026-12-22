/** Largest picture file accepted before processing (the stored file is a small square). */
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** Reads a chosen picture. `url` is an object URL of `file`, owned (and revoked) by the caller. */
export function loadPicture(file: File, url: string): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Choose an image file.'));
  if (file.size > MAX_SOURCE_BYTES) return Promise.reject(new Error('That picture is too large (15 MB max).'));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => (Math.min(image.naturalWidth, image.naturalHeight) > 0 ? resolve(image) : reject(new Error('That picture is empty.')));
    image.onerror = () => reject(new Error('That file is not a picture this browser can read.'));
    image.src = url;
  });
}

/**
 * Cuts a square out of a picture (in the picture's own pixels) and re-encodes it small (WebP, or JPEG
 * where WebP encoding is unavailable). Re-encoding also drops embedded metadata such as GPS location.
 */
export async function renderProfilePicture(image: HTMLImageElement, square: { x: number; y: number; size: number }, size = 320): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot process pictures.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, square.x, square.y, square.size, square.size, 0, 0, size, size);
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
  const webp = await encode('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await encode('image/jpeg');
  if (!jpeg) throw new Error('Could not process that picture.');
  return jpeg;
}
