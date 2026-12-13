import { describe, expect, it } from 'vitest';
import { fmt, fmtInt, money, pct, ratioStatus, statusColor, urColor, withUnit } from './format';

describe('format', () => {
  it('fmt keeps the old behaviour and never prints -0', () => {
    expect(fmt(53.9612, 2)).toBe('53.96');
    expect(fmt(2844.33)).toBe('2844.3');
    expect(fmt(-0.01, 1)).toBe('0.0');
    expect(fmt(-0.0001, 0)).toBe('0');
    expect(fmt(Number.NaN)).toBe('–');
    expect(fmt(Infinity, 2)).toBe('–');
  });

  it('fmtInt groups thousands from 10 000 with a narrow no-break space', () => {
    expect(fmtInt(1900)).toBe('1900');
    expect(fmtInt(4600.4)).toBe('4600');
    expect(fmtInt(22500)).toBe('22 500');
    expect(fmtInt(1234567)).toBe('1 234 567');
    expect(fmtInt(-320000)).toBe('−320 000');
    expect(fmtInt(-0.2)).toBe('0');
    expect(fmtInt(Number.NaN)).toBe('–');
  });

  it('withUnit and money glue the unit with a no-break space', () => {
    expect(withUnit(1134.04, 1, 'mm')).toBe('1134.0 mm');
    expect(withUnit(3, 0)).toBe('3');
    expect(money(12_345_678, 'vi')).toBe('12.3 tr đ');
    expect(money(2_000_000, 'en', true)).toBe('+2.0 M VND');
    expect(money(-2_000_000, 'en', true)).toBe('-2.0 M VND');
    expect(pct(0.9712)).toBe('97.1 %');
  });

  it('ratioStatus / statusColor / urColor', () => {
    expect(ratioStatus(0.5)).toBe('ok');
    expect(ratioStatus(0.85)).toBe('warn');
    expect(ratioStatus(1)).toBe('warn');
    expect(ratioStatus(1 + 1e-12)).toBe('warn');
    expect(ratioStatus(1.01)).toBe('fail');
    expect(ratioStatus(Infinity)).toBe('fail');
    expect(statusColor('ok')).toBe('var(--ok)');
    expect(statusColor('fail')).toBe('var(--bad)');
    expect(urColor(1.2)).toBe('var(--bad)');
    expect(urColor(0.9)).toBe('var(--warn)');
    expect(urColor(0.5)).toBe('var(--ok)');
  });
});
