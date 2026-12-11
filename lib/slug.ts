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
