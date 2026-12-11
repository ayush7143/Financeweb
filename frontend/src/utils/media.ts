import { API_BASE_URL } from '../api/client';

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 4096;

export const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;

export interface PreparedImageResult {
  file: File;
  previewUrl: string;
  width?: number;
  height?: number;
}

export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export function validateImageFileMetadata(file: File): void {
  if (!file) {
    throw new Error('Please choose an image file.');
  }
  if (!ALLOWED_EXT_RE.test(file.name) || !ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new Error('Unsupported format. Please upload a PNG, JPG, JPEG, or WebP image.');
  }
  if (file.size === 0) {
    throw new Error('Selected image file is empty.');
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image size must be 2 MB or smaller.');
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function decodeImageDimensions(dataUrl: string): Promise<{ width: number; height: number; img: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, img });
    };
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = dataUrl;
  });
}

/**
 * Validates format, file size, and natural dimensions, then prepares an appropriately
 * sized/cropped upload file and preview Data URL (preserving transparency for PNG/WebP logos).
 */
export async function prepareImageForUpload(
  file: File,
  mode: 'avatar' | 'logo'
): Promise<PreparedImageResult> {
  validateImageFileMetadata(file);
  const rawDataUrl = await readFileAsDataUrl(file);

  // Headless test environments (e.g., jsdom) may not decode Image bitmaps asynchronously;
  // allow fallback cleanly while running full dimension & canvas crop/resize in real browsers.
  if (typeof window === 'undefined' || navigator.userAgent.toLowerCase().includes('jsdom')) {
    return { file, previewUrl: rawDataUrl };
  }

  let decoded: { width: number; height: number; img: HTMLImageElement };
  try {
    decoded = await decodeImageDimensions(rawDataUrl);
  } catch {
    throw new Error('Could not decode image dimensions. Please select a valid PNG, JPG, or WebP file.');
  }

  const { width, height, img } = decoded;
  if (
    width < MIN_IMAGE_DIMENSION ||
    height < MIN_IMAGE_DIMENSION ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    throw new Error(
      `Image dimensions (${width}x${height}px) must be between ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION}px and ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION}px.`
    );
  }

  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, previewUrl: rawDataUrl, width, height };
    }

    let targetWidth: number;
    let targetHeight: number;
    let sx = 0;
    let sy = 0;
    let sWidth = width;
    let sHeight = height;

    if (mode === 'avatar') {
      // Center-crop square and resize to crisp 512x512 avatar
      const minSide = Math.min(width, height);
      sx = Math.floor((width - minSide) / 2);
      sy = Math.floor((height - minSide) / 2);
      sWidth = minSide;
      sHeight = minSide;
      const outSide = Math.min(512, minSide);
      targetWidth = outSide;
      targetHeight = outSide;
    } else {
      // Preserve exact logo aspect ratio up to 800px longest side
      const maxEdge = 800;
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      targetWidth = Math.max(16, Math.round(width * scale));
      targetHeight = Math.max(16, Math.round(height * scale));
    }

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    // Keep canvas transparent so transparent PNG/WebP logos keep alpha channel
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);

    const outputMime: 'image/png' | 'image/jpeg' | 'image/webp' =
      file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, outputMime === 'image/png' ? undefined : 0.9)
    );

    if (!blob || blob.size > MAX_IMAGE_SIZE_BYTES) {
      return { file, previewUrl: rawDataUrl, width, height };
    }

    const ext = outputMime === 'image/png' ? 'png' : outputMime === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^/.]+$/, '') || mode;
    const processedFile = new File([blob], `${baseName}.${ext}`, { type: outputMime });
    const previewUrl = canvas.toDataURL(outputMime, outputMime === 'image/png' ? undefined : 0.9);

    return {
      file: processedFile,
      previewUrl,
      width: targetWidth,
      height: targetHeight,
    };
  } catch {
    return { file, previewUrl: rawDataUrl, width, height };
  }
}
