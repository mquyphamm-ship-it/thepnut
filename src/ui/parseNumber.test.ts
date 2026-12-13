import { describe, expect, it } from 'vitest';
import { formatNumberInput, parseNumberInput, stepValue } from './parseNumber';

describe('parseNumberInput', () => {
  it('reads plain numbers with "." or "," decimals', () => {
    expect(parseNumberInput('1900')).toBe(1900);
    expect(parseNumberInput(' 0.7 ')).toBe(0.7);
    expect(parseNumberInput('0,7')).toBe(0.7);
    expect(parseNumberInput('-12,5')).toBe(-12.5);
    expect(parseNumberInput('−50')).toBe(-50);
    expect(parseNumberInput('.5')).toBe(0.5);
    expect(parseNumberInput('1e3')).toBe(1000);
  });

  it('ignores thousands spaces', () => {
    expect(parseNumberInput('22 500')).toBe(22500);
    expect(parseNumberInput('22 500')).toBe(22500);
  });

  it('evaluates simple arithmetic', () => {
    expect(parseNumberInput('2*950')).toBe(1900);
    expect(parseNumberInput('2×950')).toBe(1900);
    expect(parseNumberInput('(2600-400)/2')).toBe(1100);
    expect(parseNumberInput('1900/2+150')).toBe(1100);
    expect(parseNumberInput('-(3+2)*2')).toBe(-10);
  });

  it('rejects empty, unreadable and non-finite input', () => {
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('   ')).toBeNull();
    expect(parseNumberInput('abc')).toBeNull();
    expect(parseNumberInput('12mm')).toBeNull();
    expect(parseNumberInput('2*')).toBeNull();
    expect(parseNumberInput('(1+2')).toBeNull();
    expect(parseNumberInput('1/0')).toBeNull();
    expect(parseNumberInput('alert(1)')).toBeNull();
  });
});

describe('formatNumberInput / stepValue', () => {
  it('formats without float noise', () => {
    expect(formatNumberInput(0.1 + 0.2)).toBe('0.3');
    expect(formatNumberInput(1900)).toBe('1900');
    expect(formatNumberInput(null)).toBe('');
    expect(formatNumberInput(-0)).toBe('0');
    expect(formatNumberInput(Number.NaN)).toBe('');
  });
  it('steps without float noise', () => {
    expect(stepValue(0.7, 0.1)).toBe(0.8);
    expect(stepValue(1905.5, 50)).toBe(1955.5);
    expect(stepValue(0.3, -0.1)).toBe(0.2);
  });
});
