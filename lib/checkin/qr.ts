import qrcode from 'qrcode-generator';

const QUIET_ZONE_MODULES = 4;
const DARK_COLOR = '#030708';
const LIGHT_COLOR = '#ffffff';

export type QrGraphic = {
  size: number;
  path: string;
};

/**
 * Matriz QR (corrección M) como path SVG en coordenadas de módulo. Se arma a
 * mano para no inyectar HTML de la librería y mantener el SVG accesible.
 */
export function buildQrGraphic(text: string): QrGraphic {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('QR text is required');
  }

  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const count = qr.getModuleCount();
  const margin = QUIET_ZONE_MODULES;
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        path += `M${col + margin} ${row + margin}h1v1h-1z`;
      }
    }
  }
  return { size: count + margin * 2, path };
}

export function buildQrSvg(text: string): string {
  const { size, path } = buildQrGraphic(text);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><rect width="${size}" height="${size}" fill="${LIGHT_COLOR}"/><path d="${path}" fill="${DARK_COLOR}"/></svg>`;
}
