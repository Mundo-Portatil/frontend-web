export interface ColorOption {
  name: string;
  swatch: string;
}

export const STANDARD_COLORS: ColorOption[] = [
  { name: 'Negro', swatch: '#252525' },
  { name: 'Blanco', swatch: '#ffffff' },
  { name: 'Gris', swatch: '#858585' },
  { name: 'Plateado', swatch: '#c0c0c0' },
  { name: 'Azul', swatch: '#2563eb' },
  { name: 'Rojo', swatch: '#dc2626' },
  { name: 'Verde', swatch: '#16a34a' },
  { name: 'Dorado', swatch: '#d4a017' },
  { name: 'Marrón', swatch: '#8b5e3c' },
  { name: 'Beige', swatch: '#d9c7a1' },
  { name: 'Rosado', swatch: '#e879a9' },
  { name: 'Morado', swatch: '#9333ea' },
];

export function normalizeColorName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

export function canonicalColorName(name: string): string {
  const normalized = normalizeColorName(name);
  return normalized ? normalized.charAt(0).toLocaleUpperCase('es') + normalized.slice(1) : '';
}

export function mergeColorOptions(names: string[]): ColorOption[] {
  const colors = [...STANDARD_COLORS];
  const known = new Set(colors.map(({ name }) => normalizeColorName(name)));

  for (const rawName of names) {
    const name = rawName.trim().replace(/\s+/g, ' ');
    const normalized = normalizeColorName(name);
    if (!normalized || known.has(normalized)) continue;
    known.add(normalized);
    colors.push({ name, swatch: '#64748b' });
  }

  return colors;
}

export function findEquivalentColor(name: string, options: ColorOption[]): ColorOption | undefined {
  const normalized = normalizeColorName(name);
  return normalized ? options.find((option) => normalizeColorName(option.name) === normalized) : undefined;
}
