/**
 * Slug legible y estable a partir de un título.
 *
 * El schema exige `slug` no nulo y único: derivarlo acá evita el bug anterior,
 * donde un evento sin slug chocaba contra el índice único con un error opaco.
 */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** `slugify` con desempate determinista para cuando ya existe. */
export function slugifyWithSuffix(value: string, suffix: number): string {
  const base = slugify(value);
  return suffix > 1 ? `${base}-${suffix}` : base;
}

/**
 * Slug de reserva cuando el título no deja nada utilizable: `slugify('日本語イベント')`
 * es `''` y un evento sin slug enlaza a `/events/`. `evt-<8 hex>` es opaco pero
 * estable en forma y no colisiona con nada de lo que se derive de un título.
 */
export function randomSlug(): string {
  return `evt-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
}
