import { computeCoverCropRect, MAX_REFERENCE_IMAGE_BYTES } from './worldLogic';

export interface PreparedReferenceImage {
  base64: string;
  mimeType: 'image/jpeg';
  byteSize: number;
  previewUrl: string;
  width: number;
  height: number;
  filename: string;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode JPEG reference image.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to read encoded image data.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read encoded image blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function prepareReferenceImageFromFile(
  file: File,
): Promise<PreparedReferenceImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return await encodeCroppedImage(img, file.name);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareReferenceImageFromUrl(
  url: string,
  filename = 'scene-reference.jpg',
): Promise<PreparedReferenceImage> {
  const img = await loadImageElement(url);
  return encodeCroppedImage(img, filename);
}

async function encodeCroppedImage(
  img: HTMLImageElement,
  filename: string,
): Promise<PreparedReferenceImage> {
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  const crop = computeCoverCropRect(srcWidth, srcHeight, 16 / 9);

  const dimensionSteps: Array<[number, number]> = [
    [960, 540],
    [854, 480],
    [640, 360],
  ];
  const qualitySteps = [0.84, 0.72, 0.6, 0.48, 0.38];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  let bestBlob: Blob | null = null;
  let bestWidth = 640;
  let bestHeight = 360;

  for (const [targetWidth, targetHeight] of dimensionSteps) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(
      img,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      targetWidth,
      targetHeight,
    );

    for (const quality of qualitySteps) {
      const blob = await canvasToJpegBlob(canvas, quality);
      bestBlob = blob;
      bestWidth = targetWidth;
      bestHeight = targetHeight;
      if (blob.size <= MAX_REFERENCE_IMAGE_BYTES) {
        const base64 = await blobToBase64(blob);
        const previewUrl = `data:image/jpeg;base64,${base64}`;
        return {
          base64,
          mimeType: 'image/jpeg',
          byteSize: blob.size,
          previewUrl,
          width: targetWidth,
          height: targetHeight,
          filename,
        };
      }
    }
  }

  if (bestBlob && bestBlob.size <= MAX_REFERENCE_IMAGE_BYTES) {
    const base64 = await blobToBase64(bestBlob);
    return {
      base64,
      mimeType: 'image/jpeg',
      byteSize: bestBlob.size,
      previewUrl: `data:image/jpeg;base64,${base64}`,
      width: bestWidth,
      height: bestHeight,
      filename,
    };
  }

  throw new Error(
    'Unable to compress this photo below 45 KB for WebRTC transmission. Try a simpler photo.',
  );
}
