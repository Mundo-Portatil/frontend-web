export function normalizeColorName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

export function canonicalColorName(name: string): string {
  const normalized = normalizeColorName(name);
  return normalized ? normalized.charAt(0).toLocaleUpperCase('es') + normalized.slice(1) : '';
}
