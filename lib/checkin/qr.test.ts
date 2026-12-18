import { describe, expect, it } from 'vitest';

import { buildQrGraphic, buildQrSvg } from './qr';

const TOKEN = 'v1.eyJ2IjoxLCJiIjoiYmtnXzEyMyIsImUiOiJldnRfYWJjIn0.firma-segura';

describe('generación de QR', () => {
  it('devuelve una matriz con tamaño, margen y path de módulos', () => {
    const graphic = buildQrGraphic(TOKEN);

    expect(graphic.size).toBeGreaterThan(21);
    expect(graphic.path.startsWith('M')).toBe(true);
    expect(graphic.path).toContain('h1v1h-1z');
    expect(graphic.path).not.toMatch(/NaN|undefined/);
  });

  it('es determinista y cambia con el contenido', () => {
    const a = buildQrGraphic(TOKEN);
    const b = buildQrGraphic(TOKEN);
    const other = buildQrGraphic(`${TOKEN}x`);

    expect(a).toEqual(b);
    expect(other.path).not.toBe(a.path);
  });

  it('genera un SVG seguro y accesible sin incluir el texto del token', () => {
    const svg = buildQrSvg(TOKEN);

    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="0 0 ');
    expect(svg).toContain('<rect');
    expect(svg).toContain('<path');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toContain(TOKEN);
    expect(svg).not.toContain('<script');
  });

  it('rechaza texto vacío o en blanco', () => {
    expect(() => buildQrGraphic('')).toThrow();
    expect(() => buildQrGraphic('   ')).toThrow();
    expect(() => buildQrSvg('')).toThrow();
  });
});
