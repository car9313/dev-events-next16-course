import { describe, expect, it } from 'vitest';

import { MAX_IMAGE_BYTES, validateImageFile } from './image-validation';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const EXE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

function imageFile(bytes: Uint8Array<ArrayBuffer>, type: string, name = 'banner'): File {
  return new File([bytes], name, { type });
}

describe('validateImageFile', () => {
  it('acepta PNG, JPEG y WebP por su firma de bytes', async () => {
    await expect(validateImageFile(imageFile(PNG_BYTES, 'image/png', 'a.png'))).resolves.toEqual({
      ok: true,
      mime: 'image/png',
      extension: 'png',
    });
    await expect(validateImageFile(imageFile(JPEG_BYTES, 'image/jpeg', 'a.jpg'))).resolves.toEqual({
      ok: true,
      mime: 'image/jpeg',
      extension: 'jpg',
    });
    await expect(validateImageFile(imageFile(WEBP_BYTES, 'image/webp', 'a.webp'))).resolves.toEqual({
      ok: true,
      mime: 'image/webp',
      extension: 'webp',
    });
  });

  it('rechaza un .exe renombrado a .png aunque el MIME declarado sea image/png', async () => {
    const result = await validateImageFile(imageFile(EXE_BYTES, 'image/png', 'virus.png'));
    expect(result).toMatchObject({ ok: false, code: 'IMAGE_INVALID' });
  });

  it('rechaza un archivo de texto con MIME de imagen', async () => {
    const text = new Uint8Array(Buffer.from('hola mundo, no soy una imagen'));
    const result = await validateImageFile(imageFile(text, 'image/png', 'nota.png'));
    expect(result).toMatchObject({ ok: false, code: 'IMAGE_INVALID' });
  });

  it('rechaza bytes de JPEG declarados como image/png (MIME mentido)', async () => {
    const result = await validateImageFile(imageFile(JPEG_BYTES, 'image/png', 'foto.png'));
    expect(result).toMatchObject({ ok: false, code: 'IMAGE_INVALID' });
  });

  it('rechaza tipos no permitidos como SVG', async () => {
    const svg = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
    const result = await validateImageFile(imageFile(svg, 'image/svg+xml', 'logo.svg'));
    expect(result).toMatchObject({ ok: false, code: 'IMAGE_TYPE_NOT_ALLOWED' });
  });

  it('rechaza una imagen vacía o ausente', async () => {
    await expect(validateImageFile(imageFile(new Uint8Array(), 'image/png'))).resolves.toMatchObject({
      ok: false,
      code: 'IMAGE_REQUIRED',
    });
    await expect(validateImageFile(undefined)).resolves.toMatchObject({
      ok: false,
      code: 'IMAGE_REQUIRED',
    });
  });

  it('rechaza una imagen que supera los 5 MB', async () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    const result = await validateImageFile(imageFile(big, 'image/png', 'grande.png'));
    expect(result).toMatchObject({ ok: false, code: 'IMAGE_TOO_LARGE' });
    expect(MAX_IMAGE_BYTES).toBe(5 * 1024 * 1024);
  });
});
