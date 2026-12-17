/** Emails comparables: sin espacios y en minúsculas (ADR-007). */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}
