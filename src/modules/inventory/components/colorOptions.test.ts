import { describe, expect, it } from 'vitest';
import { canonicalColorName, findEquivalentColor, mergeColorOptions, normalizeColorName } from './colorOptions';

describe('color options', () => {
  it('normalizes case and repeated whitespace without merging distinct colors', () => {
    expect(normalizeColorName('  NEGRO   ')).toBe(normalizeColorName('negro'));
    expect(findEquivalentColor('  negro  ', mergeColorOptions([]))?.name).toBe('Negro');
    expect(findEquivalentColor('gris', mergeColorOptions([]))?.name).toBe('Gris');
    expect(findEquivalentColor('plateado', mergeColorOptions([]))?.name).toBe('Plateado');
    expect(findEquivalentColor('gris', mergeColorOptions([]))?.name).not.toBe('Plateado');
    expect(canonicalColorName('  AZUL   MEDIANOCHE ')).toBe('Azul medianoche');
  });

  it('adds unique custom names and keeps distinct commercial colors', () => {
    const options = mergeColorOptions([' Gris espacial ', 'gris   ESPACIAL', 'Azul medianoche', 'Blanco perla']);
    expect(options.filter((option) => normalizeColorName(option.name) === 'gris espacial')).toHaveLength(1);
    expect(options.map((option) => option.name)).toContain('Azul medianoche');
    expect(options.map((option) => option.name)).toContain('Blanco perla');
  });
});
