import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { uploadToImageKit } from './imagekit-upload';
import type { ImageExtension } from './image-validation';

export type StoreImageResult =
  | { ok: true; url: string; fileId: string }
  | { ok: false; code: 'IMAGE_STORAGE_NOT_CONFIGURED' | 'IMAGE_UPLOAD_FAILED'; message: string };

function hasImageKitConfig(): boolean {
  return Boolean(
    process.env.IMAGEKIT_PRIVATE_KEY &&
      process.env.IMAGEKIT_PUBLIC_KEY &&
      process.env.IMAGEKIT_URL_UPLOAD,
  );
}

/**
 * Guarda una imagen ya validada. Con credenciales usa ImageKit; sin ellas, y
 * solo fuera de producción, cae a `public/uploads/` para poder probar el flujo
 * completo en local (ADR-010).
 */
export async function storeImage(file: File, extension: ImageExtension): Promise<StoreImageResult> {
  if (hasImageKitConfig()) {
    try {
      const uploaded = await uploadToImageKit(file);
      return { ok: true, url: uploaded.url, fileId: uploaded.fileId };
    } catch (error) {
      console.error('Error subiendo imagen a ImageKit:', error);
      return {
        ok: false,
        code: 'IMAGE_UPLOAD_FAILED',
        message: 'No se pudo subir la imagen. Intentá de nuevo.',
      };
    }
  }

  if (process.env.NODE_ENV === 'production') {
    return {
      ok: false,
      code: 'IMAGE_STORAGE_NOT_CONFIGURED',
      message: 'El almacenamiento de imágenes no está configurado.',
    };
  }

  const name = `${randomUUID()}.${extension}`;
  const dir = join(process.cwd(), 'public', 'uploads');
  await mkdir(dir, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(join(dir, name), buffer);
  return { ok: true, url: `/uploads/${name}`, fileId: `local:${name}` };
}
