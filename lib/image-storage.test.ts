import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./imagekit-upload', () => ({
  uploadToImageKit: vi.fn(async () => ({
    url: 'https://ik.imagekit.io/demo/banner.png',
    fileId: 'ik-file-1',
  })),
}));

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));

import { mkdir, writeFile } from 'node:fs/promises';
import { uploadToImageKit } from './imagekit-upload';
import { storeImage } from './image-storage';

const PNG_FILE = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'banner.png', {
  type: 'image/png',
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('IMAGEKIT_PRIVATE_KEY', '');
  vi.stubEnv('IMAGEKIT_PUBLIC_KEY', '');
  vi.stubEnv('IMAGEKIT_URL_UPLOAD', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('storeImage', () => {
  it('usa ImageKit cuando están las tres credenciales', async () => {
    vi.stubEnv('IMAGEKIT_PRIVATE_KEY', 'private');
    vi.stubEnv('IMAGEKIT_PUBLIC_KEY', 'public');
    vi.stubEnv('IMAGEKIT_URL_UPLOAD', 'https://upload.imagekit.io/api/v1/files/upload');

    await expect(storeImage(PNG_FILE, 'png')).resolves.toEqual({
      ok: true,
      url: 'https://ik.imagekit.io/demo/banner.png',
      fileId: 'ik-file-1',
    });
    expect(uploadToImageKit).toHaveBeenCalledWith(PNG_FILE);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('sin credenciales fuera de producción guarda en public/uploads', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const result = await storeImage(PNG_FILE, 'png');

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('se esperaba ok');
    expect(result.url).toMatch(/^\/uploads\/[0-9a-f-]+\.png$/);
    expect(mkdir).toHaveBeenCalledWith(
      expect.stringMatching(/public[\\/]uploads$/),
      { recursive: true },
    );
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(writeFile).mock.calls[0][0]).toMatch(/public[\\/]uploads[\\/][0-9a-f-]+\.png$/);
    expect(uploadToImageKit).not.toHaveBeenCalled();
  });

  it('en producción sin credenciales falla con error de dominio', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    await expect(storeImage(PNG_FILE, 'png')).resolves.toMatchObject({
      ok: false,
      code: 'IMAGE_STORAGE_NOT_CONFIGURED',
    });
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('devuelve error de dominio si ImageKit falla, sin lanzar', async () => {
    vi.stubEnv('IMAGEKIT_PRIVATE_KEY', 'private');
    vi.stubEnv('IMAGEKIT_PUBLIC_KEY', 'public');
    vi.stubEnv('IMAGEKIT_URL_UPLOAD', 'https://upload.imagekit.io/api/v1/files/upload');
    vi.mocked(uploadToImageKit).mockRejectedValueOnce(new Error('network down'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await storeImage(PNG_FILE, 'png');

    expect(result).toMatchObject({ ok: false, code: 'IMAGE_UPLOAD_FAILED' });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
