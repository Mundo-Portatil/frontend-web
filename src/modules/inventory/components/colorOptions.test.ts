import { describe, expect, it } from 'vitest';
import { canonicalColorName, normalizeColorName } from './colorOptions';

describe('color normalization', () => {
  it('normalizes case and repeated whitespace without merging distinct colors', () => {
    expect(normalizeColorName('  NEGRO   ')).toBe(normalizeColorName('negro'));
    expect(canonicalColorName('negro')).toBe('Negro');
    expect(canonicalColorName('NEGRO')).toBe('Negro');
    expect(canonicalColorName('  negro  ')).toBe('Negro');
    expect(canonicalColorName('gris espacial')).toBe('Gris espacial');
    expect(canonicalColorName('  AZUL   MEDIANOCHE ')).toBe('Azul medianoche');
    expect(canonicalColorName('   ')).toBe('');
    expect(canonicalColorName('gris')).not.toBe(canonicalColorName('plateado'));
  });
});
