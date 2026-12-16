const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_DIMENSION = 1024;
const MAX_DATA_URL_LENGTH = 650_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read receipt photo.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read receipt photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses a receipt photo client-side into a small JPEG data URL
 * so it stays fast over mobile data and well within MongoDB/Vercel payload limits.
 */
export async function compressReceiptImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Receipt image is too large (max 15 MB before compression).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height, 1));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not process receipt image in this browser.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let compressed = canvas.toDataURL('image/jpeg', 0.76);
  if (compressed.length > MAX_DATA_URL_LENGTH) {
    compressed = canvas.toDataURL('image/jpeg', 0.55);
  }
  if (compressed.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Compressed receipt image is still too large. Try cropping or taking a simpler photo.');
  }

  return compressed;
}
