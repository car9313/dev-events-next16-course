/**
 * Validación de imágenes de eventos (F2, HU-3). Se valida la firma de bytes y no
 * solo el MIME declarado: un `.exe` renombrado a `.png` se rechaza antes de
 * tocar el almacén.
 */

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_TYPES)[number];
export type ImageExtension = 'jpg' | 'png' | 'webp';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageValidationFailure = {
  ok: false;
  code: 'IMAGE_REQUIRED' | 'IMAGE_TOO_LARGE' | 'IMAGE_TYPE_NOT_ALLOWED' | 'IMAGE_INVALID';
  message: string;
};

export type ImageValidationResult =
  | { ok: true; mime: AllowedImageMime; extension: ImageExtension }
  | ImageValidationFailure;

function detectImageMime(bytes: Uint8Array): AllowedImageMime | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function extensionFor(mime: AllowedImageMime): ImageExtension {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

export async function validateImageFile(file: unknown): Promise<ImageValidationResult> {
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, code: 'IMAGE_REQUIRED', message: 'Elegí una imagen.' };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'IMAGE_TOO_LARGE',
      message: 'La imagen no puede superar los 5 MB.',
    };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as AllowedImageMime)) {
    return {
      ok: false,
      code: 'IMAGE_TYPE_NOT_ALLOWED',
      message: 'La imagen debe ser JPG, PNG o WebP.',
    };
  }

  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const detected = detectImageMime(head);
  if (!detected || detected !== file.type) {
    return {
      ok: false,
      code: 'IMAGE_INVALID',
      message: 'El archivo no parece una imagen válida (JPG, PNG o WebP).',
    };
  }

  return { ok: true, mime: detected, extension: extensionFor(detected) };
}
