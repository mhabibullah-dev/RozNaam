export interface ProcessedRegisterImage {
  base64: string;
  mimeType: 'image/jpeg' | 'image/png';
  previewUrl: string;
  width: number;
  height: number;
}

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageProcessingError';
  }
}

export const MAX_REGISTER_IMAGE_BYTES = 15 * 1024 * 1024;

function stripDataUrlPrefix(dataUrl: string): string {
  const commaIndex = dataUrl.indexOf(',');
  return commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function normalizeFallbackMimeType(rawType: string): 'image/jpeg' | 'image/png' {
  return rawType.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
}

function calculateScaledDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxDimension: number,
): { width: number; height: number } {
  const safeMax = Math.max(64, Math.floor(maxDimension));
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: 0, height: 0 };
  }

  const longestEdge = Math.max(sourceWidth, sourceHeight);
  if (longestEdge <= safeMax) {
    return { width: Math.round(sourceWidth), height: Math.round(sourceHeight) };
  }

  const scale = safeMax / longestEdge;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

async function readFileAsDataUrl(file: File): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new ImageProcessingError('Could not read the selected register photo.'));
        }
      };
      reader.onerror = () => {
        reject(new ImageProcessingError('Could not read the selected register photo.'));
      };
      reader.readAsDataURL(file);
    });
  }

  const buffer = await file.arrayBuffer();
  const base64 = bytesToBase64(new Uint8Array(buffer));
  const mimeType = file.type || 'image/jpeg';
  return `data:${mimeType};base64,${base64}`;
}

function loadHtmlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ImageProcessingError('Could not decode register photo.'));
    image.src = dataUrl;
  });
}

function getCanvas2dContext(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d');
  } catch {
    return null;
  }
}

export async function prepareRegisterImage(
  file: File,
  maxDimension = 1600,
  quality = 0.85,
): Promise<ProcessedRegisterImage> {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new ImageProcessingError(
      'Please choose a valid photo (JPG, PNG, or WebP) of your paper register.',
    );
  }

  if (file.size === 0) {
    throw new ImageProcessingError('The selected image file is empty. Please choose another photo.');
  }

  if (file.size > MAX_REGISTER_IMAGE_BYTES) {
    throw new ImageProcessingError(
      'This photo is larger than 15 MB. Please take a closer photo or choose a smaller image.',
    );
  }

  const clampedQuality = Math.min(1, Math.max(0.2, quality));
  const rawDataUrl = await readFileAsDataUrl(file);
  const rawBase64 = stripDataUrlPrefix(rawDataUrl);

  if (!rawBase64) {
    throw new ImageProcessingError('Could not extract image data from the selected photo.');
  }

  if (typeof document === 'undefined') {
    return {
      base64: rawBase64,
      mimeType: normalizeFallbackMimeType(file.type),
      previewUrl: rawDataUrl,
      width: 0,
      height: 0,
    };
  }

  const canvas = document.createElement('canvas');
  const context = getCanvas2dContext(canvas);

  if (!context) {
    return {
      base64: rawBase64,
      mimeType: normalizeFallbackMimeType(file.type),
      previewUrl: rawDataUrl,
      width: 0,
      height: 0,
    };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    let source: CanvasImageSource;
    let sourceWidth: number;
    let sourceHeight: number;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        source = bitmap;
        sourceWidth = bitmap.width;
        sourceHeight = bitmap.height;
      } catch {
        const image = await loadHtmlImage(rawDataUrl);
        source = image;
        sourceWidth = image.naturalWidth || image.width;
        sourceHeight = image.naturalHeight || image.height;
      }
    } else {
      const image = await loadHtmlImage(rawDataUrl);
      source = image;
      sourceWidth = image.naturalWidth || image.width;
      sourceHeight = image.naturalHeight || image.height;
    }

    const { width, height } = calculateScaledDimensions(sourceWidth, sourceHeight, maxDimension);
    if (width === 0 || height === 0) {
      return {
        base64: rawBase64,
        mimeType: normalizeFallbackMimeType(file.type),
        previewUrl: rawDataUrl,
        width: 0,
        height: 0,
      };
    }

    canvas.width = width;
    canvas.height = height;
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);

    const compressedDataUrl = canvas.toDataURL('image/jpeg', clampedQuality);
    const compressedBase64 = stripDataUrlPrefix(compressedDataUrl);

    if (!compressedBase64) {
      return {
        base64: rawBase64,
        mimeType: normalizeFallbackMimeType(file.type),
        previewUrl: rawDataUrl,
        width,
        height,
      };
    }

    return {
      base64: compressedBase64,
      mimeType: 'image/jpeg',
      previewUrl: compressedDataUrl,
      width,
      height,
    };
  } catch {
    return {
      base64: rawBase64,
      mimeType: normalizeFallbackMimeType(file.type),
      previewUrl: rawDataUrl,
      width: 0,
      height: 0,
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
