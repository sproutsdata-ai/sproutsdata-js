/** US dollars as exact decimal strings and bigint milli-cents: never a float. */

import { describe, expect, it } from 'vitest';

import { ClientValidationError } from '../../src/core/errors.js';
import { creditsToMilli, formatUsd, milliToUsd, usdToMilli } from '../../src/core/money.js';

describe('money', () => {
  it('reads a dollar string exactly, sub-cent prices included', () => {
    expect(usdToMilli('0.00595')).toBe(595n);
    expect(usdToMilli('10')).toBe(1_000_000n);
    expect(usdToMilli(' 12.34 ')).toBe(1_234_000n);
    expect(usdToMilli('-0.5')).toBe(-50_000n);
  });

  it('refuses what is not a dollar amount, or would need rounding', () => {
    for (const bad of ['', 'ten', '1e3', '0.000001', '1.', '.5', 'NaN']) {
      expect(() => usdToMilli(bad)).toThrow(ClientValidationError);
    }
  });

  it('writes dollars as the API does: exact, at least two places', () => {
    expect(milliToUsd(595n)).toBe('0.00595');
    expect(milliToUsd(80)).toBe('0.0008');
    expect(milliToUsd(1_000_000n)).toBe('10.00');
    expect(milliToUsd(0n)).toBe('0.00');
    expect(milliToUsd(-50_000n)).toBe('-0.50');
  });

  it('formats a price exactly and a balance rounded down to the cent', () => {
    expect(formatUsd(595n)).toBe('$0.00595');
    expect(formatUsd(100_000n, 'price')).toBe('$1.00');
    expect(formatUsd(-595n)).toBe('-$0.00595');
    expect(formatUsd(1_234_999n, 'balance')).toBe('$12.34');
    expect(formatUsd(1_000_000n, 'balance')).toBe('$10.00');
    expect(formatUsd(-1_500n, 'balance')).toBe('-$0.02');
    expect(formatUsd(0, 'balance')).toBe('$0.00');
  });

  it('reads an old credit figure as cents', () => {
    expect(creditsToMilli(0.595)).toBe(595n);
    expect(milliToUsd(creditsToMilli(1000))).toBe('10.00');
  });
});
